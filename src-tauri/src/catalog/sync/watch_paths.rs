use crate::catalog::scan_settings;
use crate::catalog::sync::WatchScope;
use std::env;
use std::path::PathBuf;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::catalog) struct WatchRoot {
    pub path: PathBuf,
    pub scope: WatchScope,
}

impl WatchRoot {
    fn new(path: PathBuf, scope: WatchScope) -> Self {
        Self { path, scope }
    }
}

pub(in crate::catalog) fn default_portable_exclusions() -> Vec<PathBuf> {
    [
        "WINDIR",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
        "APPDATA",
        "LOCALAPPDATA",
    ]
    .into_iter()
    .filter_map(env::var_os)
    .map(PathBuf::from)
    .collect()
}

pub(in crate::catalog) fn watcher_paths(
    settings: &scan_settings::ScanSettings,
    tracked: &[crate::catalog::volumes::TrackedVolume],
) -> Vec<WatchRoot> {
    let mut roots = vec![WatchRoot::new(
        PathBuf::from(r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs"),
        WatchScope::START_MENU,
    )];
    if let Some(appdata) = env::var_os("APPDATA") {
        roots.push(WatchRoot::new(
            PathBuf::from(appdata).join(r"Microsoft\Windows\Start Menu\Programs"),
            WatchScope::START_MENU,
        ));
    }
    let mounted = crate::platform::windows::volumes::mounted_volumes();
    let resolution =
        crate::catalog::volumes::resolve_folders(&settings.included_paths, tracked, &mounted);
    roots.extend(
        watched_portable_paths(
            &resolution,
            crate::platform::windows::volumes::is_removable_disk,
        )
        .into_iter()
        .map(|path| WatchRoot::new(path, WatchScope::PORTABLE)),
    );
    roots.retain(|root| root.path.is_dir());
    normalize_roots(roots)
}

fn watched_portable_paths(
    resolution: &crate::catalog::volumes::FolderResolution,
    removable: impl Fn(char) -> bool,
) -> Vec<PathBuf> {
    resolution
        .folders
        .iter()
        .filter(|folder| {
            !resolution.tracked.iter().any(|tracked| {
                scan_settings::folder_key(&tracked.folder)
                    == scan_settings::folder_key(&folder.configured)
                    && tracked.mounted_at.is_none()
            }) && crate::catalog::volumes::folder_letter(&folder.path)
                .is_none_or(|letter| folder.volume.is_some() && !removable(letter))
        })
        .map(|folder| PathBuf::from(&folder.path))
        .collect()
}

fn normalize_roots(mut roots: Vec<WatchRoot>) -> Vec<WatchRoot> {
    roots.sort_by_cached_key(|root| scan_settings::folder_key(&root.path.to_string_lossy()));
    let mut normalized: Vec<WatchRoot> = Vec::new();
    for root in roots {
        if let Some(previous) = normalized.last_mut().filter(|previous| {
            scan_settings::folder_key(&previous.path.to_string_lossy())
                == scan_settings::folder_key(&root.path.to_string_lossy())
        }) {
            previous.scope = previous.scope.union(root.scope);
        } else {
            normalized.push(root);
        }
    }
    normalized
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::sync::WatchScope;

    #[test]
    fn identical_roots_union_their_scopes() {
        let roots = normalize_roots(vec![
            WatchRoot::new(PathBuf::from(r"C:\Menu"), WatchScope::START_MENU),
            WatchRoot::new(PathBuf::from(r"c:\menu"), WatchScope::PORTABLE),
        ]);

        assert_eq!(roots.len(), 1);
        assert_eq!(
            roots[0].scope,
            WatchScope::START_MENU.union(WatchScope::PORTABLE)
        );
    }

    #[test]
    fn watcher_skips_removable_and_foreign_paths_after_remap() {
        use crate::catalog::volumes::{FolderResolution, ResolvedFolder, TrackedVolume};
        let resolution = FolderResolution {
            folders: vec![
                ResolvedFolder {
                    configured: r"F:\Tools".into(),
                    path: r"G:\Tools".into(),
                    volume: Some("12345678".into()),
                },
                ResolvedFolder {
                    configured: r"F:\Other".into(),
                    path: r"F:\Other".into(),
                    volume: Some("87654321".into()),
                },
                ResolvedFolder {
                    configured: r"C:\Tools".into(),
                    path: r"C:\Tools".into(),
                    volume: Some("11223344".into()),
                },
            ],
            tracked: vec![TrackedVolume {
                folder: r"F:\Other".into(),
                serial: "12345678".into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: None,
            }],
        };
        assert_eq!(
            watched_portable_paths(&resolution, |letter| letter == 'G'),
            vec![PathBuf::from(r"C:\Tools")]
        );
    }
}
