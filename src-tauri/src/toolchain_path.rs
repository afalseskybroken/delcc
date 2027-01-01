//! Resolve tool paths before consent, probing or changing a child process cwd.
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

pub(crate) fn absolute_at(path: &Path, cwd: &Path) -> Option<PathBuf> {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        cwd.join(path)
    };
    // Reject drive-relative Windows paths that joining cannot make absolute.
    absolute.is_absolute().then_some(absolute)
}

pub(crate) fn resolve_at(name: &str, search: &OsStr, cwd: &Path) -> Option<PathBuf> {
    let requested = Path::new(name);
    if requested.is_absolute() || requested.components().count() > 1 {
        return absolute_at(requested, cwd).filter(|p| p.is_file());
    }
    for dir in std::env::split_paths(search) {
        // An empty entry must not silently opt the working directory into lookup.
        if dir.as_os_str().is_empty() {
            continue;
        }
        let Some(direct) = absolute_at(&dir.join(name), cwd) else {
            continue;
        };
        if direct.is_file() {
            return Some(direct);
        }
        #[cfg(windows)]
        {
            let exe = direct.with_extension("exe");
            if exe.is_file() {
                return Some(exe);
            }
        }
    }
    None
}

pub(crate) fn resolve(name: &str) -> Option<PathBuf> {
    resolve_at(
        name,
        std::env::var_os("PATH").as_deref().unwrap_or_default(),
        &std::env::current_dir().ok()?,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    struct Fixture(PathBuf);
    impl Fixture {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!(
                "delcc-path-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir(&dir).unwrap();
            Self(dir)
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn relative_search_is_pinned_to_captured_directory() {
        let fixture = Fixture::new();
        std::fs::create_dir(fixture.0.join("tools")).unwrap();
        let binary = fixture.0.join("tools").join("fixture-compiler.exe");
        std::fs::write(&binary, b"never executed").unwrap();
        let search = std::env::join_paths([Path::new("tools")]).unwrap();
        let pinned = resolve_at("fixture-compiler.exe", &search, &fixture.0).unwrap();
        assert!(pinned.is_absolute());
        assert_eq!(pinned, binary);
        assert_eq!(
            absolute_at(&pinned, &fixture.0.join("other")).unwrap(),
            binary
        );
        assert_eq!(
            resolve_at("tools/fixture-compiler.exe", OsStr::new(""), &fixture.0).unwrap(),
            binary
        );
    }

    #[test]
    fn empty_entries_do_not_search_current_directory() {
        let fixture = Fixture::new();
        std::fs::write(fixture.0.join("fixture-compiler.exe"), b"never executed").unwrap();
        assert!(resolve_at("fixture-compiler.exe", OsStr::new(""), &fixture.0).is_none());
        let explicit = std::env::join_paths([Path::new(".")]).unwrap();
        assert!(resolve_at("fixture-compiler.exe", &explicit, &fixture.0)
            .unwrap()
            .is_absolute());
    }
}
