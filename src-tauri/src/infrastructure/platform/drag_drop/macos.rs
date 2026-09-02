#![allow(non_snake_case)]

use std::ffi::c_void;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use block2::DynBlock;
use objc2::rc::Retained;
use objc2::runtime::{Bool, ProtocolObject};
use objc2::{define_class, msg_send, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{
    NSApplication, NSColor, NSCompositingOperation, NSDragOperation, NSDraggingContext,
    NSDraggingItem, NSDraggingSession, NSDraggingSource, NSEvent, NSEventModifierFlags,
    NSEventType, NSFilePromiseProvider, NSFilePromiseProviderDelegate, NSImage, NSPasteboard,
    NSPasteboardWriting, NSRectFillUsingOperation, NSView, NSWindow,
};
use objc2_foundation::{
    NSArray, NSError, NSInteger, NSOperationQueue, NSObject, NSObjectProtocol, NSPoint,
    NSProcessInfo, NSRect, NSSize, NSString, NSURL,
};
use objc2_uniform_type_identifiers::UTType;
use tauri::AppHandle;
use uuid::Uuid;

use super::{sanitize_relative, DragDownloadItem, DragPrefetch};
use crate::events::{emit_sftp_drag_ended, emit_sftp_drag_moved, DragEndedItem};

enum DragState {
    FileDrag {
        delegates_ptr: usize,
        temp_dir: PathBuf,
        app_handle: AppHandle,
        ended: bool,
    },
    PromiseDrag {
        delegates_ptr: usize,
        providers_ptr: usize,
        pending_writes: Arc<AtomicUsize>,
        prefetch: Arc<DragPrefetch>,
        session_id: Uuid,
        app_handle: AppHandle,
        ended: bool,
    },
}

static DRAG_STATE: Mutex<Option<DragState>> = Mutex::new(None);

struct DragDelegateIvars;

struct PromiseDelegateIvars {
    item: DragDownloadItem,
    prefetch: Arc<DragPrefetch>,
    app_handle: AppHandle,
    session_id: Uuid,
    pending_writes: Arc<AtomicUsize>,
    all_items: Arc<Vec<DragEndedItem>>,
    ns_window_ptr: usize,
}

static LAST_MOVED_EMIT_MS: AtomicU64 = AtomicU64::new(0);

fn screen_to_view_coords(ns_window: &NSWindow, screen_point: NSPoint) -> NSPoint {
    let window_point: NSPoint =
        unsafe { msg_send![ns_window, convertPointFromScreen: screen_point] };
    if let Some(cv) = ns_window.contentView() {
        let mut view_point = cv.convertPoint_fromView(window_point, None);
        let is_flipped: Bool = unsafe { msg_send![&cv, isFlipped] };
        if !is_flipped.as_bool() {
            view_point.y = cv.bounds().size.height - view_point.y;
        }
        view_point
    } else {
        window_point
    }
}

fn drag_image() -> Retained<NSImage> {
    let size = NSSize::new(64.0, 64.0);
    let Some(symbol) = NSImage::imageWithSystemSymbolName_accessibilityDescription(
        &NSString::from_str("doc.fill"),
        Some(&NSString::from_str("File")),
    ) else {
        return NSImage::initWithSize(NSImage::alloc(), size);
    };
    let handler = block2::RcBlock::new(move |rect: NSRect| -> Bool {
        symbol.drawInRect(rect);
        NSColor::labelColor().set();
        NSRectFillUsingOperation(rect, NSCompositingOperation::SourceAtop);
        Bool::YES
    });
    NSImage::imageWithSize_flipped_drawingHandler(size, false, &handler)
}

fn uti_for_file(name: &str) -> Retained<NSString> {
    if let Some(ext) = std::path::Path::new(name).extension().and_then(|e| e.to_str()) {
        if let Some(ut) = UTType::typeWithFilenameExtension(&NSString::from_str(ext)) {
            return ut.identifier();
        }
    }
    NSString::from_str("public.data")
}

fn drag_event(
    app: &NSApplication,
    mouse_location: NSPoint,
    win_number: NSInteger,
) -> Retained<NSEvent> {
    match app.currentEvent() {
        Some(ev)
            if matches!(
                ev.r#type(),
                NSEventType::LeftMouseDown | NSEventType::LeftMouseDragged
            ) =>
        {
            tracing::debug!(event_type = ?ev.r#type(), "Using current NSEvent for drag session");
            ev
        }
        other => {
            if let Some(ev) = &other {
                tracing::debug!(event_type = ?ev.r#type(), "Current event not usable for drag; synthesizing");
            } else {
                tracing::debug!("No current event; synthesizing LeftMouseDragged");
            }
            let timestamp = NSProcessInfo::processInfo().systemUptime();
            NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
                NSEventType::LeftMouseDragged,
                mouse_location,
                NSEventModifierFlags::empty(),
                timestamp,
                win_number,
                None,
                0,
                1,
                1.0,
            )
            .expect("Failed to create NSEvent")
        }
    }
}

fn maybe_release_state() {
    let ready = {
        let mut guard = match DRAG_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        match guard.as_ref() {
            Some(DragState::FileDrag { ended: true, .. }) => guard.take(),
            Some(DragState::PromiseDrag {
                ended: true,
                pending_writes,
                ..
            }) if pending_writes.load(Ordering::SeqCst) == 0 => guard.take(),
            _ => None,
        }
    };

    if let Some(state) = ready {
        match state {
            DragState::FileDrag {
                delegates_ptr,
                app_handle,
                ..
            } => {
                let _ = app_handle.run_on_main_thread(move || unsafe {
                    let delegates = delegates_ptr as *mut Vec<Retained<DragDelegate>>;
                    if !delegates.is_null() {
                        drop(Box::from_raw(delegates));
                    }
                });
            }
            DragState::PromiseDrag {
                delegates_ptr,
                providers_ptr,
                prefetch,
                app_handle,
                ..
            } => {
                let temp_dir = prefetch.temp_dir.clone();
                let _ = app_handle.run_on_main_thread(move || unsafe {
                    let delegates = delegates_ptr as *mut Vec<Retained<PromiseDragDelegate>>;
                    if !delegates.is_null() {
                        drop(Box::from_raw(delegates));
                    }
                    let providers = providers_ptr as *mut Vec<Retained<NSFilePromiseProvider>>;
                    if !providers.is_null() {
                        drop(Box::from_raw(providers));
                    }
                    let _ = std::fs::remove_dir_all(&temp_dir);
                });
            }
        }
    }
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = DragDelegateIvars]
    struct DragDelegate;

    unsafe impl NSObjectProtocol for DragDelegate {}

    unsafe impl NSDraggingSource for DragDelegate {
        #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
        fn dragging_session_source_operation_mask(
            &self,
            _session: &NSDraggingSession,
            context: NSDraggingContext,
        ) -> NSDragOperation {
            let mask = NSDragOperation::Copy;
            tracing::debug!(?context, ?mask, "draggingSession:sourceOperationMaskForDraggingContext:");
            mask
        }

        #[unsafe(method(draggingSession:willBeginAtPoint:))]
        fn dragging_session_will_begin(
            &self,
            _session: &NSDraggingSession,
            point: NSPoint,
        ) {
            tracing::info!(?point, "draggingSession:willBeginAtPoint:");
        }

        #[unsafe(method(draggingSession:movedToPoint:))]
        fn dragging_session_moved(
            &self,
            _session: &NSDraggingSession,
            point: NSPoint,
        ) {
            tracing::debug!(?point, "draggingSession:movedToPoint:");
        }

        #[unsafe(method(draggingSession:endedAtPoint:operation:))]
        fn dragging_session_ended(
            &self,
            _session: &NSDraggingSession,
            _point: NSPoint,
            operation: NSDragOperation,
        ) {
            tracing::info!(?operation, "Drag session ended");

            {
                let mut guard = match DRAG_STATE.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                if let Some(DragState::FileDrag { ended, temp_dir, .. }) = guard.as_mut() {
                    *ended = true;
                    tracing::debug!(dir = %temp_dir.display(), "Keeping drag temp dir; destination may still be copying");
                }
            }

            maybe_release_state();
        }
    }
);

pub fn run_drag_on_main_thread(
    ns_window_ptr: *mut c_void,
    drag_paths: Vec<PathBuf>,
    temp_dir: PathBuf,
    app_handle: AppHandle,
) -> Result<(), String> {
    if drag_paths.is_empty() {
        return Err("No files to drag".to_string());
    }

    let ns_window: &objc2_app_kit::NSWindow =
        unsafe { &*(ns_window_ptr as *mut objc2_app_kit::NSWindow) };

    let content_view: Retained<NSView> = ns_window
        .contentView()
        .ok_or_else(|| "NSWindow has no content view".to_string())?;

    {
        let guard = match DRAG_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if guard.is_some() {
            return Err("A drag session is already in progress".to_string());
        }
    }

    super::sweep_old_staging_dirs(&temp_dir);

    let item_count = drag_paths.len();
    tracing::info!(item_count, "Starting macOS drag-out");

    let mtm = MainThreadMarker::new()
        .expect("drag must be initiated on the main thread");

    let delegate = DragDelegate::alloc(mtm).set_ivars(DragDelegateIvars);
    let delegate: Retained<DragDelegate> = unsafe { msg_send![super(delegate), init] };

    let drag_image = drag_image();

    let mouse_location = ns_window.mouseLocationOutsideOfEventStream();
    let mouse_in_view = content_view.convertPoint_fromView(mouse_location, None);
    let frame_origin = NSPoint::new(mouse_in_view.x - 32.0, mouse_in_view.y - 32.0);

    let mut dragging_items: Vec<Retained<NSDraggingItem>> = Vec::with_capacity(item_count);

    for (index, path) in drag_paths.iter().enumerate() {
        let path_str = NSString::from_str(&path.to_string_lossy());
        let url = NSURL::fileURLWithPath(&path_str);

        let writer: &ProtocolObject<dyn NSPasteboardWriting> = ProtocolObject::from_ref(&*url);
        let dragging_item = NSDraggingItem::initWithPasteboardWriter(
            NSDraggingItem::alloc(),
            writer,
        );

        let offset = index as f64 * 6.0;
        let origin = NSPoint::new(frame_origin.x + offset, frame_origin.y - offset);
        let frame = NSRect::new(origin, NSSize::new(64.0, 64.0));
        unsafe {
            dragging_item.setDraggingFrame_contents(frame, Some(&*drag_image));
        }

        dragging_items.push(dragging_item);
    }

    let items_array = NSArray::from_retained_slice(&dragging_items);

    let win_number = ns_window.windowNumber();

    let app = NSApplication::sharedApplication(mtm);

    let event = drag_event(&app, mouse_location, win_number);

    let source: &ProtocolObject<dyn NSDraggingSource> = ProtocolObject::from_ref(&*delegate);

    let session = content_view.beginDraggingSessionWithItems_event_source(
        &items_array,
        &event,
        source,
    );

    tracing::info!("Drag session started");
    tracing::debug!(
        types = session.draggingPasteboard().types().map(|t| t.len()),
        "Dragging pasteboard types"
    );

    let delegates_ptr = Box::into_raw(Box::new(vec![delegate])) as usize;

    {
        let mut guard = match DRAG_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        *guard = Some(DragState::FileDrag {
            delegates_ptr,
            temp_dir,
            ended: false,
            app_handle,
        });
    }

    Ok(())
}

fn wait_for_staging(prefetch: &DragPrefetch, remote_path: &str) -> Result<PathBuf, String> {
    let state = prefetch
        .files
        .get(remote_path)
        .cloned()
        .ok_or_else(|| format!("No staged file for {remote_path}"))?;
    loop {
        if prefetch.cancel.is_cancelled() {
            return Err("Drag cancelled".to_string());
        }
        {
            let guard = match state.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if guard.done {
                return Ok(guard.staging_path.clone());
            }
            if let Some(e) = &guard.failed {
                return Err(e.clone());
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
}

fn materialize(staging: &Path, dest: &Path) -> Result<(), String> {
    if std::fs::hard_link(staging, dest).is_ok() {
        return Ok(());
    }
    std::fs::copy(staging, dest)
        .map(|_| ())
        .map_err(|e| format!("Failed to write {}: {e}", dest.display()))
}

fn serve_promise(ivars: &PromiseDelegateIvars, dest_path: &str) -> Result<(), String> {
    let item = &ivars.item;
    if item.is_dir {
        let dest_root = Path::new(dest_path);
        std::fs::create_dir_all(dest_root)
            .map_err(|e| format!("Failed to create folder: {e}"))?;
        let prefix = format!("{}/", item.display_name);
        for child in &item.files {
            let staging = wait_for_staging(&ivars.prefetch, &child.remote_path)?;
            let rel = child
                .display_name
                .strip_prefix(&prefix)
                .unwrap_or(&child.display_name);
            let rel = sanitize_relative(rel)
                .ok_or_else(|| format!("Invalid file name: {}", child.display_name))?;
            let target = dest_root.join(rel);
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create folder: {e}"))?;
            }
            materialize(&staging, &target)?;
        }
        Ok(())
    } else {
        let remote = &item
            .files
            .first()
            .ok_or_else(|| "Nothing to drag".to_string())?
            .remote_path;
        let staging = wait_for_staging(&ivars.prefetch, remote)?;
        materialize(&staging, Path::new(dest_path))
    }
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = PromiseDelegateIvars]
    struct PromiseDragDelegate;

    unsafe impl NSObjectProtocol for PromiseDragDelegate {}

    unsafe impl NSFilePromiseProviderDelegate for PromiseDragDelegate {
        #[unsafe(method_id(filePromiseProvider:fileNameForType:))]
        fn file_name_for_type(
            &self,
            _provider: &NSFilePromiseProvider,
            _file_type: &NSString,
        ) -> Retained<NSString> {
            let name = self.ivars().item.display_name.clone();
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
            ivars.pending_writes.fetch_add(1, Ordering::SeqCst);

            let url_path = url
                .path()
                .map(|s| s.to_string())
                .unwrap_or_default();

            tracing::info!(
                url = %url_path,
                item = %ivars.item.display_name,
                "writePromiseToURL called"
            );

            let result = serve_promise(ivars, &url_path);

            match result {
                Ok(()) => {
                    tracing::info!(url = %url_path, "Promise write completed successfully");
                    completion_handler.call((std::ptr::null_mut(),));
                }
                Err(e) => {
                    tracing::error!(url = %url_path, error = %e, "Promise write failed");
                    if let Some(tid) = ivars.item.transfer_id {
                        crate::events::emit_transfer_error(
                            &ivars.app_handle,
                            tid,
                            ivars.session_id,
                            &e,
                        );
                    }
                    let ns_error = unsafe {
                        NSError::errorWithDomain_code_userInfo(
                            &NSString::from_str("AtlasSFTP"),
                            1,
                            None,
                        )
                    };
                    let err_ptr = Retained::into_raw(ns_error);
                    completion_handler.call((err_ptr,));
                }
            }

            ivars.pending_writes.fetch_sub(1, Ordering::SeqCst);
            maybe_release_state();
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

    unsafe impl NSDraggingSource for PromiseDragDelegate {
        #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
        fn dragging_session_source_operation_mask(
            &self,
            _session: &NSDraggingSession,
            context: NSDraggingContext,
        ) -> NSDragOperation {
            let mask = NSDragOperation::Copy;
            tracing::debug!(?context, ?mask, "promise sourceOperationMask");
            mask
        }

        #[unsafe(method(draggingSession:willBeginAtPoint:))]
        fn dragging_session_will_begin(
            &self,
            _session: &NSDraggingSession,
            point: NSPoint,
        ) {
            tracing::info!(?point, "promise draggingSession:willBeginAtPoint:");
        }

        #[unsafe(method(draggingSession:movedToPoint:))]
        fn dragging_session_moved(
            &self,
            _session: &NSDraggingSession,
            point: NSPoint,
        ) {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let last = LAST_MOVED_EMIT_MS.load(Ordering::Relaxed);
            if now.wrapping_sub(last) < 33 {
                return;
            }
            LAST_MOVED_EMIT_MS.store(now, Ordering::Relaxed);

            let ivars = self.ivars();
            let ns_window: &NSWindow =
                unsafe { &*(ivars.ns_window_ptr as *mut NSWindow) };
            let view_point = screen_to_view_coords(ns_window, point);
            emit_sftp_drag_moved(&ivars.app_handle, ivars.session_id, view_point.x, view_point.y);
        }

        #[unsafe(method(draggingSession:endedAtPoint:operation:))]
        fn dragging_session_ended(
            &self,
            _session: &NSDraggingSession,
            point: NSPoint,
            operation: NSDragOperation,
        ) {
            tracing::info!(?operation, "Promise drag session ended");

            let ivars = self.ivars();
            let ns_window: &NSWindow =
                unsafe { &*(ivars.ns_window_ptr as *mut NSWindow) };
            let view_point = screen_to_view_coords(ns_window, point);
            let op_str = if operation == NSDragOperation::None {
                "none"
            } else {
                "copy"
            };
            if operation != NSDragOperation::None {
                ivars.prefetch.confirm_and_emit_catchup(
                    &ivars.app_handle,
                    ivars.session_id,
                );
            }
            emit_sftp_drag_ended(
                &ivars.app_handle,
                ivars.session_id,
                op_str,
                view_point.x,
                view_point.y,
                &ivars.all_items,
            );

            {
                let mut guard = match DRAG_STATE.lock() {
                    Ok(g) => g,
                    Err(p) => p.into_inner(),
                };
                if let Some(DragState::PromiseDrag {
                    ended,
                    prefetch,
                    session_id,
                    app_handle,
                    ..
                }) = guard.as_mut()
                {
                    *ended = true;
                    if operation == NSDragOperation::None {
                        prefetch.cancel.cancel();
                        prefetch.fail_unfinished_groups(
                            app_handle,
                            *session_id,
                            "Drag cancelled or destination rejected the drop",
                        );
                    }
                }
            }

            maybe_release_state();
        }
    }
);

pub fn run_promises_drag_on_main_thread(
    ns_window_ptr: *mut c_void,
    items: Vec<DragDownloadItem>,
    prefetch: Arc<DragPrefetch>,
    app_handle: AppHandle,
    session_id: Uuid,
) -> Result<(), String> {
    if items.is_empty() {
        return Err("No files to drag".to_string());
    }

    let ns_window: &objc2_app_kit::NSWindow =
        unsafe { &*(ns_window_ptr as *mut objc2_app_kit::NSWindow) };

    let content_view: Retained<NSView> = ns_window
        .contentView()
        .ok_or_else(|| "NSWindow has no content view".to_string())?;

    {
        let guard = match DRAG_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if guard.is_some() {
            return Err("A drag session is already in progress".to_string());
        }
    }

    let file_count = items.len();
    tracing::info!(file_count, "Starting macOS promise drag-out");

    let mtm = MainThreadMarker::new()
        .expect("drag must be initiated on the main thread");

    let pending_writes = Arc::new(AtomicUsize::new(0));

    let all_items: Arc<Vec<DragEndedItem>> = Arc::new(
        items
            .iter()
            .map(|it| DragEndedItem {
                remote_path: it
                    .files
                    .first()
                    .map(|f| f.remote_path.clone())
                    .unwrap_or_default(),
                name: it.display_name.clone(),
                is_dir: it.is_dir,
            })
            .collect(),
    );

    let mut delegates: Vec<Retained<PromiseDragDelegate>> = Vec::with_capacity(file_count);
    let mut providers: Vec<Retained<NSFilePromiseProvider>> = Vec::with_capacity(file_count);
    let mut dragging_items: Vec<Retained<NSDraggingItem>> = Vec::with_capacity(file_count);

    let ns_window_ptr_usize = ns_window_ptr as usize;

    for item in items {
        let delegate = PromiseDragDelegate::alloc(mtm).set_ivars(PromiseDelegateIvars {
            item,
            prefetch: prefetch.clone(),
            app_handle: app_handle.clone(),
            session_id,
            pending_writes: pending_writes.clone(),
            all_items: all_items.clone(),
            ns_window_ptr: ns_window_ptr_usize,
        });
        let delegate: Retained<PromiseDragDelegate> = unsafe { msg_send![super(delegate), init] };

        let uti = if delegate.ivars().item.is_dir {
            NSString::from_str("public.folder")
        } else {
            uti_for_file(&delegate.ivars().item.display_name)
        };
        let provider = NSFilePromiseProvider::initWithFileType_delegate(
            NSFilePromiseProvider::alloc(),
            &uti,
            ProtocolObject::from_ref(&*delegate),
        );
        providers.push(provider);
        delegates.push(delegate);
    }

    let drag_image = drag_image();

    let mouse_location = ns_window.mouseLocationOutsideOfEventStream();
    let mouse_in_view = content_view.convertPoint_fromView(mouse_location, None);
    let frame_origin = NSPoint::new(mouse_in_view.x - 32.0, mouse_in_view.y - 32.0);

    for (index, provider) in providers.iter().enumerate() {
        let writer: &ProtocolObject<dyn NSPasteboardWriting> =
            ProtocolObject::from_ref(&**provider);

        let dragging_item = NSDraggingItem::initWithPasteboardWriter(
            NSDraggingItem::alloc(),
            writer,
        );

        let offset = index as f64 * 6.0;
        let origin = NSPoint::new(frame_origin.x + offset, frame_origin.y - offset);
        let frame = NSRect::new(origin, NSSize::new(64.0, 64.0));
        unsafe {
            dragging_item.setDraggingFrame_contents(frame, Some(&*drag_image));
        }

        dragging_items.push(dragging_item);
    }

    let items_array = NSArray::from_retained_slice(&dragging_items);

    let win_number = ns_window.windowNumber();

    let app = NSApplication::sharedApplication(mtm);

    let event = drag_event(&app, mouse_location, win_number);

    let source: &ProtocolObject<dyn NSDraggingSource> =
        ProtocolObject::from_ref(&*delegates[0]);

    let session = content_view.beginDraggingSessionWithItems_event_source(
        &items_array,
        &event,
        source,
    );

    tracing::info!("Promise drag session started");

    let pb = session.draggingPasteboard();
    match pb.types() {
        Some(types) => {
            tracing::info!(count = types.len(), "Promise dragging pasteboard types");
            for t in types.iter() {
                tracing::info!(r#type = %t.to_string(), "Promise pasteboard type");
            }
        }
        None => tracing::warn!("Promise dragging pasteboard has NO types"),
    }

    for provider in providers.iter() {
        let pb_ptr: *const NSPasteboard = std::ptr::null();
        let types: Option<Retained<NSArray<NSString>>> =
            unsafe { msg_send![&**provider, writableTypesForPasteboard: pb_ptr] };
        match types {
            Some(types) => {
                tracing::info!(count = types.len(), "Provider writableTypesForPasteboard");
                for t in types.iter() {
                    tracing::info!(r#type = %t.to_string(), "Provider writable type");
                }
            }
            None => tracing::warn!("Provider returned NO writable types"),
        }
    }

    let delegates_ptr = Box::into_raw(Box::new(delegates)) as usize;
    let providers_ptr = Box::into_raw(Box::new(providers)) as usize;

    {
        let mut guard = match DRAG_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        *guard = Some(DragState::PromiseDrag {
            delegates_ptr,
            providers_ptr,
            pending_writes,
            ended: false,
            prefetch,
            session_id,
            app_handle,
        });
    }

    Ok(())
}

pub fn cancel_drag_transfer(app: &AppHandle, _transfer_id: Uuid) -> bool {
    let guard = match DRAG_STATE.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    if let Some(DragState::PromiseDrag { prefetch, session_id, .. }) = guard.as_ref() {
        prefetch.cancel.cancel();
        prefetch.fail_unfinished_groups(app, *session_id, "Cancelled by user");
        true
    } else {
        false
    }
}
