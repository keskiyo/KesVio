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
}
