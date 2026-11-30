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

fn capture(app: &AppHandle) {
    if is_private() {
        return;
    }
    let now = crate::utils::get_now_ms();
    if let Ok(text) = app.clipboard().read_text() {
        if !text.trim().is_empty() {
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
            push(app, Stored { entry, rgba: None });
            return;
        }
    }
    if let Ok(img) = app.clipboard().read_image() {
        let (w, h) = (img.width(), img.height());
        if w == 0 || h == 0 || (w as usize) * (h as usize) > MAX_IMAGE_PIXELS {
            return;
        }
        let rgba = img.rgba().to_vec();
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
        push(app, Stored { entry, rgba: Some(Arc::new(rgba)) });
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
            last_seq = seq;
            if monitoring_enabled(&app) {
                // The copying app may still hold the clipboard open; give it a moment.
                std::thread::sleep(std::time::Duration::from_millis(60));
                capture(&app);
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
