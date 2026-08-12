#![allow(non_snake_case)]

use std::ffi::c_void;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use block2::DynBlock;
use objc2::rc::Retained;
use objc2::runtime::ProtocolObject;
use objc2::{define_class, msg_send, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{
    NSApplication, NSDragOperation, NSDraggingContext, NSDraggingItem, NSDraggingSession,
    NSDraggingSource, NSEvent, NSEventModifierFlags, NSEventType, NSFilePromiseProvider,
    NSFilePromiseProviderDelegate, NSImage, NSView,
};
use objc2_foundation::{
    NSArray, NSError, NSOperationQueue, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize,
    NSString, NSURL,
};
use russh_sftp::client::SftpSession;
use tauri::AppHandle;
use tokio::io::AsyncReadExt;
use tokio::runtime::Handle;
use uuid::Uuid;

use crate::infrastructure::platform::DragFileInfo;

static DRAG_DELEGATE_PTR: AtomicUsize = AtomicUsize::new(0);
static DRAG_PROVIDERS_PTR: AtomicUsize = AtomicUsize::new(0);

struct DragDelegateIvars {
    files: Vec<DragFileInfo>,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    app_handle: AppHandle,
    session_id: Uuid,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = DragDelegateIvars]
    struct DragDelegate;

    unsafe impl NSObjectProtocol for DragDelegate {}

    unsafe impl NSFilePromiseProviderDelegate for DragDelegate {
        #[unsafe(method_id(filePromiseProvider:fileNameForType:))]
        fn file_name_for_type(
            &self,
            _provider: &NSFilePromiseProvider,
            _file_type: &NSString,
        ) -> Retained<NSString> {
            let ivars = self.ivars();
            let name = ivars
                .files
                .first()
                .map(|f| f.display_name.clone())
                .unwrap_or_else(|| "file".to_string());
            tracing::info!(name = %name, "filePromiseProvider:fileNameForType: called");
            NSString::from_str(&name)
        }

        #[unsafe(method(filePromiseProvider:writePromiseToURL:completionHandler:))]
        fn write_promise_to_url(
            &self,
            _provider: &NSFilePromiseProvider,
            url: &NSURL,
            completion_handler: &DynBlock<dyn Fn(*mut NSError)>,
        ) {
            let ivars = self.ivars();
            let sftp = ivars.sftp.clone();
            let runtime = ivars.runtime.clone();
            let app_handle = ivars.app_handle.clone();
            let session_id = ivars.session_id;
            let files = ivars.files.clone();

            let url_path = url
                .path()
                .map(|s| s.to_string())
                .unwrap_or_default();

            tracing::info!(url = %url_path, file_count = files.len(), "writePromiseToURL called");

            let result = download_files_to_path(
                &sftp,
                &runtime,
                &files,
                &url_path,
                &app_handle,
                session_id,
            );

            match result {
                Ok(()) => {
                    tracing::info!(url = %url_path, "Promise write completed successfully");
                    completion_handler.call((std::ptr::null_mut(),));
                }
                Err(e) => {
                    tracing::error!(url = %url_path, error = %e, "Promise write failed");
                    let ns_error = unsafe {
                        NSError::errorWithDomain_code_userInfo(
                            &NSString::from_str("KlyraSFTP"),
                            1,
                            None,
                        )
                    };
                    let err_ptr = Retained::into_raw(ns_error) as *mut NSError;
                    completion_handler.call((err_ptr,));
                }
            }
        }

        #[unsafe(method_id(operationQueueForFilePromiseProvider:))]
        fn operation_queue(
            &self,
            _provider: &NSFilePromiseProvider,
        ) -> Retained<NSOperationQueue> {
            let queue = NSOperationQueue::new();
            unsafe {
                let _: () = msg_send![&queue, setMaxConcurrentOperationCount: 1];
            }
            queue
        }
    }

    unsafe impl NSDraggingSource for DragDelegate {
        #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
        fn dragging_session_source_operation_mask(
            &self,
            _session: &NSDraggingSession,
            _context: NSDraggingContext,
        ) -> NSDragOperation {
            tracing::info!("draggingSession:sourceOperationMaskForDraggingContext: called");
            NSDragOperation::Copy
        }

        #[unsafe(method(draggingSession:endedAtPoint:operation:))]
        fn dragging_session_ended(
            &self,
            _session: &NSDraggingSession,
            _point: NSPoint,
            operation: NSDragOperation,
        ) {
            tracing::info!(?operation, "Drag session ended");

            let raw = DRAG_DELEGATE_PTR.swap(0, Ordering::SeqCst) as *mut DragDelegate;
            if !raw.is_null() {
                let _ = unsafe { Retained::from_raw(raw) };
            }

            let providers_raw = DRAG_PROVIDERS_PTR.swap(0, Ordering::SeqCst) as *mut Vec<Retained<NSFilePromiseProvider>>;
            if !providers_raw.is_null() {
                let _ = unsafe { Box::from_raw(providers_raw) };
            }
        }
    }
);

fn download_files_to_path(
    sftp: &Arc<SftpSession>,
    runtime: &Handle,
    files: &[DragFileInfo],
    dest_dir: &str,
    app_handle: &AppHandle,
    session_id: Uuid,
) -> Result<(), String> {
    for file in files {
        let dest_path = if files.len() == 1 {
            dest_dir.to_string()
        } else {
            format!("{}/{}", dest_dir.trim_end_matches('/'), file.display_name)
        };

        tracing::info!(
            remote = %file.remote_path,
            dest = %dest_path,
            "Downloading file for drag-out"
        );

        let sftp_clone = sftp.clone();
        let path_clone = file.remote_path.clone();
        let f = runtime
            .block_on(async move { sftp_clone.open(&path_clone).await })
            .map_err(|e| format!("Failed to open SFTP file: {}", e))?;

        let mut file_handle = f;
        let mut out = std::fs::File::create(&dest_path)
            .map_err(|e| format!("Failed to create local file: {}", e))?;

        let mut transferred: u64 = 0;
        let mut buf = vec![0u8; 64 * 1024];

        loop {
            let n = {
                let file_handle_ref = &mut file_handle;
                let buf_ref = &mut buf;
                runtime
                    .block_on(async move { file_handle_ref.read(buf_ref).await })
                    .map_err(|e| format!("SFTP read error: {}", e))?
            };

            if n == 0 {
                break;
            }

            std::io::Write::write_all(&mut out, &buf[..n])
                .map_err(|e| format!("Local write error: {}", e))?;

            transferred += n as u64;

            if let Some(tid) = file.transfer_id {
                crate::events::emit_transfer_progress(
                    app_handle,
                    tid,
                    session_id,
                    transferred,
                    if file.size > 0 { Some(file.size) } else { None },
                    None,
                    None,
                );
            }
        }

        if let Some(tid) = file.transfer_id {
            crate::events::emit_transfer_complete(app_handle, tid, session_id);
        }

        tracing::info!(
            remote = %file.remote_path,
            dest = %dest_path,
            bytes = transferred,
            "File download complete"
        );
    }

    Ok(())
}

pub fn run_drag_on_main_thread(
    ns_window_ptr: *mut c_void,
    files: Vec<DragFileInfo>,
    sftp: Arc<SftpSession>,
    runtime: Handle,
    app_handle: AppHandle,
    session_id: Uuid,
) -> Result<(), String> {
    if files.is_empty() {
        return Err("No files to drag".to_string());
    }

    let ns_window: &objc2_app_kit::NSWindow =
        unsafe { &*(ns_window_ptr as *mut objc2_app_kit::NSWindow) };

    let content_view: Retained<NSView> = ns_window
        .contentView()
        .ok_or_else(|| "NSWindow has no content view".to_string())?;

    let file_count = files.len();
    tracing::info!(file_count, "Starting macOS drag-out");

    let delegate_ivars = DragDelegateIvars {
        files: files.clone(),
        sftp: sftp.clone(),
        runtime: runtime.clone(),
        app_handle: app_handle.clone(),
        session_id,
    };

    let mtm = MainThreadMarker::new()
        .expect("drag must be initiated on the main thread");

    let delegate = DragDelegate::alloc(mtm).set_ivars(delegate_ivars);
    let delegate: Retained<DragDelegate> = unsafe { msg_send![super(delegate), init] };

    let uti = NSString::from_str("public.data");

    let mut providers: Vec<Retained<NSFilePromiseProvider>> = Vec::with_capacity(file_count);
    let mut dragging_items: Vec<Retained<NSDraggingItem>> = Vec::with_capacity(file_count);

    for _file in &files {
        let provider = NSFilePromiseProvider::initWithFileType_delegate(
            NSFilePromiseProvider::alloc(),
            &uti,
            ProtocolObject::from_ref(&*delegate),
        );
        providers.push(provider);
    }

    let drag_image = NSImage::imageWithSystemSymbolName_accessibilityDescription(
        &NSString::from_str("doc.fill"),
        Some(&NSString::from_str("File")),
    )
    .unwrap_or_else(|| {
        let img = NSImage::initWithSize(
            NSImage::alloc(),
            NSSize::new(64.0, 64.0),
        );
        img
    });

    for provider in &providers {
        let writer: &ProtocolObject<dyn objc2_app_kit::NSPasteboardWriting> =
            ProtocolObject::from_ref(&**provider);

        let dragging_item = NSDraggingItem::initWithPasteboardWriter(
            NSDraggingItem::alloc(),
            writer,
        );

        let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(64.0, 64.0));
        unsafe {
            dragging_item.setDraggingFrame_contents(frame, Some(&*drag_image));
        }

        dragging_items.push(dragging_item);
    }

    let items_array = NSArray::from_retained_slice(&dragging_items);

    let win_number = ns_window.windowNumber();
    let mouse_location = ns_window.mouseLocationOutsideOfEventStream();

    let app = NSApplication::sharedApplication(mtm);
    let event = if let Some(ev) = app.currentEvent() {
        tracing::info!("Using current NSApplication event for drag");
        ev
    } else {
        tracing::info!("No current event, creating synthetic NSEvent");
        NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
            NSEventType::LeftMouseDown,
            mouse_location,
            NSEventModifierFlags::empty(),
            0.0,
            win_number,
            None,
            0,
            1,
            1.0,
        )
        .expect("Failed to create NSEvent")
    };

    let source: &ProtocolObject<dyn NSDraggingSource> = ProtocolObject::from_ref(&*delegate);

    let session = content_view.beginDraggingSessionWithItems_event_source(
        &items_array,
        &event,
        source,
    );

    tracing::info!("Drag session started");

    let pb = session.draggingPasteboard();
    if let Some(types) = pb.types() {
        tracing::info!(count = types.len(), "Dragging pasteboard types");
        for t in types.iter() {
            tracing::info!(type = %t.to_string(), "Pasteboard type");
        }
    } else {
        tracing::info!("Dragging pasteboard has no types");
    }

    let delegate_ptr: *mut DragDelegate = unsafe { msg_send![&delegate, retain] };
    DRAG_DELEGATE_PTR.store(delegate_ptr as usize, Ordering::SeqCst);

    let boxed_providers = Box::new(providers);
    DRAG_PROVIDERS_PTR.store(Box::into_raw(boxed_providers) as usize, Ordering::SeqCst);

    Ok(())
}
