//! Managed Audiveris versions shared by the desktop and transcription service.
use std::path::{Path, PathBuf};

/// Compatible releases in preference order. Add a release here when upgrading.
pub const VERSIONS: &[&str] = &["5.11.0"];
/// Release offered for new installations and manual updates.
pub const TARGET_VERSION: &str = VERSIONS[VERSIONS.len() - 1];

/// Return the newest compatible installed release and its executable.
pub fn installed(home: &Path) -> Option<(&'static str, PathBuf)> {
    installed_from(home, VERSIONS)
}

fn installed_from<'a>(home: &Path, versions: &[&'a str]) -> Option<(&'a str, PathBuf)> {
    versions
        .iter()
        .rev()
        .find_map(|&version| executable(home, version).map(|path| (version, path)))
}

/// Locate the executable of a managed release.
pub fn executable(home: &Path, version: &str) -> Option<PathBuf> {
    let root = home.join("omr/audiveris").join(version);
    #[cfg(target_os = "macos")]
    {
        let path = root.join("Audiveris.app/Contents/MacOS/Audiveris");
        path.is_file().then_some(path)
    }
    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    {
        find_windows_executable(&root)
    }
    #[cfg(not(any(
        target_os = "macos",
        all(target_os = "windows", target_arch = "x86_64")
    )))]
    {
        let _ = root;
        None
    }
}

#[cfg(all(target_os = "windows", target_arch = "x86_64"))]
fn find_windows_executable(directory: &Path) -> Option<PathBuf> {
    for entry in std::fs::read_dir(directory).ok()?.flatten() {
        let kind = entry.file_type().ok()?;
        let path = entry.path();
        if kind.is_file() && entry.file_name().eq_ignore_ascii_case("Audiveris.exe") {
            return Some(path);
        }
        if kind.is_dir() {
            if let Some(executable) = find_windows_executable(&path) {
                return Some(executable);
            }
        }
    }
    None
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn keeps_using_old_version_until_new_version_is_installed() {
        let home = tempfile::tempdir().unwrap();
        let versions = ["5.11.0", "5.12.0"];
        let executable = |version: &str| {
            home.path()
                .join("omr/audiveris")
                .join(version)
                .join("Audiveris.app/Contents/MacOS/Audiveris")
        };
        for version in versions {
            let path = executable(version);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            if version == "5.11.0" {
                std::fs::write(path, b"old").unwrap();
            }
        }
        assert_eq!(installed_from(home.path(), &versions).unwrap().0, "5.11.0");
        std::fs::write(executable("5.12.0"), b"new").unwrap();
        assert_eq!(installed_from(home.path(), &versions).unwrap().0, "5.12.0");
        assert!(executable("5.11.0").exists());
    }
}
