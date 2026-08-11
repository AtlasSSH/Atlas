use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::AppHandle;
use tokio::sync::{Mutex, Semaphore};
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::domain::files::provider::FileProvider;
use crate::domain::transfers::models::{Transfer, TransferDirection, TransferStatus};
use crate::error::domain::DomainError;
use crate::events;
use crate::infrastructure::sftp::file_provider::SftpFileProvider;
use crate::state::SessionManager;

struct TransferState {
    transfer: Mutex<Transfer>,
    cancel_token: CancellationToken,
    transferred: AtomicU64,
    total: AtomicU64,
    last_speed_sample: Mutex<(Instant, u64)>,
}

impl TransferState {
    fn new(transfer: Transfer) -> Self {
        Self {
            transfer: Mutex::new(transfer),
            cancel_token: CancellationToken::new(),
            transferred: AtomicU64::new(0),
            total: AtomicU64::new(0),
            last_speed_sample: Mutex::new((Instant::now(), 0)),
        }
    }

    async fn set_completed(&self) {
        let mut t = self.transfer.lock().await;
        t.total_bytes = Some(self.total.load(Ordering::Relaxed));
        t.transferred_bytes = t.total_bytes.unwrap_or(0);
        t.speed_bps = None;
        t.eta_secs = None;
        t.status = TransferStatus::Completed;
        t.finished_at = Some(chrono::Utc::now());
    }

    async fn set_error(&self, error: String) {
        let mut t = self.transfer.lock().await;
        t.status = TransferStatus::Failed;
        t.error = Some(error);
        t.finished_at = Some(chrono::Utc::now());
    }

    async fn set_cancelled(&self) {
        let mut t = self.transfer.lock().await;
        t.status = TransferStatus::Cancelled;
        t.finished_at = Some(chrono::Utc::now());
    }
}

pub struct TransferManager {
    transfers: Mutex<HashMap<Uuid, Arc<TransferState>>>,
    semaphore: Arc<Semaphore>,
    app_handle: AppHandle,
    session_manager: Arc<SessionManager>,
}

impl TransferManager {
    pub fn new(
        app_handle: AppHandle,
        session_manager: Arc<SessionManager>,
        concurrency: usize,
    ) -> Self {
        let capacity = if concurrency == 0 { 4 } else { concurrency };
        Self {
            transfers: Mutex::new(HashMap::new()),
            semaphore: Arc::new(Semaphore::new(capacity)),
            app_handle,
            session_manager,
        }
    }

    pub async fn start_transfer(
        &self,
        session_id: Uuid,
        direction: TransferDirection,
        local_path: String,
        remote_path: String,
    ) -> Result<Uuid, DomainError> {
        let transfer_id = Uuid::new_v4();

        let transfer = Transfer {
            id: transfer_id,
            direction,
            local_path: local_path.clone(),
            remote_path: remote_path.clone(),
            session_id,
            total_bytes: None,
            transferred_bytes: 0,
            speed_bps: None,
            eta_secs: None,
            status: TransferStatus::Queued,
            error: None,
            started_at: chrono::Utc::now(),
            finished_at: None,
        };

        let state = Arc::new(TransferState::new(transfer));
        self.transfers.lock().await.insert(transfer_id, state.clone());

        let app = self.app_handle.clone();
        let sm = self.session_manager.clone();
        let semaphore = self.semaphore.clone();

        tokio::spawn(async move {
            let _permit = semaphore.acquire_owned().await;

            let mut t = state.transfer.lock().await;
            t.status = TransferStatus::Running;
            drop(t);

            match run_transfer_impl(&app, &sm, &state, session_id, &local_path, &remote_path, direction).await {
                Ok(()) => {
                    state.set_completed().await;
                    events::emit_transfer_complete(&app, transfer_id, session_id);
                    tracing::info!(transfer_id = %transfer_id, "Transfer completed");
                }
                Err(e) => {
                    let err_msg = e.to_string();
                    state.set_error(err_msg.clone()).await;
                    events::emit_transfer_error(&app, transfer_id, session_id, &err_msg);
                }
            }
        });

        Ok(transfer_id)
    }

    pub async fn cancel_transfer(&self, transfer_id: Uuid) -> Result<(), DomainError> {
        let transfers = self.transfers.lock().await;
        let state = transfers
            .get(&transfer_id)
            .ok_or_else(|| DomainError::TransferFailed("Transfer not found".into()))?;
        state.cancel_token.cancel();
        Ok(())
    }

    pub async fn retry_transfer(&self, transfer_id: Uuid) -> Result<(), DomainError> {
        let (session_id, direction, local_path, remote_path) = {
            let mut transfers = self.transfers.lock().await;
            let state = transfers
                .get(&transfer_id)
                .ok_or_else(|| DomainError::TransferFailed("Transfer not found".into()))?;
            let t = state.transfer.lock().await;
            let info = (
                t.session_id,
                t.direction,
                t.local_path.clone(),
                t.remote_path.clone(),
            );
            drop(t);
            transfers.remove(&transfer_id);
            info
        };

        self.start_transfer(session_id, direction, local_path, remote_path).await?;
        Ok(())
    }

    pub async fn clear_completed(&self) {
        let mut transfers = self.transfers.lock().await;
        transfers.retain(|_, state| {
            if let Ok(t) = state.transfer.try_lock() {
                matches!(
                    t.status,
                    TransferStatus::Running | TransferStatus::Queued | TransferStatus::Paused
                )
            } else {
                true
            }
        });
    }

    pub async fn list_transfers(&self, session_id: Option<Uuid>) -> Vec<Transfer> {
        let transfers = self.transfers.lock().await;
        transfers
            .values()
            .filter_map(|state| {
                let t = state.transfer.try_lock().ok()?;
                if let Some(sid) = session_id {
                    if t.session_id != sid {
                        return None;
                    }
                }
                Some(t.clone())
            })
            .collect()
    }
}

async fn run_transfer_impl(
    app: &AppHandle,
    session_manager: &Arc<SessionManager>,
    state: &Arc<TransferState>,
    session_id: Uuid,
    local_path: &str,
    remote_path: &str,
    direction: TransferDirection,
) -> Result<(), DomainError> {
    let session = session_manager
        .get_sftp_session(session_id)
        .await
        .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;

    let provider = SftpFileProvider::new(session);

    let progress_cb = {
        let ts = state.clone();
        move |t: u64, ttl: u64| {
            ts.transferred.store(t, Ordering::Relaxed);
            ts.total.store(ttl, Ordering::Relaxed);
        }
    };

    let ticker_token = state.cancel_token.child_token();
    let ticker_app = app.clone();
    let ticker_state = state.clone();
    let ticker_id = state.transfer.lock().await.id;
    let ticker_sid = session_id;

    let ticker = tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(500));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                _ = interval.tick() => {
                    let transferred = ticker_state.transferred.load(Ordering::Relaxed);
                    let total = ticker_state.total.load(Ordering::Relaxed);
                    let (speed_bps, eta_secs) = {
                        let mut sample = ticker_state.last_speed_sample.lock().await;
                        let now = Instant::now();
                        let elapsed = now.duration_since(sample.0);
                        let prev = sample.1;
                        *sample = (now, transferred);
                        if elapsed.as_secs_f64() > 0.0 && transferred > prev {
                            let s = ((transferred - prev) as f64 / elapsed.as_secs_f64()) as u64;
                            let e = if s > 0 && total > 0 {
                                Some((total - transferred) / s)
                            } else {
                                None
                            };
                            (Some(s), e)
                        } else {
                            (None, None)
                        }
                    };

                    if let Ok(mut t) = ticker_state.transfer.try_lock() {
                        t.transferred_bytes = transferred;
                        if total > 0 {
                            t.total_bytes = Some(total);
                        }
                        t.speed_bps = speed_bps;
                        t.eta_secs = eta_secs;
                    }

                    events::emit_transfer_progress(
                        &ticker_app,
                        ticker_id,
                        ticker_sid,
                        transferred,
                        if total > 0 { Some(total) } else { None },
                        speed_bps,
                        eta_secs,
                    );
                }
                _ = ticker_token.cancelled() => break,
            }
        }
    });

    let cancel_fut = state.cancel_token.cancelled();
    tokio::pin!(cancel_fut);

    let result = match direction {
        TransferDirection::Upload => {
            tokio::select! {
                r = provider.upload(local_path, remote_path, Box::new(progress_cb)) => {
                    ticker.abort();
                    r
                }
                _ = &mut cancel_fut => {
                    ticker.abort();
                    if let Some(s) = session_manager.get_sftp_session(session_id).await {
                        let _ = s.remove_file(remote_path).await;
                    }
                    state.set_cancelled().await;
                    Err(DomainError::TransferCancelled)
                }
            }
        }
        TransferDirection::Download => {
            tokio::select! {
                r = provider.download(remote_path, local_path, Box::new(progress_cb)) => {
                    ticker.abort();
                    r
                }
                _ = &mut cancel_fut => {
                    ticker.abort();
                    let _ = tokio::fs::remove_file(local_path).await;
                    state.set_cancelled().await;
                    Err(DomainError::TransferCancelled)
                }
            }
        }
    };

    result
}