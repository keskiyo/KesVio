use super::*;

#[test]
fn learned_metadata_survives_restart_without_replacing_catalog_identity() {
    use crate::app_state::cached_app;

    let dir = tempfile::tempdir().unwrap();
    let app = cached_app("Editor", r"C:\Tools\Editor\Editor.exe");
    let apps = catalog::sanitize(vec![app]);
    let before = apps[0].clone();
    let mut document = CatalogCache {
        generation: 1,
        apps,
        ..CatalogCache::default()
    };

    apply_hydration_patches_to_document(
        &mut document,
        vec![catalog::hydration::AppHydrationPatch {
            id: before.id.clone(),
            generation: 1,
            publisher: Some("Example Vendor".into()),
            product_name: Some("Example Editor".into()),
            install_location: Some(r"C:\Tools\Editor".into()),
            ..Default::default()
        }],
    );
    cache::write_document(dir.path(), &document).unwrap();
    let persisted = cache::read_document(dir.path()).unwrap();
    assert_eq!(persisted.apps[0].publisher, before.publisher);
    assert!(persisted.learned_metadata.contains_key(&before.id));
    let observed = crate::catalog::sync::load_observed_document(dir.path()).unwrap();
    let after = &observed.apps[0];

    assert_eq!(after.id, before.id);
    assert_eq!(after.preference_identity, before.preference_identity);
    assert_eq!(after.category, before.category);
    assert_eq!(after.publisher.as_deref(), Some("Example Vendor"));
}

#[test]
fn hydration_patches_persist_metadata_without_embedding_icons() {
    use crate::app_state::cached_app;

    let mut first = cached_app("Code", r"C:\Code.exe");
    first.id = "code".into();
    let mut second = cached_app("Claude", r"C:\Claude.exe");
    second.id = "claude".into();
    second.icon_base64 = Some("data:image/png;base64,old".into());
    let mut document = CatalogCache {
        apps: vec![first, second],
        ..CatalogCache::default()
    };

    apply_hydration_patches_to_document(
        &mut document,
        vec![
            catalog::hydration::AppHydrationPatch {
                id: "code".into(),
                generation: 1,
                platform_kind: None,
                icon_base64: Some("data:image/png;base64,new".into()),
                description: None,
                version: None,
                publisher: None,
                product_name: None,
                original_filename: None,
                install_location: None,
                can_uninstall: None,
            },
            catalog::hydration::AppHydrationPatch {
                id: "claude".into(),
                generation: 1,
                platform_kind: None,
                icon_base64: None,
                description: None,
                version: None,
                publisher: None,
                product_name: None,
                original_filename: None,
                install_location: None,
                can_uninstall: None,
            },
        ],
    );

    assert_eq!(document.apps[0].icon_base64, None);
    assert_eq!(document.apps[1].icon_base64, None);
    assert!(!apply_hydration_patches_to_document(
        &mut document,
        vec![catalog::hydration::AppHydrationPatch {
            id: "code".into(),
            generation: 1,
            icon_base64: Some("data:image/png;base64,another".into()),
            ..Default::default()
        }],
    ));
}
