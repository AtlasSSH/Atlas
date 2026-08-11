// SSH PTY session

use russh::Channel;
use russh::client::Msg;
use tokio::sync::Mutex;

use crate::error::domain::DomainError;

pub struct SshPtySession {
    channel: Mutex<Channel<Msg>>,
    alive: std::sync::atomic::AtomicBool,
}

impl SshPtySession {
    pub fn new(channel: Channel<Msg>) -> Self {
        Self {
            channel: Mutex::new(channel),
            alive: std::sync::atomic::AtomicBool::new(true),
        }
    }

    pub async fn write(&self, data: &[u8]) -> Result<(), DomainError> {
        let channel = self.channel.lock().await;
        channel.data(data).await.map_err(|e| DomainError::Terminal(e.to_string()))
    }

    pub async fn resize(&self, cols: u16, rows: u16) -> Result<(), DomainError> {
        let channel = self.channel.lock().await;
        channel.window_change(cols as u32, rows as u32, 0, 0).await
            .map_err(|e| DomainError::Terminal(e.to_string()))
    }

    pub async fn read(&self) -> Result<Vec<u8>, DomainError> {
        let mut channel = self.channel.lock().await;
        loop {
            match channel.wait().await {
                Some(russh::ChannelMsg::Data { data }) => {
                    return Ok(data.to_vec());
                }
                Some(russh::ChannelMsg::ExtendedData { data, .. }) => {
                    return Ok(data.to_vec());
                }
                Some(russh::ChannelMsg::Eof) | None => {
                    self.alive.store(false, std::sync::atomic::Ordering::SeqCst);
                    return Err(DomainError::Terminal("Channel closed".to_string()));
                }
                _ => continue,
            }
        }
    }

    pub async fn close(&self) -> Result<(), DomainError> {
        let channel = self.channel.lock().await;
        channel.close().await.map_err(|e| DomainError::Terminal(e.to_string()))?;
        self.alive.store(false, std::sync::atomic::Ordering::SeqCst);
        Ok(())
    }

    pub fn is_alive(&self) -> bool {
        self.alive.load(std::sync::atomic::Ordering::SeqCst)
    }
}
