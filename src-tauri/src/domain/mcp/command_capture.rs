use std::collections::HashMap;
use tokio::sync::oneshot;
use uuid::Uuid;

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecResult {
    pub stdout: String,
    pub exit_code: i32,
}

enum CaptureState {
    WaitingForStart,
    Capturing,
    Done,
}

struct ActiveCapture {
    marker: Uuid,
    state: CaptureState,
    buffer: Vec<u8>,
    tx: Option<oneshot::Sender<ExecResult>>,
    pty_generation: u64,
    partial: Vec<u8>,
}

impl ActiveCapture {
    fn new(marker: Uuid, tx: oneshot::Sender<ExecResult>, pty_generation: u64) -> Self {
        Self {
            marker,
            state: CaptureState::WaitingForStart,
            buffer: Vec::new(),
            tx: Some(tx),
            pty_generation,
            partial: Vec::new(),
        }
    }

    fn start_marker(&self) -> String {
        format!("MCP_START_{}", self.marker.simple())
    }

    fn end_marker_prefix(&self) -> String {
        format!("MCP_END_{}", self.marker.simple())
    }

    fn feed(&mut self, data: &[u8]) {
        if self.tx.is_none() {
            return;
        }

        let mut chunk = Vec::with_capacity(self.partial.len() + data.len());
        chunk.extend_from_slice(&self.partial);
        chunk.extend_from_slice(data);
        self.partial.clear();

        match &self.state {
            CaptureState::WaitingForStart => {
                let start = self.start_marker();
                if let Some(pos) = find_str(&chunk, start.as_bytes()) {
                    let after = chunk[pos + start.len()..].to_vec();
                    self.state = CaptureState::Capturing;
                    self.scan_for_end(&after);
                } else {
                    keep_partial(&mut self.partial, &chunk, start.as_bytes());
                }
            }
            CaptureState::Capturing => {
                self.scan_for_end(&chunk);
            }
            CaptureState::Done => {}
        }
    }

    fn scan_for_end(&mut self, data: &[u8]) {
        let end_prefix = self.end_marker_prefix();
        if let Some(pos) = find_str(data, end_prefix.as_bytes()) {
            let before = &data[..pos];
            self.buffer.extend_from_slice(before);

            let after = &data[pos + end_prefix.len()..];
            let exit_code = parse_exit_code(after);

            self.state = CaptureState::Done;
            if let Some(tx) = self.tx.take() {
                let stdout = strip_ansi(&String::from_utf8_lossy(&self.buffer));
                let _ = tx.send(ExecResult {
                    stdout,
                    exit_code,
                });
            }
        } else {
            self.buffer.extend_from_slice(data);
            keep_partial(&mut self.partial, data, end_prefix.as_bytes());
            let excess = self.buffer.len().saturating_sub(self.partial.len());
            if excess > 0 {
                self.buffer.drain(..excess);
            }
        }
    }

    fn cancel(&mut self, reason: &str) {
        if let Some(tx) = self.tx.take() {
            let _ = tx.send(ExecResult {
                stdout: format!("[capture cancelled: {}]", reason),
                exit_code: -1,
            });
        }
    }
}

fn find_str(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    haystack
        .windows(needle.len())
        .position(|w| w == needle)
}

fn parse_exit_code(data: &[u8]) -> i32 {
    let s = String::from_utf8_lossy(data);
    let trimmed = s.trim_start();
    let end = trimmed
        .find(|c: char| !c.is_ascii_digit() && c != '-')
        .unwrap_or(trimmed.len());
    let num_str = &trimmed[..end];
    num_str.parse::<i32>().unwrap_or(-1)
}

fn keep_partial(partial: &mut Vec<u8>, chunk: &[u8], needle: &[u8]) {
    if needle.is_empty() || chunk.len() < needle.len() {
        return;
    }
    let max_overlap = needle.len() - 1;
    let start = chunk.len().saturating_sub(max_overlap);
    let tail = &chunk[start..];
    for i in 0..tail.len() {
        if needle.starts_with(&tail[i..]) {
            partial.extend_from_slice(&tail[i..]);
            return;
        }
    }
}

fn strip_ansi(s: &str) -> String {
    let mut result = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            if chars.peek() == Some(&'[') {
                chars.next();
                while let Some(&nc) = chars.peek() {
                    chars.next();
                    if nc.is_ascii_alphabetic() {
                        break;
                    }
                }
            } else {
                chars.next();
            }
        } else {
            result.push(c);
        }
    }
    result
}

pub struct CommandCaptureRegistry {
    captures: HashMap<Uuid, ActiveCapture>,
}

impl CommandCaptureRegistry {
    pub fn new() -> Self {
        Self {
            captures: HashMap::new(),
        }
    }

    pub fn register(
        &mut self,
        session_id: Uuid,
        marker: Uuid,
        pty_generation: u64,
    ) -> oneshot::Receiver<ExecResult> {
        let (tx, rx) = oneshot::channel();
        self.captures
            .insert(session_id, ActiveCapture::new(marker, tx, pty_generation));
        rx
    }

    pub fn feed_data(&mut self, session_id: Uuid, data: &[u8], pty_generation: u64) {
        let Some(capture) = self.captures.get_mut(&session_id) else {
            return;
        };
        if capture.pty_generation != pty_generation {
            capture.cancel("session reconnected");
            self.captures.remove(&session_id);
            return;
        }
        capture.feed(data);
        if matches!(capture.state, CaptureState::Done) {
            self.captures.remove(&session_id);
        }
    }

    pub fn cancel(&mut self, session_id: Uuid, reason: &str) {
        if let Some(mut capture) = self.captures.remove(&session_id) {
            capture.cancel(reason);
        }
    }

}

impl Default for CommandCaptureRegistry {
    fn default() -> Self {
        Self::new()
    }
}
