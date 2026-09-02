#![cfg(windows)]
#![allow(invalid_reference_casting)]

use std::cell::UnsafeCell;
use std::ffi::c_void;
use std::mem::ManuallyDrop;
use std::sync::Arc;

use russh_sftp::client::SftpSession;
use tauri::AppHandle;
use tokio::io::AsyncReadExt;
use tokio::runtime::Handle;
use uuid::Uuid;
use windows::core::{implement, BOOL, HRESULT, PCWSTR};
use windows::Win32::Foundation::{
    DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, DV_E_FORMATETC,
    E_FAIL, E_INVALIDARG, E_NOTIMPL, E_OUTOFMEMORY, E_POINTER, FILETIME, GlobalFree, HWND,
    S_FALSE, S_OK,
};
use windows::Win32::System::Com::{
    IDataObject, IDataObject_Impl, IEnumFORMATETC,
    IEnumFORMATETC_Impl, ISequentialStream_Impl, IStream, IStream_Impl, LOCKTYPE,
    STGMEDIUM, STGMEDIUM_0, STATFLAG, STATSTG, STREAM_SEEK, STREAM_SEEK_SET, STGC,
    TYMED_HGLOBAL, TYMED_ISTREAM, FORMATETC, DVASPECT_CONTENT,
};
use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Ole::{
    DoDragDrop, IDropSource, IDropSource_Impl, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE,
    OleInitialize, OleUninitialize,
};
use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
use windows::Win32::UI::Shell::FILEDESCRIPTORW;
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowThreadProcessId};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::Graphics::Gdi::ScreenToClient;
use windows::Win32::UI::HiDpi::GetDpiForWindow;

use crate::events::{emit_sftp_drag_ended, DragEndedItem};
use crate::infrastructure::platform::DragFileInfo;

const FD_WRITESTIME: u32 = 0x00000020;
const FD_FILESIZE: u32 = 0x00000040;

fn register_clipboard_format(name: &str) -> u16 {
    let mut wide: Vec<u16> = name.encode_utf16().collect();
    wide.push(0);
    unsafe {
        RegisterClipboardFormatW(PCWSTR(wide.as_ptr())) as u16
    }
}

fn get_file_descriptor_format() -> u16 {
    static FORMAT: std::sync::OnceLock<u16> = std::sync::OnceLock::new();
    *FORMAT.get_or_init(|| register_clipboard_format("FileGroupDescriptorW"))
}

fn get_file_contents_format() -> u16 {
    static FORMAT: std::sync::OnceLock<u16> = std::sync::OnceLock::new();
    *FORMAT.get_or_init(|| register_clipboard_format("FileContents"))
}

fn datetime_to_filetime(dt: &chrono::DateTime<chrono::Utc>) -> FILETIME {
    let windows_epoch = chrono::NaiveDateTime::new(
        chrono::NaiveDate::from_ymd_opt(1601, 1, 1).unwrap(),
        chrono::NaiveTime::from_hms_opt(0, 0, 0).unwrap(),
    );
    let duration = dt.naive_utc() - windows_epoch;
    let intervals: u64 = (duration.num_microseconds().unwrap_or(0) as u64) / 10;
    FILETIME {
        dwLowDateTime: (intervals & 0xFFFFFFFF) as u32,
        dwHighDateTime: (intervals >> 32) as u32,
    }
}

#[implement(IDataObject)]
struct SftpDragDataObject {
    files: Vec<DragFileInfo>,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    app_handle: AppHandle,
    session_id: Uuid,
}

#[implement(IStream)]
struct SftpStream {
    remote_path: String,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    file: UnsafeCell<Option<russh_sftp::client::fs::File>>,
    position: UnsafeCell<u64>,
    size: UnsafeCell<u64>,
    app_handle: AppHandle,
    session_id: Uuid,
    transfer_id: Option<Uuid>,
}

impl SftpStream {
    fn new(
        remote_path: String,
        sftp: Arc<SftpSession>,
        runtime: Handle,
        size: u64,
        app_handle: AppHandle,
        session_id: Uuid,
        transfer_id: Option<Uuid>,
    ) -> Self {
        Self {
            remote_path,
            sftp,
            runtime,
            file: UnsafeCell::new(None),
            position: UnsafeCell::new(0),
            size: UnsafeCell::new(size),
            app_handle,
            session_id,
            transfer_id,
        }
    }

    fn ensure_open(&self) -> HRESULT {
        let file = unsafe { &*self.file.get() };
        if file.is_some() {
            return S_OK;
        }
        let sftp = self.sftp.clone();
        let path = self.remote_path.clone();
        tracing::debug!(path = %self.remote_path, "Opening SFTP file for stream");
        match self.runtime.block_on(async move { sftp.open(&path).await }) {
            Ok(f) => {
                if unsafe { *self.size.get() } == 0 {
                    let sftp = self.sftp.clone();
                    let path = self.remote_path.clone();
                    if let Ok(meta) = self.runtime.block_on(async move { sftp.metadata(&path).await }) {
                        if let Some(sz) = meta.size {
                            tracing::debug!(path = %self.remote_path, size = sz, "Fetched file size from SFTP");
                            unsafe { *self.size.get() = sz; }
                        }
                    }
                }
                unsafe { *self.file.get() = Some(f); }
                tracing::debug!(path = %self.remote_path, "SFTP file opened for stream");
                S_OK
            }
            Err(e) => {
                tracing::error!(path = %self.remote_path, error = %e, "Failed to open SFTP file for stream");
                E_FAIL
            }
        }
    }
}

impl ISequentialStream_Impl for SftpStream_Impl {
    fn Read(&self, pv: *mut c_void, cb: u32, pcbread: *mut u32) -> HRESULT {
        let this = &self.this;
        let hr = this.ensure_open();
        if hr != S_OK {
            return hr;
        }
        let file = unsafe { &mut *this.file.get() };
        let file = match file.as_mut() {
            Some(f) => f,
            None => return E_FAIL,
        };
        let buf = unsafe { std::slice::from_raw_parts_mut(pv as *mut u8, cb as usize) };
        let result = this.runtime.block_on(async move { file.read(buf).await });
        match result {
            Ok(n) => {
                tracing::debug!(path = %this.remote_path, bytes_read = n, requested = cb, "Stream read");
                unsafe { *this.position.get() += n as u64; }
                if !pcbread.is_null() {
                    unsafe { *pcbread = n as u32 };
                }
                if let Some(tid) = this.transfer_id {
                    let pos = unsafe { *this.position.get() };
                    let total = unsafe { *this.size.get() };
                    crate::events::emit_transfer_progress(
                        &this.app_handle,
                        tid,
                        this.session_id,
                        pos,
                        if total > 0 { Some(total) } else { None },
                        None,
                        None,
                    );
                }
                if n == 0 {
                    if let Some(tid) = this.transfer_id {
                        crate::events::emit_transfer_complete(
                            &this.app_handle,
                            tid,
                            this.session_id,
                        );
                    }
                    S_FALSE
                } else {
                    S_OK
                }
            }
            Err(e) => {
                tracing::error!(path = %this.remote_path, error = %e, "SFTP stream read failed");
                if let Some(tid) = this.transfer_id {
                    crate::events::emit_transfer_error(
                        &this.app_handle,
                        tid,
                        this.session_id,
                        &e.to_string(),
                    );
                }
                E_FAIL
            }
        }
    }

    fn Write(&self, _pv: *const c_void, _cb: u32, _pcbwritten: *mut u32) -> HRESULT {
        E_NOTIMPL
    }
}

impl IStream_Impl for SftpStream_Impl {
    fn Seek(
        &self,
        dlibmove: i64,
        dworigin: STREAM_SEEK,
        plibnewposition: *mut u64,
    ) -> windows::core::Result<()> {
        let this = &self.this;
        if dworigin == STREAM_SEEK_SET && dlibmove == 0 {
            let file = unsafe { &mut *this.file.get() };
            if file.is_some() {
                let file = file.as_mut().unwrap();
                let _ = this.runtime.block_on(async {
                    let _ = tokio::io::AsyncSeekExt::seek(
                        file,
                        std::io::SeekFrom::Start(0),
                    ).await;
                });
            }
            unsafe { *this.position.get() = 0; }
            if !plibnewposition.is_null() {
                unsafe { *plibnewposition = 0 };
            }
            Ok(())
        } else {
            Err(windows::core::Error::from(E_NOTIMPL))
        }
    }

    fn SetSize(&self, _libnewsize: u64) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn CopyTo(
        &self,
        _pstm: windows::core::Ref<'_, IStream>,
        _cb: u64,
        _pcbread: *mut u64,
        _pcbwritten: *mut u64,
    ) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn Commit(&self, _grfcommitflags: &STGC) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn Revert(&self) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn LockRegion(
        &self,
        _liboffset: u64,
        _cb: u64,
        _dwlocktype: &LOCKTYPE,
    ) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn UnlockRegion(
        &self,
        _liboffset: u64,
        _cb: u64,
        _dwlocktype: u32,
    ) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn Stat(&self, pstatstg: *mut STATSTG, _grfstatflag: &STATFLAG) -> windows::core::Result<()> {
        if pstatstg.is_null() {
            return Err(windows::core::Error::from(E_POINTER));
        }
        let hr = self.this.ensure_open();
        if hr != S_OK {
            return Err(windows::core::Error::from(hr));
        }
        unsafe {
            (*pstatstg).cbSize = *self.this.size.get();
            (*pstatstg).grfMode = windows::Win32::System::Com::STGM(0);
            (*pstatstg).grfLocksSupported = 0;
            (*pstatstg).clsid = windows::core::GUID::zeroed();
        }
        Ok(())
    }

    fn Clone(&self) -> windows::core::Result<IStream> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }
}

#[implement(IDropSource)]
struct DropSource;

impl IDropSource_Impl for DropSource_Impl {
    fn QueryContinueDrag(&self, escape_pressed: BOOL, _keystate: MODIFIERKEYS_FLAGS) -> HRESULT {
        if escape_pressed.as_bool() {
            tracing::debug!("QueryContinueDrag: escape pressed, cancelling");
            return DRAGDROP_S_CANCEL;
        }
        let lbutton = unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) };
        let rbutton = unsafe { GetAsyncKeyState(VK_RBUTTON.0 as i32) };
        let lb_down = (lbutton as i16) < 0;
        let rb_down = (rbutton as i16) < 0;
        if lb_down && rb_down {
            tracing::debug!("QueryContinueDrag: both buttons down, cancelling");
            return DRAGDROP_S_CANCEL;
        }
        if !lb_down {
            tracing::debug!("QueryContinueDrag: left button released, dropping");
            return DRAGDROP_S_DROP;
        }
        S_OK
    }

    fn GiveFeedback(&self, _dweffect: DROPEFFECT) -> HRESULT {
        DRAGDROP_S_USEDEFAULTCURSORS
    }
}

#[implement(IEnumFORMATETC)]
struct EnumFormatEtc {
    formats: Vec<FORMATETC>,
    index: UnsafeCell<usize>,
}

impl IEnumFORMATETC_Impl for EnumFormatEtc_Impl {
    fn Next(&self, celt: u32, rgelt: *mut FORMATETC, pceltfetched: *mut u32) -> HRESULT {
        let this = &self.this;
        let index = unsafe { &mut *this.index.get() };
        let mut fetched = 0u32;
        for i in 0..celt as usize {
            if *index + i >= this.formats.len() {
                break;
            }
            unsafe {
                *rgelt.add(i) = this.formats[*index + i];
            }
            fetched += 1;
        }
        *index += fetched as usize;
        if !pceltfetched.is_null() {
            unsafe { *pceltfetched = fetched };
        }
        if fetched == celt {
            S_OK
        } else {
            S_FALSE
        }
    }

    fn Skip(&self, celt: u32) -> windows::core::Result<()> {
        let this = &self.this;
        let index = unsafe { &mut *this.index.get() };
        *index = (*index + celt as usize).min(this.formats.len());
        Ok(())
    }

    fn Reset(&self) -> windows::core::Result<()> {
        let this = &self.this;
        unsafe { *this.index.get() = 0; }
        Ok(())
    }

    fn Clone(&self) -> windows::core::Result<IEnumFORMATETC> {
        Ok(EnumFormatEtc {
            formats: self.this.formats.clone(),
            index: UnsafeCell::new(unsafe { *self.this.index.get() }),
        }
        .into())
    }
}

impl IDataObject_Impl for SftpDragDataObject_Impl {
    fn GetData(&self, pformatetcin: *const FORMATETC) -> windows::core::Result<STGMEDIUM> {
        let fmt = unsafe { &*pformatetcin };
        let fd_format = get_file_descriptor_format();
        let fc_format = get_file_contents_format();

        if fmt.cfFormat == fd_format {
            return self.build_file_group_descriptor();
        }

        if fmt.cfFormat == fc_format {
            let index = fmt.lindex as usize;
            return self.build_file_contents(index);
        }

        Err(windows::core::Error::from(DV_E_FORMATETC))
    }

    fn GetDataHere(
        &self,
        _pformatetc: *const FORMATETC,
        _pmedium: *mut STGMEDIUM,
    ) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn QueryGetData(&self, pformatetc: *const FORMATETC) -> HRESULT {
        let fmt = unsafe { &*pformatetc };
        let fd_format = get_file_descriptor_format();
        let fc_format = get_file_contents_format();
        if fmt.cfFormat == fd_format || fmt.cfFormat == fc_format {
            S_OK
        } else {
            DV_E_FORMATETC
        }
    }

    fn GetCanonicalFormatEtc(
        &self,
        _pformatectin: *const FORMATETC,
        pformatetcout: *mut FORMATETC,
    ) -> HRESULT {
        unsafe {
            if !pformatetcout.is_null() {
                *pformatetcout = FORMATETC::default();
            }
        }
        E_NOTIMPL
    }

    fn SetData(
        &self,
        _pformatetc: *const FORMATETC,
        _pmedium: *const STGMEDIUM,
        _frelease: BOOL,
    ) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn EnumFormatEtc(&self, _dwdirection: u32) -> windows::core::Result<IEnumFORMATETC> {
        let fd_format = get_file_descriptor_format();
        let fc_format = get_file_contents_format();
        let formats = vec![
            FORMATETC {
                cfFormat: fd_format,
                ptd: std::ptr::null_mut(),
                dwAspect: DVASPECT_CONTENT.0,
                lindex: -1,
                tymed: TYMED_HGLOBAL.0 as _,
            },
            FORMATETC {
                cfFormat: fc_format,
                ptd: std::ptr::null_mut(),
                dwAspect: DVASPECT_CONTENT.0,
                lindex: -1,
                tymed: TYMED_ISTREAM.0 as _,
            },
        ];
        Ok(EnumFormatEtc { formats, index: UnsafeCell::new(0) }.into())
    }

    fn DAdvise(
        &self,
        _pformatetc: *const FORMATETC,
        _advf: u32,
        _padvsink: windows::core::Ref<'_, windows::Win32::System::Com::IAdviseSink>,
    ) -> windows::core::Result<u32> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn DUnadvise(&self, _dwconnection: u32) -> windows::core::Result<()> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }

    fn EnumDAdvise(&self) -> windows::core::Result<windows::Win32::System::Com::IEnumSTATDATA> {
        Err(windows::core::Error::from(E_NOTIMPL))
    }
}

impl SftpDragDataObject_Impl {
    fn build_file_group_descriptor(&self) -> windows::core::Result<STGMEDIUM> {
        let count = self.this.files.len();
        let fd_size = std::mem::size_of::<FILEDESCRIPTORW>();
        let header_size = std::mem::size_of::<u32>();
        let total_size = header_size + count * fd_size;

        let hglobal = unsafe { GlobalAlloc(GMEM_MOVEABLE, total_size) }
            .map_err(|e| windows::core::Error::from(e))?;

        let ptr = unsafe { GlobalLock(hglobal) } as *mut u8;
        if ptr.is_null() {
            let _ = unsafe { GlobalFree(Some(hglobal)) };
            return Err(windows::core::Error::from(E_OUTOFMEMORY));
        }

        unsafe {
            (ptr as *mut u32).write(count as u32);
            let mut offset = ptr.add(header_size);
            for file in &self.this.files {
                let fd = offset as *mut FILEDESCRIPTORW;
                std::ptr::write_bytes(fd as *mut u8, 0, fd_size);

                (*fd).dwFlags = 0;
                if file.size > 0 {
                    (*fd).dwFlags |= FD_FILESIZE;
                    (*fd).nFileSizeLow = (file.size & 0xFFFFFFFF) as u32;
                    (*fd).nFileSizeHigh = (file.size >> 32) as u32;
                }

                if let Some(modified) = &file.modified {
                    (*fd).dwFlags |= FD_WRITESTIME;
                    (*fd).ftLastWriteTime = datetime_to_filetime(modified);
                }

                let mut name_buf = [0u16; 260];
                let name_chars: Vec<u16> = file.display_name.encode_utf16().collect();
                let copy_len = name_chars.len().min(259);
                name_buf[..copy_len].copy_from_slice(&name_chars[..copy_len]);
                (*fd).cFileName = name_buf;

                offset = offset.add(fd_size);
            }
            let _ = GlobalUnlock(hglobal);
        }

        Ok(STGMEDIUM {
            tymed: TYMED_HGLOBAL.0 as _,
            u: STGMEDIUM_0 { hGlobal: hglobal },
            pUnkForRelease: ManuallyDrop::new(None),
        })
    }

    fn build_file_contents(&self, index: usize) -> windows::core::Result<STGMEDIUM> {
        let file = self
            .this
            .files
            .get(index)
            .ok_or_else(|| windows::core::Error::from(E_INVALIDARG))?;

        tracing::info!(index, remote_path = %file.remote_path, "Providing file contents for drag-drop");

        let stream = SftpStream::new(
            file.remote_path.clone(),
            self.this.sftp.clone(),
            self.this.runtime.clone(),
            file.size,
            self.this.app_handle.clone(),
            self.this.session_id,
            file.transfer_id,
        );

        let istream: IStream = stream.into();

        Ok(STGMEDIUM {
            tymed: TYMED_ISTREAM.0 as _,
            u: STGMEDIUM_0 {
                pstm: ManuallyDrop::new(Some(istream)),
            },
            pUnkForRelease: ManuallyDrop::new(None),
        })
    }
}

pub fn start_sftp_drag(
    hwnd: HWND,
    files: Vec<DragFileInfo>,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    app_handle: AppHandle,
    session_id: Uuid,
    drag_ended_items: Vec<DragEndedItem>,
) -> windows::core::Result<()> {
    tracing::info!(file_count = files.len(), "Starting DoDragDrop");

    let data_object: IDataObject = SftpDragDataObject {
        files,
        sftp,
        runtime,
        app_handle: app_handle.clone(),
        session_id,
    }
    .into();

    let drop_source: IDropSource = DropSource.into();

    let mut effect = DROPEFFECT_NONE;

    unsafe {
        let hr = DoDragDrop(&data_object, &drop_source, DROPEFFECT_COPY, &mut effect);
        if hr.is_ok() {
            tracing::info!(effect = ?effect, "Drag-drop operation completed");
        } else {
            tracing::warn!(error = %hr, "Drag-drop operation failed or cancelled");
        }
    }

    let op_str = if effect == DROPEFFECT_COPY {
        "copy"
    } else {
        "none"
    };

    let mut cursor = POINT { x: 0, y: 0 };
    unsafe {
        let _ = GetCursorPos(&mut cursor);
        let _ = ScreenToClient(hwnd, &mut cursor);
    }
    let dpi = unsafe { GetDpiForWindow(hwnd) } as f64;
    let scale = if dpi > 0.0 { 96.0 / dpi } else { 1.0 };
    let css_x = cursor.x as f64 * scale;
    let css_y = cursor.y as f64 * scale;

    emit_sftp_drag_ended(
        &app_handle,
        session_id,
        op_str,
        css_x,
        css_y,
        &drag_ended_items,
    );

    Ok(())
}

struct DragContext {
    hwnd: usize,
    files: Vec<DragFileInfo>,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    app_handle: AppHandle,
    session_id: Uuid,
    drag_ended_items: Vec<DragEndedItem>,
}
unsafe impl Send for DragContext {}

pub fn run_drag_on_sta_thread(
    hwnd_raw: *mut c_void,
    files: Vec<DragFileInfo>,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    app_handle: AppHandle,
    session_id: Uuid,
    drag_ended_items: Vec<DragEndedItem>,
) -> Result<(), String> {
    let ctx = DragContext {
        hwnd: hwnd_raw as usize,
        files,
        sftp,
        runtime,
        app_handle,
        session_id,
        drag_ended_items,
    };
    let _handle = std::thread::Builder::new()
        .name("sftp-drag-drop".into())
        .spawn(move || {
            unsafe {
                if let Err(e) = OleInitialize(None) {
                    tracing::error!(error = %e, "OleInitialize failed");
                    return;
                }
            }

            tracing::info!("OLE initialized on drag-drop thread, calling start_sftp_drag");

            let hwnd = HWND(ctx.hwnd as *mut c_void);

            let mut main_pid: u32 = 0;
            let main_tid = unsafe { GetWindowThreadProcessId(hwnd, Some(&mut main_pid)) };
            let our_tid = unsafe { GetCurrentThreadId() };
            let attached = main_tid != 0 && main_tid != our_tid && unsafe {
                AttachThreadInput(our_tid, main_tid, true).as_bool()
            };
            if attached {
                tracing::debug!("Attached input queue to main window thread");
            }

            let result = start_sftp_drag(hwnd, ctx.files, ctx.sftp, ctx.runtime, ctx.app_handle, ctx.session_id, ctx.drag_ended_items);

            if attached {
                let _ = unsafe { AttachThreadInput(our_tid, main_tid, false) };
                tracing::debug!("Detached input queue from main window thread");
            }

            unsafe {
                OleUninitialize();
            }

            if let Err(e) = result {
                tracing::error!(error = %e, "Drag-drop failed");
            }
        })
        .map_err(|e| format!("Failed to spawn drag-drop thread: {}", e))?;

    Ok(())
}
