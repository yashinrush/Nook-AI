//! Focus mode helpers: quieting notifications, and power actions for Spotlight.
//!
//! Windows has no public Do Not Disturb API. We flip the per-user switch that
//! controls notification banners (HKCU ...\PushNotifications\ToastEnabled) and
//! remember the previous value in settings, so it's restored on stop, on quit,
//! and on the next launch if Nook crashed mid-session.

use tauri::AppHandle;
use windows::core::w;
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegGetValueW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE,
    REG_DWORD, REG_OPTION_NON_VOLATILE, RRF_RT_REG_DWORD,
};

const RESTORE_KEY: &str = "nook-focus-dnd-restore";

fn read_toasts_enabled() -> bool {
    let mut value: u32 = 1;
    let mut size = std::mem::size_of::<u32>() as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"),
            w!("ToastEnabled"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut value as *mut u32 as *mut _),
            Some(&mut size),
        )
    };
    // Missing value means Windows' default: banners on.
    status.is_err() || value != 0
}

fn write_toasts_enabled(enabled: bool) -> Result<(), String> {
    unsafe {
        let mut key = HKEY::default();
        RegCreateKeyExW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"),
            None,
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE,
            None,
            &mut key,
            None,
        )
        .ok()
        .map_err(|e| e.to_string())?;
        let value: u32 = enabled as u32;
        let result = RegSetValueExW(key, w!("ToastEnabled"), None, REG_DWORD, Some(&value.to_le_bytes()));
        let _ = RegCloseKey(key);
        result.ok().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn get_do_not_disturb() -> bool {
    !read_toasts_enabled()
}

#[tauri::command]
pub fn set_do_not_disturb(app: AppHandle, enabled: bool) -> Result<(), String> {
    let restore = crate::utils::get_setting_str(&app, RESTORE_KEY);
    if enabled {
        if restore.is_none() {
            // Remember what to go back to before changing anything.
            let was = if read_toasts_enabled() { "on" } else { "off" };
            crate::commands::save_setting(app.clone(), RESTORE_KEY.into(), serde_json::Value::String(was.into()))?;
        }
        write_toasts_enabled(false)
    } else {
        write_toasts_enabled(restore.as_deref() != Some("off"))?;
        crate::commands::save_setting(app, RESTORE_KEY.into(), serde_json::Value::Null)
    }
}

/// Undo a Do Not Disturb that Nook turned on. Called on quit and at startup.
pub fn restore(app: &AppHandle) {
    if let Some(prev) = crate::utils::get_setting_str(app, RESTORE_KEY) {
        let _ = write_toasts_enabled(prev != "off");
        let _ = crate::commands::save_setting(app.clone(), RESTORE_KEY.into(), serde_json::Value::Null);
    }
}

/// Power actions with fixed arguments (never a shell string).
#[tauri::command]
pub fn system_power(action: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    let (exe, args): (&str, &[&str]) = match action.as_str() {
        "lock" => ("rundll32.exe", &["user32.dll,LockWorkStation"]),
        "sleep" => ("rundll32.exe", &["powrprof.dll,SetSuspendState", "0,1,0"]),
        "restart" => ("shutdown.exe", &["/r", "/t", "0"]),
        "shutdown" => ("shutdown.exe", &["/s", "/t", "0"]),
        "signout" => ("shutdown.exe", &["/l"]),
        _ => return Err(format!("Unknown power action: {action}")),
    };
    std::process::Command::new(exe)
        .args(args)
        .creation_flags(NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
