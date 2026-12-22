//! Clipboard history: text and images copied anywhere, newest first.
//!
//! Privacy rules:
//! - History lives in memory only. Pinned *text* entries are the one thing
//!   written to disk (clipboard-pins.json), because the user asked to keep them.
//! - Anything a password manager marks as private is skipped, using the
//!   standard Windows formats `ExcludeClipboardContentFromMonitorProcessing`
//!   and `CanIncludeInClipboardHistory` (the same signals Win+V honours).
//! - Monitoring stops entirely when `nook-clipboard-enabled` is "false".

use base64::{engine::general_purpose, Engine as _};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;
use windows::core::w;
use windows::Win32::System::DataExchange::{GetClipboardSequenceNumber, IsClipboardFormatAvailable, RegisterClipboardFormatW};

const MAX_UNPINNED: usize = 40;
const MAX_IMAGES: usize = 8;
const MAX_TEXT_CHARS: usize = 20_000;
const MAX_IMAGE_PIXELS: usize = 4096 * 4096;
const POLL_MS: u64 = 500;

#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct ClipEntry {
    pub id: u64,
    /// "text" or "image"
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// PNG data URL thumbnail, images only.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<String>,
    pub width: u32,
    pub height: u32,
    pub pinned: bool,
    pub at_ms: i64,
}

struct Stored {
    entry: ClipEntry,
    /// Full-size RGBA for images, so they can be copied back.
    rgba: Option<Arc<Vec<u8>>>,
}

static HISTORY: OnceLock<Mutex<Vec<Stored>>> = OnceLock::new();
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

fn history() -> &'static Mutex<Vec<Stored>> {
    HISTORY.get_or_init(|| Mutex::new(Vec::new()))
}

fn pins_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("clipboard-pins.json"))
}

fn save_pins(app: &AppHandle, items: &[Stored]) {
    let pins: Vec<&ClipEntry> = items.iter().filter(|s| s.entry.pinned && s.entry.kind == "text").map(|s| &s.entry).collect();
    if let (Some(path), Ok(json)) = (pins_path(app), serde_json::to_vec(&pins)) {
        let _ = crate::utils::atomic_write_file(&path, &json);
    }
}

fn load_pins(app: &AppHandle) {
    let Some(path) = pins_path(app) else { return };
    let Ok(raw) = std::fs::read(&path) else { return };
    let Ok(pins) = serde_json::from_slice::<Vec<ClipEntry>>(&raw) else { return };
    if let Ok(mut h) = history().lock() {
        for mut entry in pins {
            entry.id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
            entry.pinned = true;
            h.push(Stored { entry, rgba: None });
        }
    }
}

fn monitoring_enabled(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, "nook-clipboard-enabled").as_deref() != Some("false")
}

/// True when the copying app asked monitors / history to ignore this content.
fn is_private() -> bool {
    unsafe {
        let exclude = RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
        let can_include = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
        // Apps only set CanIncludeInClipboardHistory to opt *out* (value 0);
        // treating its presence as private avoids opening the clipboard to read it.
        (exclude != 0 && IsClipboardFormatAvailable(exclude).is_ok())
            || (can_include != 0 && IsClipboardFormatAvailable(can_include).is_ok())
    }
}

fn thumbnail(rgba: &[u8], width: u32, height: u32) -> Option<String> {
    let img = image::RgbaImage::from_raw(width, height, rgba.to_vec())?;
    let thumb = image::DynamicImage::ImageRgba8(img).thumbnail(240, 160);
    let mut out = Vec::new();
    thumb.write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png).ok()?;
    Some(format!("data:image/png;base64,{}", general_purpose::STANDARD.encode(out)))
}

/// Inserts at the top, moving an identical existing entry instead of duplicating it.
fn push(app: &AppHandle, mut stored: Stored) {
    let Ok(mut h) = history().lock() else { return };
    let same = |s: &Stored| match (&s.entry.text, &stored.entry.text) {
        (Some(a), Some(b)) => a == b,
        (None, None) => s.rgba.as_deref() == stored.rgba.as_deref() && s.rgba.is_some(),
        _ => false,
    };
    if let Some(pos) = h.iter().position(same) {
        let old = h.remove(pos);
        stored.entry.pinned = old.entry.pinned;
        stored.entry.id = old.entry.id;
        if stored.rgba.is_none() {
            stored.rgba = old.rgba;
        }
    }
    h.insert(0, stored);

    // Trim unpinned entries, and keep only a few full-size images in memory.
    let mut unpinned = 0;
    let mut images = 0;
    h.retain(|s| {
        if s.entry.pinned {
            return true;
        }
        unpinned += 1;
        if s.entry.kind == "image" {
            images += 1;
            if images > MAX_IMAGES {
                return false;
            }
        }
        unpinned <= MAX_UNPINNED
    });
    drop(h);
    let _ = app.emit("clipboard-changed", ());
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CaptureOutcome {
    /// Processed this clipboard sequence (captured or intentionally skipped).
    Advance(u32),
    /// Clipboard was busy or changed mid-read; retry without advancing `last_seq`.
    Retry,
}

enum ReadOutcome<T> {
    Ok(T),
    EmptyOrUnsupported,
    Busy,
}

trait ClipboardReader {
    fn sequence_number(&self) -> u32;
    fn is_private(&self) -> bool;
    fn read_text(&self) -> ReadOutcome<String>;
    fn read_image(&self) -> ReadOutcome<(u32, u32, Vec<u8>)>;
}

fn is_clipboard_busy_error(err: &impl std::fmt::Display) -> bool {
    let msg = err.to_string().to_ascii_lowercase();
    msg.contains("held by another party") || msg.contains("occupied")
}

struct TauriClipboardReader<'a> {
    app: &'a AppHandle,
}

impl ClipboardReader for TauriClipboardReader<'_> {
    fn sequence_number(&self) -> u32 {
        unsafe { GetClipboardSequenceNumber() }
    }

    fn is_private(&self) -> bool {
        is_private()
    }

    fn read_text(&self) -> ReadOutcome<String> {
        match self.app.clipboard().read_text() {
            Ok(text) => ReadOutcome::Ok(text),
            Err(e) if is_clipboard_busy_error(&e) => ReadOutcome::Busy,
            Err(_) => ReadOutcome::EmptyOrUnsupported,
        }
    }

    fn read_image(&self) -> ReadOutcome<(u32, u32, Vec<u8>)> {
        match self.app.clipboard().read_image() {
            Ok(img) => ReadOutcome::Ok((img.width(), img.height(), img.rgba().to_vec())),
            Err(e) if is_clipboard_busy_error(&e) => ReadOutcome::Busy,
            Err(_) => ReadOutcome::EmptyOrUnsupported,
        }
    }
}

/// Validates that the clipboard sequence number stayed constant and did not
/// become private between the pre-read check and completion of the read.
fn confirm_unmodified(reader: &impl ClipboardReader, seq_before: u32) -> Option<CaptureOutcome> {
    let seq_after = reader.sequence_number();
    if seq_after != seq_before {
        return Some(CaptureOutcome::Retry);
    }
    if reader.is_private() {
        let seq_check = reader.sequence_number();
        return Some(if seq_check == seq_before {
            CaptureOutcome::Advance(seq_check)
        } else {
            CaptureOutcome::Retry
        });
    }
    None
}

fn capture_with_reader<F>(reader: &impl ClipboardReader, mut on_capture: F) -> CaptureOutcome
where
    F: FnMut(Stored),
{
    let seq_before = reader.sequence_number();
    if reader.is_private() {
        let seq_after = reader.sequence_number();
        return if seq_after == seq_before {
            CaptureOutcome::Advance(seq_after)
        } else {
            CaptureOutcome::Retry
        };
    }

    let now = crate::utils::get_now_ms();
    match reader.read_text() {
        ReadOutcome::Ok(text) if !text.trim().is_empty() => {
            if let Some(abort) = confirm_unmodified(reader, seq_before) {
                return abort;
            }
            let text: String = text.chars().take(MAX_TEXT_CHARS).collect();
            let entry = ClipEntry {
                id: NEXT_ID.fetch_add(1, Ordering::Relaxed),
                kind: "text".into(),
                text: Some(text),
                preview: None,
                width: 0,
                height: 0,
                pinned: false,
                at_ms: now,
            };
            on_capture(Stored { entry, rgba: None });
            return CaptureOutcome::Advance(seq_before);
        }
        ReadOutcome::Ok(_) => {
            if reader.sequence_number() != seq_before {
                return CaptureOutcome::Retry;
            }
        }
        ReadOutcome::Busy => return CaptureOutcome::Retry,
        ReadOutcome::EmptyOrUnsupported => {
            if reader.sequence_number() != seq_before {
                return CaptureOutcome::Retry;
            }
        }
    }

    match reader.read_image() {
        ReadOutcome::Ok((w, h, rgba)) => {
            if let Some(abort) = confirm_unmodified(reader, seq_before) {
                return abort;
            }
            if w == 0 || h == 0 || (w as usize) * (h as usize) > MAX_IMAGE_PIXELS {
                return CaptureOutcome::Advance(seq_before);
            }
            let entry = ClipEntry {
                id: NEXT_ID.fetch_add(1, Ordering::Relaxed),
                kind: "image".into(),
                text: None,
                preview: thumbnail(&rgba, w, h),
                width: w,
                height: h,
                pinned: false,
                at_ms: now,
            };
            on_capture(Stored { entry, rgba: Some(Arc::new(rgba)) });
            CaptureOutcome::Advance(seq_before)
        }
        ReadOutcome::Busy => CaptureOutcome::Retry,
        ReadOutcome::EmptyOrUnsupported => {
            if let Some(abort) = confirm_unmodified(reader, seq_before) {
                return abort;
            }
            CaptureOutcome::Advance(seq_before)
        }
    }
}

/// Starts the watcher. Polls the clipboard *sequence number* (a cheap
/// counter), and only reads contents when it changes.
pub fn start(app: AppHandle) {
    load_pins(&app);
    std::thread::spawn(move || {
        let mut last_seq = unsafe { GetClipboardSequenceNumber() };
        loop {
            std::thread::sleep(std::time::Duration::from_millis(POLL_MS));
            if crate::state::SHUTTING_DOWN.load(Ordering::Relaxed) {
                break;
            }
            let seq = unsafe { GetClipboardSequenceNumber() };
            if seq == last_seq {
                continue;
            }
            // The copying app may still hold the clipboard open; give it a moment.
            std::thread::sleep(std::time::Duration::from_millis(60));
            if crate::state::SHUTTING_DOWN.load(Ordering::Relaxed) {
                break;
            }
            if !monitoring_enabled(&app) {
                last_seq = unsafe { GetClipboardSequenceNumber() };
                continue;
            }
            let reader = TauriClipboardReader { app: &app };
            if let CaptureOutcome::Advance(done_seq) = capture_with_reader(&reader, |stored| {
                push(&app, stored);
            }) {
                last_seq = done_seq;
            }
        }
    });
}

#[tauri::command]
pub fn clipboard_history() -> Vec<ClipEntry> {
    history().lock().map(|h| h.iter().map(|s| s.entry.clone()).collect()).unwrap_or_default()
}

#[tauri::command]
pub fn clipboard_copy(app: AppHandle, id: u64) -> Result<(), String> {
    let found = history()
        .lock()
        .map_err(|e| e.to_string())?
        .iter()
        .find(|s| s.entry.id == id)
        .map(|s| (s.entry.clone(), s.rgba.clone()));
    let (entry, rgba) = found.ok_or("That item is no longer in the history.")?;
    match (entry.text, rgba) {
        (Some(text), _) => app.clipboard().write_text(text).map_err(|e| e.to_string()),
        (None, Some(rgba)) => {
            let img = tauri::image::Image::new(&rgba, entry.width, entry.height);
            app.clipboard().write_image(&img).map_err(|e| e.to_string())
        }
        _ => Err("This image is no longer in memory.".into()),
    }
}

#[tauri::command]
pub fn clipboard_set_pinned(app: AppHandle, id: u64, pinned: bool) -> Result<(), String> {
    let mut h = history().lock().map_err(|e| e.to_string())?;
    if let Some(s) = h.iter_mut().find(|s| s.entry.id == id) {
        s.entry.pinned = pinned;
    }
    save_pins(&app, &h);
    drop(h);
    let _ = app.emit("clipboard-changed", ());
    Ok(())
}

#[tauri::command]
pub fn clipboard_delete(app: AppHandle, id: u64) -> Result<(), String> {
    let mut h = history().lock().map_err(|e| e.to_string())?;
    let was_pinned = h.iter().any(|s| s.entry.id == id && s.entry.pinned);
    h.retain(|s| s.entry.id != id);
    if was_pinned {
        save_pins(&app, &h);
    }
    drop(h);
    let _ = app.emit("clipboard-changed", ());
    Ok(())
}

/// Clears everything except pinned items.
#[tauri::command]
pub fn clipboard_clear(app: AppHandle) -> Result<(), String> {
    history().lock().map_err(|e| e.to_string())?.retain(|s| s.entry.pinned);
    let _ = app.emit("clipboard-changed", ());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{capture_with_reader, CaptureOutcome, ClipboardReader, ReadOutcome, Stored};
    use std::cell::{Cell, RefCell};

    struct MockReader {
        seq: Cell<u32>,
        private: Cell<bool>,
        text_calls: Cell<usize>,
        image_calls: Cell<usize>,
        on_read_text: RefCell<Box<dyn Fn(&MockReader) -> ReadOutcome<String>>>,
        on_read_image: RefCell<Box<dyn Fn(&MockReader) -> ReadOutcome<(u32, u32, Vec<u8>)>>>,
    }

    impl MockReader {
        fn new(seq: u32) -> Self {
            Self {
                seq: Cell::new(seq),
                private: Cell::new(false),
                text_calls: Cell::new(0),
                image_calls: Cell::new(0),
                on_read_text: RefCell::new(Box::new(|_| ReadOutcome::EmptyOrUnsupported)),
                on_read_image: RefCell::new(Box::new(|_| ReadOutcome::EmptyOrUnsupported)),
            }
        }
    }

    impl ClipboardReader for MockReader {
        fn sequence_number(&self) -> u32 {
            self.seq.get()
        }

        fn is_private(&self) -> bool {
            self.private.get()
        }

        fn read_text(&self) -> ReadOutcome<String> {
            self.text_calls.set(self.text_calls.get() + 1);
            (self.on_read_text.borrow())(self)
        }

        fn read_image(&self) -> ReadOutcome<(u32, u32, Vec<u8>)> {
            self.image_calls.set(self.image_calls.get() + 1);
            (self.on_read_image.borrow())(self)
        }
    }

    #[test]
    fn discards_text_when_password_manager_writes_during_read() {
        let reader = MockReader::new(10);
        *reader.on_read_text.borrow_mut() = Box::new(|r| {
            // Simulate a password manager copying a secret right between is_private() and read_text().
            r.seq.set(11);
            r.private.set(true);
            ReadOutcome::Ok("secret-password".to_string())
        });

        let mut captured: Vec<Stored> = Vec::new();
        let outcome = capture_with_reader(&reader, |s| captured.push(s));
        assert_eq!(outcome, CaptureOutcome::Retry);
        assert!(captured.is_empty(), "secret must not be recorded");

        // Next poll inspects seq 11 cleanly and performs a deliberate privacy skip.
        reader.text_calls.set(0);
        let outcome = capture_with_reader(&reader, |s| captured.push(s));
        assert_eq!(outcome, CaptureOutcome::Advance(11));
        assert_eq!(reader.text_calls.get(), 0, "private clipboard must not be read");
        assert!(captured.is_empty());
    }

    #[test]
    fn discards_image_when_sequence_changes_during_read() {
        let reader = MockReader::new(20);
        *reader.on_read_image.borrow_mut() = Box::new(|r| {
            r.seq.set(21);
            r.private.set(true);
            ReadOutcome::Ok((1, 1, vec![255, 0, 0, 255]))
        });

        let mut captured: Vec<Stored> = Vec::new();
        let outcome = capture_with_reader(&reader, |s| captured.push(s));
        assert_eq!(outcome, CaptureOutcome::Retry);
        assert!(captured.is_empty(), "image from changed seq must be discarded");
    }

    #[test]
    fn retries_without_advancing_when_clipboard_is_busy() {
        let reader = MockReader::new(30);
        *reader.on_read_text.borrow_mut() = Box::new(|_| ReadOutcome::Busy);

        let mut captured: Vec<Stored> = Vec::new();
        let outcome = capture_with_reader(&reader, |s| captured.push(s));
        assert_eq!(outcome, CaptureOutcome::Retry);
        assert_eq!(reader.image_calls.get(), 0);
        assert!(captured.is_empty());

        // Clipboard becomes free on the retry with the same seq 30.
        *reader.on_read_text.borrow_mut() = Box::new(|_| ReadOutcome::Ok("hello".to_string()));
        let outcome = capture_with_reader(&reader, |s| captured.push(s));
        assert_eq!(outcome, CaptureOutcome::Advance(30));
        assert_eq!(captured.len(), 1);
        assert_eq!(captured[0].entry.text.as_deref(), Some("hello"));
    }

    #[test]
    fn advances_when_clipboard_is_private_or_unsupported_and_stable() {
        let private_reader = MockReader::new(40);
        private_reader.private.set(true);
        let mut captured: Vec<Stored> = Vec::new();
        assert_eq!(
            capture_with_reader(&private_reader, |s| captured.push(s)),
            CaptureOutcome::Advance(40)
        );
        assert_eq!(private_reader.text_calls.get(), 0);

        let file_reader = MockReader::new(41);
        assert_eq!(
            capture_with_reader(&file_reader, |s| captured.push(s)),
            CaptureOutcome::Advance(41)
        );
        assert!(captured.is_empty());
    }

    #[test]
    fn captures_valid_image_when_sequence_is_stable() {
        let reader = MockReader::new(50);
        *reader.on_read_image.borrow_mut() = Box::new(|_| ReadOutcome::Ok((2, 2, vec![0xAA; 16])));

        let mut captured: Vec<Stored> = Vec::new();
        assert_eq!(
            capture_with_reader(&reader, |s| captured.push(s)),
            CaptureOutcome::Advance(50)
        );
        assert_eq!(captured.len(), 1);
        assert_eq!(captured[0].entry.kind, "image");
        assert_eq!((captured[0].entry.width, captured[0].entry.height), (2, 2));
    }
}
