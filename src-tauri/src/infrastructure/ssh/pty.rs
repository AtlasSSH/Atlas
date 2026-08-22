// SSH PTY session

use std::sync::Arc;
use russh::Channel;
use russh::client::Msg;
use tokio::sync::{mpsc, Mutex, watch};
use tokio::task::JoinHandle;

use crate::error::domain::DomainError;

pub struct SshPtySession {
    write_tx: mpsc::Sender<Vec<u8>>,
    resize_tx: mpsc::Sender<(u16, u16)>,
    read_rx: Mutex<mpsc::Receiver<Vec<u8>>>,
    close_tx: watch::Sender<bool>,
    exit_status: Arc<Mutex<Option<u32>>>,
    last_size: Arc<Mutex<(u16, u16)>>,
    _task: JoinHandle<()>,
}

impl SshPtySession {
    pub fn new(channel: Channel<Msg>) -> Self {
        let (write_tx, mut write_rx) = mpsc::channel::<Vec<u8>>(64);
        let (resize_tx, mut resize_rx) = mpsc::channel::<(u16, u16)>(16);
        let (read_tx, read_rx) = mpsc::channel::<Vec<u8>>(256);
        let (close_tx, mut close_rx) = watch::channel(false);
        let exit_status = Arc::new(Mutex::new(None::<u32>));
        let exit_status_clone = exit_status.clone();
        let last_size = Arc::new(Mutex::new((80u16, 24u16)));

        let task = tokio::spawn(async move {
            let mut channel = channel;
            loop {
                tokio::select! {
                    biased;
                    _ = close_rx.changed() => {
                        let _ = channel.close().await;
                        break;
                    }
                    msg = channel.wait() => {
                        match msg {
                            Some(russh::ChannelMsg::Data { data }) => {
                                if read_tx.send(data.to_vec()).await.is_err() {
                                    break;
                                }
                            }
                            Some(russh::ChannelMsg::ExtendedData { data, .. }) => {
                                if read_tx.send(data.to_vec()).await.is_err() {
                                    break;
                                }
                            }
                            Some(russh::ChannelMsg::ExitStatus { exit_status }) => {
                                if let Ok(mut es) = exit_status_clone.try_lock() {
                                    *es = Some(exit_status);
                                }
                            }
                            Some(russh::ChannelMsg::Eof) | None => {
                                break;
                            }
                            _ => {}
                        }
                    }
                    Some(data) = write_rx.recv() => {
                        if channel.data(&data[..]).await.is_err() {
                            break;
                        }
                    }
                    Some((cols, rows)) = resize_rx.recv() => {
                        let _ = channel.window_change(cols as u32, rows as u32, 0, 0).await;
                    }
                }
            }
        });

        Self {
            write_tx,
            resize_tx,
            read_rx: Mutex::new(read_rx),
            close_tx,
            exit_status,
            last_size,
            _task: task,
        }
    }

    pub async fn write(&self, data: &[u8]) -> Result<(), DomainError> {
        self.write_tx
            .send(data.to_vec())
            .await
            .map_err(|_| DomainError::Terminal("Channel closed".to_string()))
    }

    pub async fn resize(&self, cols: u16, rows: u16) -> Result<(), DomainError> {
        *self.last_size.lock().await = (cols, rows);
        self.resize_tx
            .send((cols, rows))
            .await
            .map_err(|_| DomainError::Terminal("Channel closed".to_string()))
    }

    pub async fn keepalive(&self) -> Result<(), DomainError> {
        let (cols, rows) = *self.last_size.lock().await;
        self.resize_tx
            .send((cols, rows))
            .await
            .map_err(|_| DomainError::Terminal("Channel closed".to_string()))
    }

    pub async fn read(&self) -> Result<Vec<u8>, DomainError> {
        let mut rx = self.read_rx.lock().await;
        rx.recv()
            .await
            .ok_or_else(|| DomainError::Terminal("Channel closed".to_string()))
    }

    pub async fn close(&self) -> Result<(), DomainError> {
        let _ = self.close_tx.send(true);
        Ok(())
    }

    pub async fn exit_status(&self) -> Option<u32> {
        *self.exit_status.lock().await
    }
}
