use crate::catalog::cache::{CatalogCache, LearnedAppMetadata};
use crate::catalog::AppInfo;
use std::collections::{BTreeMap, HashMap};

pub(super) fn carry_hydrated_metadata(
    apps: &[AppInfo],
    previous: &CatalogCache,
) -> BTreeMap<String, LearnedAppMetadata> {
    let known = previous
        .apps
        .iter()
        .map(|app| (app.id.as_str(), app))
        .collect::<HashMap<_, _>>();
    apps.iter()
        .filter_map(|app| {
            let earlier = known.get(app.id.as_str())?;
            let learned = previous.learned_metadata.get(&app.id);
            LearnedAppMetadata::carry(app, earlier, learned)
                .map(|metadata| (app.id.clone(), metadata))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;

    fn hydrated(id: &str, path: &str) -> AppInfo {
        let mut app = cached_app("Tool", path);
        app.id = id.into();
        app.description = Some("A tool".into());
        app.version = Some("2.0".into());
        app.publisher = Some("Vendor".into());
        app.product_name = Some("Tool".into());
        app.original_filename = Some("tool.exe".into());
        app.install_location = Some(r"C:\Tools".into());
        app
    }

    fn carry_for_tool(app: AppInfo, previous: &CatalogCache) -> CatalogCache {
        let apps = vec![app];
        CatalogCache {
            learned_metadata: carry_hydrated_metadata(&apps, previous),
            apps,
            ..CatalogCache::default()
        }
    }

    #[test]
    fn a_rescanned_record_keeps_what_hydration_learned() {
        let mut fresh = cached_app("Tool", r"C:\Tools\tool.exe");
        fresh.id = "tool".into();
        let previous = CatalogCache {
            apps: vec![hydrated("tool", r"C:\Tools\tool.exe")],
            ..CatalogCache::default()
        };
        let mut first_scan = carry_for_tool(fresh.clone(), &previous);
        assert_eq!(first_scan.apps[0].version, None);
        let mut second_scan = carry_for_tool(fresh, &first_scan);
        assert_eq!(second_scan.learned_metadata, first_scan.learned_metadata);
        first_scan.apply_learned_metadata();
        second_scan.apply_learned_metadata();
        assert_eq!(first_scan.apps, second_scan.apps);
        let fresh = &second_scan.apps[0];

        assert_eq!(fresh.description.as_deref(), Some("A tool"));
        assert_eq!(fresh.version.as_deref(), Some("2.0"));
        assert_eq!(fresh.publisher.as_deref(), Some("Vendor"));
        assert_eq!(fresh.product_name.as_deref(), Some("Tool"));
        assert_eq!(fresh.original_filename.as_deref(), Some("tool.exe"));
        assert_eq!(fresh.install_location.as_deref(), Some(r"C:\Tools"));
    }

    #[test]
    fn a_value_the_source_reported_is_never_replaced_by_the_learned_one() {
        let mut fresh = cached_app("Tool", r"C:\Tools\tool.exe");
        fresh.id = "tool".into();
        fresh.version = Some("3.0".into());
        let previous = CatalogCache {
            apps: vec![hydrated("tool", r"C:\Tools\tool.exe")],
            ..CatalogCache::default()
        };
        let mut observed = carry_for_tool(fresh, &previous);
        observed.apply_learned_metadata();
        let fresh = &observed.apps[0];

        assert_eq!(fresh.version.as_deref(), Some("3.0"));
        assert_eq!(fresh.publisher.as_deref(), Some("Vendor"));
    }

    #[test]
    fn a_new_moved_or_retargeted_record_starts_without_learned_metadata() {
        let mut moved = cached_app("Tool", r"D:\Tools\tool.exe");
        moved.id = "tool".into();
        let mut unknown = cached_app("Other", r"C:\Other\other.exe");
        unknown.id = "other".into();
        let previous = CatalogCache {
            apps: vec![hydrated("tool", r"C:\Tools\tool.exe")],
            ..CatalogCache::default()
        };
        let mut retargeted = cached_app("Tool", r"C:\Tools\tool.exe");
        retargeted.id = "tool".into();
        retargeted.resolved_path = Some(r"C:\Tools\other.exe".into());

        assert!(carry_hydrated_metadata(&[moved, unknown, retargeted], &previous).is_empty());
    }

    #[test]
    fn new_volume_at_same_path_does_not_inherit_metadata() {
        let mut old = hydrated("tool", r"F:\Tools\tool.exe");
        old.volume_id = Some("12345678".into());
        let mut fresh = cached_app("Tool", r"F:\Tools\tool.exe");
        fresh.id = "tool".into();
        fresh.volume_id = Some("87654321".into());
        let previous = CatalogCache {
            apps: vec![old],
            ..CatalogCache::default()
        };
        assert!(carry_hydrated_metadata(&[fresh], &previous).is_empty());
    }
    #[test]
    fn regression_replaced_executable_does_not_reuse_old_learned_version() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("Editor.exe");
        std::fs::write(&file, b"old").unwrap();
        let path = file.to_string_lossy();
        let mut fresh = cached_app("Tool", &path);
        fresh.id = "tool".into();
        let learned = LearnedAppMetadata::from_patch(
            &fresh,
            crate::catalog::hydration::AppHydrationPatch {
                version: Some("2.0".into()),
                description: Some("Old editor".into()),
                ..Default::default()
            },
            crate::catalog::hydration::verified_target_fingerprint(&fresh),
        )
        .unwrap();
        let persisted = CatalogCache {
            apps: vec![fresh.clone()],
            learned_metadata: [("tool".into(), learned)].into_iter().collect(),
            ..Default::default()
        };
        assert!(persisted.learned_metadata.contains_key("tool"));
        std::fs::write(&file, b"new longer executable").unwrap();
        let mut next = carry_for_tool(fresh, &persisted);
        next.apply_learned_metadata();
        assert!(next.apps[0].version.is_none());
        assert!(next.apps[0].description.is_none());
    }
    #[test]
    fn verified_metadata_survives_same_file_restart_and_offline_without_overwriting_source() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("Editor.exe");
        std::fs::write(&file, b"old").unwrap();
        let mut app = cached_app("Tool", &file.to_string_lossy());
        app.id = "tool".into();
        let fingerprint = crate::catalog::hydration::verified_target_fingerprint(&app)
            .expect("fixture fingerprint");
        let learned = LearnedAppMetadata::from_patch(
            &app,
            crate::catalog::hydration::AppHydrationPatch {
                version: Some("2.0".into()),
                description: Some("Old editor".into()),
                ..Default::default()
            },
            Some(fingerprint),
        )
        .unwrap();
        let persisted = CatalogCache {
            apps: vec![app.clone()],
            learned_metadata: [("tool".into(), learned)].into_iter().collect(),
            ..Default::default()
        };
        crate::catalog::cache::write_document(directory.path(), &persisted).unwrap();
        let restarted = crate::catalog::cache::read_hydration_document(directory.path()).unwrap();
        let mut same = carry_for_tool(app.clone(), &restarted);
        same.apply_learned_metadata();
        assert_eq!(same.apps[0].version.as_deref(), Some("2.0"));
        let mut newer = app.clone();
        newer.version = Some("3.0".into());
        let mut same_source = carry_for_tool(newer, &restarted);
        same_source.apply_learned_metadata();
        assert_eq!(same_source.apps[0].version.as_deref(), Some("3.0"));
        std::fs::write(&file, b"replacement").unwrap();
        let mut stale = restarted.clone();
        stale.apply_learned_metadata();
        assert!(stale.apps[0].version.is_none());
        app.target_availability = Some("target.unverifiable.unmounted_volume".into());
        let mut offline = carry_for_tool(app, &restarted);
        offline.apply_learned_metadata();
        assert_eq!(offline.apps[0].version.as_deref(), Some("2.0"));
        assert_eq!(offline.learned_metadata, restarted.learned_metadata);
    }

    #[test]
    fn legacy_unwitnessed_metadata_only_survives_unverifiable_file() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("Editor.exe");
        let mut app = cached_app("Tool", &file.to_string_lossy());
        app.id = "tool".into();
        let old_json = serde_json::json!({
            "target": app.path,
            "version": "2.0"
        });
        let legacy: LearnedAppMetadata = serde_json::from_value(old_json).unwrap();
        let previous = CatalogCache {
            apps: vec![app.clone()],
            learned_metadata: [("tool".into(), legacy)].into_iter().collect(),
            ..Default::default()
        };
        let mut unresolved = carry_for_tool(app.clone(), &previous);
        unresolved.apply_learned_metadata();
        assert_eq!(unresolved.apps[0].version.as_deref(), Some("2.0"));
        std::fs::write(file, b"known new file").unwrap();
        let mut resolved = carry_for_tool(app, &previous);
        resolved.apply_learned_metadata();
        assert!(resolved.apps[0].version.is_none());
    }
}
