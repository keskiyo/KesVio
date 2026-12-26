use crate::catalog::{cache::LegacyPreferenceMigration, dedup, AppInfo};
use std::collections::{BTreeMap, BTreeSet};

pub(super) fn attach(
    previous: &[AppInfo],
    current: &mut [AppInfo],
    migrations: &mut Vec<LegacyPreferenceMigration>,
) {
    let mut counts = BTreeMap::<&str, usize>::new();
    let mut by_id = BTreeMap::<(&str, &str), Vec<&AppInfo>>::new();
    for app in previous {
        let keys: BTreeSet<_> = app
            .canonical_identity
            .iter()
            .chain(&app.preference_identity)
            .map(String::as_str)
            .collect();
        for key in keys {
            *counts.entry(key).or_default() += 1;
        }
        if let Some(volume) = app.volume_id.as_deref() {
            by_id
                .entry((volume, app.id.as_str()))
                .or_default()
                .push(app);
        }
    }

    let mut known = BTreeMap::<(String, String), Vec<String>>::new();
    let mut claims = BTreeMap::<String, usize>::new();
    for migration in migrations.iter() {
        let key = (migration.volume.clone(), migration.identity.clone());
        known
            .entry(key)
            .or_default()
            .extend(migration.aliases.clone());
        for alias in &migration.aliases {
            *claims.entry(alias.clone()).or_default() += 1;
        }
    }
    let mut proposed = BTreeMap::<String, usize>::new();
    for app in current.iter_mut() {
        app.legacy_preference_identities.clear();
        let (Some(volume), Some(identity)) =
            (app.volume_id.as_deref(), app.preference_identity.as_deref())
        else {
            continue;
        };
        let key = (volume.to_owned(), identity.to_owned());
        let aliases = if let Some(known_aliases) = known.get(&key) {
            known_aliases
                .iter()
                .filter(|alias| claims.get(*alias) == Some(&1))
                .cloned()
                .collect()
        } else {
            let Some([old]) = by_id.get(&(volume, app.id.as_str())).map(Vec::as_slice) else {
                continue;
            };
            if old.path != app.path
                || old.launch_kind != app.launch_kind
                || old.source_kind != app.source_kind
            {
                continue;
            }
            let Some((canonical, preference)) = dedup::legacy_volume_card_identities(old, identity)
            else {
                continue;
            };
            vec![canonical, preference]
                .into_iter()
                .filter(|alias| {
                    counts.get(alias.as_str()) == Some(&1) && !claims.contains_key(alias)
                })
                .collect()
        };
        app.legacy_preference_identities = aliases;
        for alias in &app.legacy_preference_identities {
            *proposed.entry(alias.clone()).or_default() += 1;
        }
    }
    for app in current {
        app.legacy_preference_identities
            .retain(|key| proposed.get(key) == Some(&1));
        if app.legacy_preference_identities.is_empty() {
            continue;
        }
        if let (Some(volume), Some(identity)) = (&app.volume_id, &app.preference_identity) {
            let key = (volume.clone(), identity.clone());
            if let std::collections::btree_map::Entry::Vacant(entry) = known.entry(key) {
                migrations.push(LegacyPreferenceMigration {
                    volume: volume.clone(),
                    identity: identity.clone(),
                    aliases: app.legacy_preference_identities.clone(),
                });
                entry.insert(app.legacy_preference_identities.clone());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::app_state::cached_app;
    use crate::catalog::{self, SourceKind};

    fn legacy() -> AppInfo {
        let mut app = cached_app("Editor", r"H:\Apps\Editor.exe");
        app.id = r"target:h:\apps\editor.exe".into();
        app.source_kind = SourceKind::Portable;
        app.resolved_path = Some(app.path.clone());
        app.scan_folder = Some(r"F:\Apps".into());
        app.volume_id = Some("a1b2c3d4".into());
        app.canonical_identity = Some(
            "identity:a2869c01c4716dab2ae71a264cd1ed505e9e0f5179f4c864f2480eac5c3f8e8f".into(),
        );
        app.preference_identity = Some(
            "preference:4b7a7293039f11d3b2bef7e80ebd97f28988d712808ad399bf571adb6c5baf4d".into(),
        );
        app
    }

    #[test]
    fn aliases_follow_stable_volume_identity_on_remap_only() {
        let mut migrations = Vec::new();
        let old = legacy();
        let mut migrated = catalog::sanitize(vec![old.clone()]);
        attach(std::slice::from_ref(&old), &mut migrated, &mut migrations);
        assert_eq!(migrated[0].legacy_preference_identities.len(), 2);

        let mut remapped = old.clone();
        remapped.path = r"Z:\Apps\Editor.exe".into();
        remapped.resolved_path = Some(remapped.path.clone());
        let mut current = catalog::sanitize(vec![remapped.clone()]);
        attach(&migrated, &mut current, &mut migrations);
        assert_eq!(
            current[0].legacy_preference_identities,
            migrated[0].legacy_preference_identities
        );

        remapped.volume_id = Some("b2c3d4e5".into());
        let mut foreign = catalog::sanitize(vec![remapped]);
        attach(&migrated, &mut foreign, &mut migrations);
        assert!(foreign[0].legacy_preference_identities.is_empty());
    }

    #[test]
    fn duplicated_legacy_identity_never_attaches_to_either_volume() {
        let mut migrations = Vec::new();
        let old = legacy();
        let mut other = old.clone();
        other.volume_id = Some("b2c3d4e5".into());
        let mut current = catalog::sanitize(vec![old.clone()]);
        attach(&[old, other], &mut current, &mut migrations);
        assert!(current[0].legacy_preference_identities.is_empty());
    }

    #[test]
    fn duplicate_destination_never_receives_aliases() {
        let mut migrations = Vec::new();
        let old = legacy();
        let mut migrated = catalog::sanitize(vec![old.clone()]);
        attach(&[old], &mut migrated, &mut migrations);
        let mut twin = migrated[0].clone();
        twin.id = "different-id".into();
        let mut current = vec![migrated[0].clone(), twin];
        attach(&migrated, &mut current, &mut migrations);
        assert!(current
            .iter()
            .all(|app| app.legacy_preference_identities.is_empty()));
    }

    #[test]
    fn backup_recovery_migrates_without_overwriting_old_or_future_backup() {
        use crate::catalog::cache::{self, CatalogCache, CACHE_SCHEMA_VERSION};
        let dir = tempfile::tempdir().unwrap();
        let primary = dir.path().join("apps-cache.json");
        let backup = dir.path().join("apps-cache.json.bak");
        let old_bytes = serde_json::to_vec(&CatalogCache {
            schema_version: 12,
            apps: vec![legacy()],
            ..CatalogCache::default()
        })
        .unwrap();
        std::fs::write(&primary, &old_bytes).unwrap();
        let migrated = super::super::document::load_sanitized_document(dir.path()).unwrap();
        assert_eq!(migrated.apps[0].legacy_preference_identities.len(), 2);
        assert_eq!(
            cache::read_document(dir.path()).unwrap().schema_version,
            CACHE_SCHEMA_VERSION
        );
        assert_eq!(std::fs::read(&backup).unwrap(), old_bytes);

        std::fs::write(&primary, b"broken").unwrap();
        let recovered = super::super::document::load_sanitized_document(dir.path()).unwrap();
        assert_eq!(recovered.apps, migrated.apps);
        assert_eq!(std::fs::read(&backup).unwrap(), old_bytes);

        let future = serde_json::to_vec(&serde_json::json!({
            "schemaVersion": CACHE_SCHEMA_VERSION + 1,
            "generation": 100,
            "apps": []
        }))
        .unwrap();
        std::fs::write(&primary, &old_bytes).unwrap();
        std::fs::write(&backup, &future).unwrap();
        let _ = super::super::document::load_sanitized_document(dir.path()).unwrap();
        assert_eq!(std::fs::read(&primary).unwrap(), old_bytes);
        assert_eq!(std::fs::read(&backup).unwrap(), future);
    }
    #[test]
    fn alias_survives_suppressed_publication_and_reappearance() {
        use crate::catalog::cache::{self, CatalogCache};
        let dir = tempfile::tempdir().unwrap();
        let old = legacy();
        cache::write_document(
            dir.path(),
            &CatalogCache {
                schema_version: 12,
                apps: vec![old.clone()],
                ..CatalogCache::default()
            },
        )
        .unwrap();
        let mut migrated = super::super::document::load_sanitized_document(dir.path()).unwrap();
        let wanted = migrated.apps[0].legacy_preference_identities.clone();
        let mut foreign = old.clone();
        foreign.volume_id = None;
        let mut suppressed = catalog::sanitize(vec![foreign]);
        attach(
            &migrated.apps,
            &mut suppressed,
            &mut migrated.legacy_preference_migrations,
        );
        migrated.apps = suppressed;
        cache::write_document(dir.path(), &migrated).unwrap();
        let mut reopened = super::super::document::load_sanitized_document(dir.path()).unwrap();
        let mut restored = old;
        restored.path = r"Z:\Apps\Editor.exe".into();
        restored.resolved_path = Some(restored.path.clone());
        let mut current = catalog::sanitize(vec![restored]);
        attach(
            &reopened.apps,
            &mut current,
            &mut reopened.legacy_preference_migrations,
        );
        assert_eq!(current[0].legacy_preference_identities, wanted);
    }
    #[test]
    fn arbitrary_old_hash_does_not_authorize_migration() {
        let mut migrations = Vec::new();
        let mut old = legacy();
        old.preference_identity = Some("preference:not-the-v12-hash".into());
        let mut current = catalog::sanitize(vec![old.clone()]);
        attach(&[old], &mut current, &mut migrations);
        assert!(current[0].legacy_preference_identities.is_empty());
    }
}
