use crate::catalog::volumes::TrackedVolume;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use std::{fs, io};

const SETTINGS_FILE: &str = "scan-settings.json";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ScanSettings {
    pub auto_scan_fixed_drives: bool,
    #[serde(default)]
    pub included_paths: Vec<String>,
    #[serde(default)]
    pub excluded_paths: Vec<String>,
    #[serde(default = "enabled")]
    pub catalog_target_availability_v1: bool,
    #[serde(default = "enabled")]
    pub catalog_portable_fingerprint_v1: bool,
}

fn enabled() -> bool {
    true
}

impl Default for ScanSettings {
    fn default() -> Self {
        Self {
            auto_scan_fixed_drives: true,
            included_paths: Vec::new(),
            excluded_paths: Vec::new(),
            catalog_target_availability_v1: true,
            catalog_portable_fingerprint_v1: true,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StoredScanSettings {
    #[serde(flatten)]
    pub(crate) settings: ScanSettings,
    #[serde(default)]
    pub(crate) volume_bindings: BTreeMap<String, Option<String>>,
    #[serde(flatten)]
    extra: BTreeMap<String, serde_json::Value>,
}

pub(crate) fn read_stored(app_data_dir: &Path) -> io::Result<StoredScanSettings> {
    let bytes = match fs::read(app_data_dir.join(SETTINGS_FILE)) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            let prior = crate::catalog::cache::read_hydration_document(app_data_dir);
            if prior.is_none()
                && (app_data_dir.join("apps-cache.json").try_exists()?
                    || app_data_dir.join("apps-cache.json.bak").try_exists()?)
            {
                return Err(io::Error::other(
                    "Scan settings and catalog history could not be verified",
                ));
            }
            if prior.is_some_and(|document| {
                !document.volumes.is_empty()
                    || document
                        .apps
                        .iter()
                        .chain(document.sources.iter().flat_map(|source| &source.apps))
                        .any(|app| app.scan_folder.is_some() || app.volume_id.is_some())
            }) {
                return Err(io::Error::other(
                    "Scan settings are missing but the catalog has explicit volume history",
                ));
            }
            return Ok(StoredScanSettings::default());
        }
        Err(error) => return Err(error),
    };
    normalize_bindings(serde_json::from_slice(&bytes).map_err(io::Error::other)?)
}

pub(crate) fn read(app_data_dir: &Path) -> io::Result<ScanSettings> {
    Ok(read_stored(app_data_dir)?.settings)
}
pub(crate) fn folder_key(path: &str) -> String {
    path.trim()
        .trim_end_matches(['\\', '/'])
        .replace('/', "\\")
        .to_lowercase()
}

fn normalize_bindings(mut stored: StoredScanSettings) -> io::Result<StoredScanSettings> {
    for (key, serial) in std::mem::take(&mut stored.volume_bindings) {
        let key = folder_key(&key);
        let serial = serial.map(|serial| serial.to_ascii_lowercase());
        if stored
            .volume_bindings
            .get(&key)
            .is_some_and(|existing| existing != &serial)
        {
            return Err(io::Error::other("Conflicting scan folder volume bindings"));
        }
        stored.volume_bindings.insert(key, serial);
    }
    Ok(stored)
}

pub(crate) fn write(
    app_data_dir: &Path,
    settings: &ScanSettings,
    serial_of: impl Fn(&str) -> Option<String>,
) -> io::Result<()> {
    let mut stored = read_stored(app_data_dir)?;
    let known = stored
        .settings
        .included_paths
        .iter()
        .map(|path| folder_key(path))
        .collect::<std::collections::HashSet<_>>();
    stored.volume_bindings.retain(|key, _| {
        settings
            .included_paths
            .iter()
            .any(|path| folder_key(path) == *key)
    });
    for path in &settings.included_paths {
        let key = folder_key(path);
        if !known.contains(&key) && crate::catalog::volumes::folder_letter(path).is_some() {
            stored.volume_bindings.insert(key, serial_of(path));
        }
    }
    stored.settings = settings.clone();
    write_stored(app_data_dir, &stored)
}

pub(crate) fn preserve_legacy_bindings_before_reset(
    app_data_dir: &Path,
    published: Option<(u64, &[TrackedVolume])>,
) -> io::Result<()> {
    let mut stored = read_stored(app_data_dir)?;
    let missing: std::collections::HashSet<_> = stored
        .settings
        .included_paths
        .iter()
        .filter(|path| crate::catalog::volumes::folder_letter(path).is_some())
        .map(|path| folder_key(path))
        .filter(|key| !stored.volume_bindings.contains_key(key))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }
    let document = crate::catalog::cache::read_hydration_document(app_data_dir);
    let trusted_generation = document
        .as_ref()
        .map_or(0, |document| document.generation)
        .max(published.map_or(0, |(generation, _)| generation));
    if crate::catalog::cache::newest_stored_generation(app_data_dir)
        .is_some_and(|generation| generation > trusted_generation)
    {
        return Err(io::Error::other(
            "Legacy volume history is older than the stored generation",
        ));
    }
    let prior = match (document.as_ref(), published) {
        (Some(document), Some((generation, tracked))) if generation > document.generation => {
            tracked
        }
        (Some(document), _) => document.volumes.as_slice(),
        (None, Some((generation, tracked))) if generation > 0 => tracked,
        (None, _) => {
            if app_data_dir.join("apps-cache.json").try_exists()?
                || app_data_dir.join("apps-cache.json.bak").try_exists()?
            {
                return Err(io::Error::other(
                    "Legacy volume history could not be verified",
                ));
            }
            return Ok(());
        }
    };
    for volume in prior {
        let key = folder_key(&volume.folder);
        if !missing.contains(&key) {
            continue;
        }
        if volume.serial.len() != 8 || !volume.serial.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return Err(io::Error::other("Invalid legacy volume binding"));
        }
        let serial = Some(volume.serial.to_ascii_lowercase());
        if stored
            .volume_bindings
            .get(&key)
            .is_some_and(|existing| existing != &serial)
        {
            return Err(io::Error::other("Conflicting legacy volume bindings"));
        }
        stored.volume_bindings.insert(key, serial);
    }
    if let Some(document) = &document {
        let authoritative =
            published.is_none_or(|(generation, _)| generation <= document.generation);
        for app in document
            .apps
            .iter()
            .chain(document.sources.iter().flat_map(|source| &source.apps))
        {
            let (Some(folder), Some(serial)) =
                (app.scan_folder.as_deref(), app.volume_id.as_deref())
            else {
                continue;
            };
            let key = folder_key(folder);
            if !missing.contains(&key) {
                continue;
            }
            let binding = stored.volume_bindings.get(&key).and_then(Option::as_deref);
            if binding.is_none()
                || (authoritative
                    && !binding.is_some_and(|known| known.eq_ignore_ascii_case(serial)))
            {
                return Err(io::Error::other(
                    "Legacy catalog record has no matching trusted volume binding",
                ));
            }
        }
    }
    if missing
        .iter()
        .any(|key| stored.volume_bindings.contains_key(key))
    {
        write_stored(app_data_dir, &stored)?;
    }
    Ok(())
}
pub(crate) fn learn_bindings(
    app_data_dir: &Path,
    expected: &StoredScanSettings,
    tracked: &[TrackedVolume],
) -> io::Result<()> {
    let mut stored = read_stored(app_data_dir)?;
    if &stored != expected {
        return Err(io::Error::other(
            "Scan settings changed during the catalog scan",
        ));
    }
    if tracked.is_empty() {
        return Ok(());
    }
    for volume in tracked {
        let key = folder_key(&volume.folder);
        if !stored
            .settings
            .included_paths
            .iter()
            .any(|path| folder_key(path) == key)
        {
            continue;
        }
        let binding = stored.volume_bindings.entry(key).or_default();
        if binding.is_none() {
            *binding = Some(volume.serial.clone());
        }
    }
    write_stored(app_data_dir, &stored)
}

fn write_stored(app_data_dir: &Path, settings: &StoredScanSettings) -> io::Result<()> {
    if fs::read(app_data_dir.join(SETTINGS_FILE))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<StoredScanSettings>(&bytes).ok())
        .is_some_and(|stored| &stored == settings)
    {
        return Ok(());
    }
    fs::create_dir_all(app_data_dir)?;
    let bytes = serde_json::to_vec_pretty(settings).map_err(io::Error::other)?;
    let temporary = app_data_dir.join("scan-settings.json.tmp");
    {
        use std::io::Write;
        let mut file = fs::File::create(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
    }
    fs::rename(temporary, app_data_dir.join(SETTINGS_FILE))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_scan_settings() {
        let dir = tempfile::tempdir().unwrap();
        let settings = ScanSettings {
            auto_scan_fixed_drives: true,
            included_paths: vec![r"E:\Portable".into()],
            excluded_paths: vec![r"D:\Archives".into()],
            catalog_target_availability_v1: true,
            catalog_portable_fingerprint_v1: true,
        };

        write(dir.path(), &settings, |_| None).unwrap();

        assert_eq!(read(dir.path()).unwrap(), settings);
    }

    #[test]
    fn writing_the_stored_value_again_leaves_the_file_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let settings = ScanSettings::default();
        write(dir.path(), &settings, |_| None).unwrap();
        let path = dir.path().join(SETTINGS_FILE);
        let written_at = std::fs::metadata(&path).unwrap().modified().unwrap();

        write(dir.path(), &settings, |_| None).unwrap();

        assert_eq!(
            std::fs::metadata(&path).unwrap().modified().unwrap(),
            written_at
        );
        assert_eq!(read(dir.path()).unwrap(), settings);
    }

    #[test]
    fn a_changed_value_still_replaces_the_stored_one() {
        let dir = tempfile::tempdir().unwrap();
        write(dir.path(), &ScanSettings::default(), |_| None).unwrap();
        let changed = ScanSettings {
            auto_scan_fixed_drives: false,
            ..ScanSettings::default()
        };

        write(dir.path(), &changed, |_| None).unwrap();

        assert_eq!(read(dir.path()).unwrap(), changed);
    }

    #[test]
    fn malformed_settings_are_not_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(SETTINGS_FILE), "not json").unwrap();

        assert!(write(dir.path(), &ScanSettings::default(), |_| None).is_err());
        assert_eq!(
            std::fs::read(dir.path().join(SETTINGS_FILE)).unwrap(),
            b"not json"
        );
    }

    #[test]
    fn missing_settings_with_prior_explicit_folder_cannot_be_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let mut app = crate::app_state::cached_app("Editor", r"F:\Editor.exe");
        app.scan_folder = Some(r"F:\".into());
        crate::catalog::cache::write_document(
            dir.path(),
            &crate::catalog::cache::CatalogCache {
                apps: vec![app],
                ..Default::default()
            },
        )
        .unwrap();
        assert!(write(dir.path(), &ScanSettings::default(), |_| None).is_err());
        assert!(!dir.path().join(SETTINGS_FILE).exists());
    }
    #[test]
    fn missing_initial_settings_use_defaults_but_invalid_settings_fail() {
        let dir = tempfile::tempdir().unwrap();
        assert!(ScanSettings::default().auto_scan_fixed_drives);
        assert_eq!(read(dir.path()).unwrap(), ScanSettings::default());
        std::fs::write(dir.path().join(SETTINGS_FILE), "not json").unwrap();
        assert!(read(dir.path()).is_err());
    }

    #[test]
    fn writing_known_settings_preserves_unknown_fields() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(SETTINGS_FILE);
        fs::write(
            &path,
            r#"{"autoScanFixedDrives":true,"futureField":{"enabled":true}}"#,
        )
        .unwrap();
        write(
            dir.path(),
            &ScanSettings {
                auto_scan_fixed_drives: false,
                ..ScanSettings::default()
            },
            |_| None,
        )
        .unwrap();
        let value: serde_json::Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
        assert_eq!(value["futureField"]["enabled"], true);
    }

    #[test]
    fn remove_and_readd_records_unlearned_binding_even_without_intervening_scan() {
        let dir = tempfile::tempdir().unwrap();
        let settings = ScanSettings {
            included_paths: vec![r"F:\Tools".into(), r"G:\Other".into()],
            ..ScanSettings::default()
        };
        write(dir.path(), &settings, |_| None).unwrap();
        let tracked = [
            TrackedVolume {
                folder: r"F:\Tools".into(),
                serial: "12345678".into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: Some(r"F:\Tools".into()),
            },
            TrackedVolume {
                folder: r"G:\Other".into(),
                serial: "87654321".into(),
                label: String::new(),
                filesystem: String::new(),
                mounted_at: Some(r"G:\Other".into()),
            },
        ];
        let expected = read_stored(dir.path()).unwrap();
        learn_bindings(dir.path(), &expected, &tracked).unwrap();
        write(
            dir.path(),
            &ScanSettings {
                included_paths: vec![r"G:\Other".into()],
                ..settings.clone()
            },
            |_| None,
        )
        .unwrap();
        write(dir.path(), &settings, |_| None).unwrap();
        let read = read_stored(dir.path()).unwrap();
        assert_eq!(read.volume_bindings.get(r"f:\tools"), Some(&None));
        assert_eq!(
            read.volume_bindings.get(r"g:\other"),
            Some(&Some("87654321".into()))
        );
    }

    #[test]
    fn valid_but_unsupported_settings_shape_is_not_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(SETTINGS_FILE);
        let invalid = br#"{"autoScanFixedDrives":true,"includedPaths":{"future":true}}"#;
        fs::write(&path, invalid).unwrap();
        assert!(write(dir.path(), &ScanSettings::default(), |_| None).is_err());
        assert_eq!(fs::read(path).unwrap(), invalid);
    }

    #[test]
    fn changing_legacy_slash_spelling_does_not_rebind_a_volume() {
        let dir = tempfile::tempdir().unwrap();
        let old = ScanSettings {
            included_paths: vec![r"F:/Tools".into()],
            ..Default::default()
        };
        write(dir.path(), &old, |_| Some("12345678".into())).unwrap();
        let updated = ScanSettings {
            included_paths: vec![r"F:\Tools\".into()],
            ..old
        };
        write(dir.path(), &updated, |_| {
            panic!("same folder spelling must not rebind")
        })
        .unwrap();
        let stored = read_stored(dir.path()).unwrap();
        assert_eq!(
            stored.volume_bindings.get(&folder_key(r"F:\Tools")),
            Some(&Some("12345678".into()))
        );
        assert_eq!(folder_key(r"F:/Tools"), folder_key(r"f:\Tools\"));
        assert_ne!(folder_key(r"F:/Tools"), folder_key(r"F:\Tools2"));
        assert_ne!(folder_key(r"F:/Tools"), folder_key(r"G:\Tools"));
    }

    #[test]
    fn stored_legacy_forward_slash_binding_survives_normalization() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(SETTINGS_FILE), br#"{"autoScanFixedDrives":true,"includedPaths":["F:/Tools"],"volumeBindings":{"f:/tools":"12345678"}}"#).unwrap();
        let stored = read_stored(dir.path()).unwrap();
        assert_eq!(
            stored.volume_bindings.get(&folder_key(r"F:\Tools")),
            Some(&Some("12345678".into()))
        );
        let changed = ScanSettings {
            included_paths: vec![r"F:\Tools".into()],
            ..stored.settings
        };
        write(dir.path(), &changed, |_| {
            panic!("legacy binding cannot select a new serial")
        })
        .unwrap();
        assert_eq!(
            read_stored(dir.path())
                .unwrap()
                .volume_bindings
                .get(&folder_key(r"F:\Tools")),
            Some(&Some("12345678".into()))
        );
    }

    #[test]
    fn even_an_empty_binding_update_rechecks_the_settings_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        write(dir.path(), &ScanSettings::default(), |_| None).unwrap();
        let original = read_stored(dir.path()).unwrap();
        let path = dir.path().join(SETTINGS_FILE);
        fs::write(&path, "corrupt").unwrap();
        assert!(learn_bindings(dir.path(), &original, &[]).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"corrupt");
        fs::write(&path, br#"{"autoScanFixedDrives":false}"#).unwrap();
        assert!(learn_bindings(dir.path(), &original, &[]).is_err());
    }
}
