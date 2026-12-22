use std::path::Path;

#[derive(Clone)]
pub struct LaunchArgs {
    pub uninstall: bool,
    pub prefill_install_dir: Option<String>,
    pub prefill_all_users: bool,
    pub prefill_desktop_shortcut: bool,
    pub auto_install: bool,
    pub auto_uninstall: bool,
}

pub fn is_uninstaller_exe(exe_path: Option<&Path>) -> bool {
    exe_path
        .and_then(|p| p.file_name())
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("uninstall.exe"))
}

pub fn parse_launch_args_from(exe_path: Option<&Path>, args: &[String]) -> LaunchArgs {
    // Only honor uninstall mode when running as uninstall.exe so passing
    // --uninstall to Nook-Setup-x.exe in Downloads can never target that folder.
    let launched_as_uninstaller = is_uninstaller_exe(exe_path);
    let mut out = LaunchArgs {
        uninstall: launched_as_uninstaller,
        prefill_install_dir: None,
        prefill_all_users: false,
        prefill_desktop_shortcut: true,
        auto_install: false,
        auto_uninstall: false,
    };
    for arg in args {
        if arg == "--all-users" {
            out.prefill_all_users = true;
        } else if arg == "--auto-uninstall" && launched_as_uninstaller {
            out.auto_uninstall = true;
        } else if arg == "--auto-install" && !launched_as_uninstaller {
            out.auto_install = true;
        } else if arg == "--no-desktop-shortcut" {
            out.prefill_desktop_shortcut = false;
        } else if let Some(v) = arg.strip_prefix("--install-dir=") {
            out.prefill_install_dir = Some(v.trim_matches('"').to_string());
        }
    }
    out
}

pub fn parse_launch_args() -> LaunchArgs {
    let exe_path = std::env::current_exe().ok();
    let args: Vec<String> = std::env::args().skip(1).collect();
    parse_launch_args_from(exe_path.as_deref(), &args)
}

#[cfg(test)]
mod tests {
    use super::parse_launch_args_from;
    use std::path::Path;

    #[test]
    fn ignores_uninstall_flags_when_not_uninstall_exe() {
        let args = vec!["--uninstall".to_string(), "--auto-uninstall".to_string()];
        let parsed = parse_launch_args_from(
            Some(Path::new(r"C:\Users\alice\Downloads\Nook-Setup-1.4.1.exe")),
            &args,
        );
        assert!(!parsed.uninstall);
        assert!(!parsed.auto_uninstall);
    }

    #[test]
    fn enters_uninstall_mode_when_launched_as_uninstall_exe() {
        let args = vec!["--uninstall".to_string(), "--auto-uninstall".to_string()];
        let parsed = parse_launch_args_from(
            Some(Path::new(r"C:\Users\alice\AppData\Local\Programs\Nook\Uninstall.exe")),
            &args,
        );
        assert!(parsed.uninstall);
        assert!(parsed.auto_uninstall);
    }
}
