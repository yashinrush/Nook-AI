use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;

fn nook_running() -> bool {
    std::process::Command::new("tasklist")
        .args(["/FI", "IMAGENAME eq nook.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).contains("nook.exe"))
}

fn stop_running_nook() {
    let _ = std::process::Command::new("taskkill")
        .args(["/IM", "nook.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    for _ in 0..12 {
        if !nook_running() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }

    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/T", "/IM", "nook.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    for _ in 0..12 {
        if !nook_running() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

const NOOK_INSTALL_FILES: [&str; 3] = ["nook.exe", "uninstall.exe", ".install-scope"];

fn run_once_key(all_users: bool) -> &'static str {
    if all_users {
        r"HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    } else {
        r"HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    }
}

/// Refuse to uninstall unless `nook.exe` sits alongside the uninstaller.
pub fn verify_uninstall_dir(install_dir: &Path) -> Result<(), String> {
    if !install_dir.join("nook.exe").is_file() {
        return Err(
            "Refusing to uninstall: nook.exe was not found next to the uninstaller.".to_string(),
        );
    }
    Ok(())
}

fn build_cleanup_script(pid: u32, install_dir: &Path, all_users: bool) -> String {
    let dir_ps = install_dir.to_string_lossy().replace('\'', "''");
    let files_ps = NOOK_INSTALL_FILES
        .iter()
        .map(|f| format!("'{f}'"))
        .collect::<Vec<_>>()
        .join(", ");

    // Delete only Nook's own files, then remove the directory only if empty.
    format!(
        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; \
         $dir = '{dir}'; \
         $files = @({files}); \
         for ($i = 0; $i -lt 40; $i++) {{ \
           $remaining = $false; \
           foreach ($f in $files) {{ \
             $p = Join-Path $dir $f; \
             if (Test-Path -LiteralPath $p) {{ \
               Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue; \
               if (Test-Path -LiteralPath $p) {{ $remaining = $true }} \
             }} \
           }}; \
           if (-not $remaining) {{ break }}; \
           Start-Sleep -Milliseconds 500 \
         }}; \
         $left = @($files | ForEach-Object {{ Join-Path $dir $_ }} | Where-Object {{ Test-Path -LiteralPath $_ }}); \
         if ($left.Count -eq 0) {{ \
           if ((Test-Path -LiteralPath $dir) -and @(Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue).Count -eq 0) {{ \
             try {{ [System.IO.Directory]::Delete($dir, $false) }} catch {{}} \
           }} \
         }} else {{ \
           Add-Content (Join-Path $env:TEMP 'nook-uninstall.log') ('Could not remove Nook files in ' + $dir + ': ' + ($left -join ', ')); \
           $cmd = 'cmd /c del /f /q \"' + ($left -join '\" \"') + '\" 2>nul & rd \"' + $dir + '\" 2>nul'; \
           New-ItemProperty -Path '{run_once}' -Name 'NookCleanup' -Value $cmd -Force -ErrorAction SilentlyContinue | Out-Null \
         }}",
        pid = pid,
        dir = dir_ps,
        files = files_ps,
        run_once = run_once_key(all_users)
    )
}

pub fn uninstall(install_dir: &Path, all_users: bool, shortcuts: &[PathBuf]) -> Result<(), String> {
    verify_uninstall_dir(install_dir)?;

    stop_running_nook();

    for s in shortcuts {
        let _ = std::fs::remove_file(s);
    }

    let _ = crate::registry::remove_uninstall_entry(all_users);

    let ps_command = build_cleanup_script(std::process::id(), install_dir, all_users);

    let spawn = |flags: u32| {
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_command])
            .current_dir(std::env::temp_dir())
            .creation_flags(flags)
            .spawn()
    };
    spawn(CREATE_NO_WINDOW | CREATE_BREAKAWAY_FROM_JOB)
        .or_else(|_| spawn(CREATE_NO_WINDOW))
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{build_cleanup_script, verify_uninstall_dir};

    #[test]
    fn refuses_uninstall_when_nook_exe_missing() {
        let dir = std::env::temp_dir().join(format!("nook-uninstall-missing-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        std::fs::write(dir.join("other.txt"), b"keep me").expect("write other file");

        let err = verify_uninstall_dir(&dir).expect_err("must refuse without nook.exe");
        assert!(err.contains("nook.exe"), "unexpected error: {err}");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn allows_uninstall_when_nook_exe_present() {
        let dir = std::env::temp_dir().join(format!("nook-uninstall-present-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        std::fs::write(dir.join("nook.exe"), b"binary").expect("write nook.exe");

        verify_uninstall_dir(&dir).expect("should allow when nook.exe exists");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn cleanup_script_never_uses_recursive_delete() {
        let script = build_cleanup_script(
            1234,
            std::path::Path::new(r"C:\Users\O'Brien\Programs\Nook"),
            false,
        );
        assert!(!script.contains("-Recurse"));
        assert!(!script.contains("rd /s"));
        assert!(script.contains("'nook.exe', 'uninstall.exe', '.install-scope'"));
        assert!(script.contains("[System.IO.Directory]::Delete($dir, $false)"));
        assert!(script.contains(r"C:\Users\O''Brien\Programs\Nook"));
    }
}
