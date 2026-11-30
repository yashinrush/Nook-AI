//! Global hotkeys (AI Spotlight, clipboard history), configurable in Settings.
//!
//! Windows ties hotkeys to the thread that registered them, so one thread owns
//! them all and re-registers when a hotkey setting changes (see `reload`).

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN,
};
use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, PostThreadMessageW, MSG, WM_APP, WM_HOTKEY};

const WM_RELOAD: u32 = WM_APP + 1;
static THREAD_ID: AtomicU32 = AtomicU32::new(0);

struct Binding {
    id: i32,
    setting: &'static str,
    default: &'static str,
    event: &'static str,
}

const BINDINGS: [Binding; 2] = [
    Binding { id: 7788, setting: "nook-spotlight-hotkey", default: "alt+space", event: "toggle-spotlight" },
    Binding { id: 7789, setting: "nook-clipboard-hotkey", default: "alt+shift+v", event: "toggle-clipboard" },
];

/// Settings keys that should trigger a re-registration when saved.
pub fn is_hotkey_setting(key: &str) -> bool {
    BINDINGS.iter().any(|b| b.setting == key)
}

/// Parses "ctrl+alt+space"-style text. Returns None for "off" or anything invalid.
pub fn parse(text: &str) -> Option<(HOT_KEY_MODIFIERS, u32)> {
    let mut mods = MOD_NOREPEAT;
    let mut key = None;
    for part in text.to_ascii_lowercase().split('+').map(str::trim) {
        match part {
            "ctrl" | "control" => mods |= MOD_CONTROL,
            "alt" => mods |= MOD_ALT,
            "shift" => mods |= MOD_SHIFT,
            "win" | "super" => mods |= MOD_WIN,
            "space" => key = Some(0x20),
            "enter" => key = Some(0x0D),
            "tab" => key = Some(0x09),
            p if p.len() == 1 && p.as_bytes()[0].is_ascii_alphanumeric() => {
                key = Some(p.as_bytes()[0].to_ascii_uppercase() as u32)
            }
            p if p.starts_with('f') && p[1..].parse::<u32>().is_ok_and(|n| (1..=12).contains(&n)) => {
                key = Some(0x70 + p[1..].parse::<u32>().unwrap() - 1)
            }
            _ => return None,
        }
    }
    // A bare key with no modifier would swallow normal typing everywhere.
    if mods == MOD_NOREPEAT && !matches!(key, Some(0x70..=0x7B)) {
        return None;
    }
    key.map(|k| (mods, k))
}

fn register_all(app: &AppHandle) {
    for b in &BINDINGS {
        unsafe {
            let _ = UnregisterHotKey(None, b.id);
        }
        let text = crate::utils::get_setting_str(app, b.setting).unwrap_or_else(|| b.default.to_string());
        if let Some((mods, vk)) = parse(&text) {
            if unsafe { RegisterHotKey(None, b.id, mods, vk) }.is_err() {
                crate::diagnostics::log(&format!("Hotkey {text} for {} is taken by another app", b.event));
            }
        }
    }
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || unsafe {
        THREAD_ID.store(GetCurrentThreadId(), Ordering::SeqCst);
        register_all(&app);
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            match msg.message {
                WM_HOTKEY => {
                    if let Some(b) = BINDINGS.iter().find(|b| msg.wParam.0 == b.id as usize) {
                        let _ = app.emit(b.event, ());
                    }
                }
                WM_RELOAD => register_all(&app),
                _ => {}
            }
        }
    });
}

/// Re-reads the hotkey settings. Safe to call from any thread.
pub fn reload() {
    let id = THREAD_ID.load(Ordering::SeqCst);
    if id != 0 {
        unsafe {
            let _ = PostThreadMessageW(id, WM_RELOAD, WPARAM(0), LPARAM(0));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hotkeys() {
        assert_eq!(parse("alt+space"), Some((MOD_NOREPEAT | MOD_ALT, 0x20)));
        assert_eq!(parse("Ctrl+Shift+V"), Some((MOD_NOREPEAT | MOD_CONTROL | MOD_SHIFT, 0x56)));
        assert_eq!(parse("f9"), Some((MOD_NOREPEAT, 0x78)));
        assert_eq!(parse("off"), None);
        assert_eq!(parse("v"), None);
        assert_eq!(parse("alt+bogus"), None);
    }
}
