use super::{dedup, registry, AppInfo};

pub(super) fn attach_registry_metadata(
    apps: &mut [AppInfo],
    metadata: &[registry::RegistryMetadata],
) {
    for app in apps.iter_mut().filter(|app| {
        !(app.can_uninstall
            || app.volume_id.is_some()
                && app.target_availability.as_deref()
                    == Some("target.unverifiable.unmounted_volume"))
    }) {
        let matches = metadata
            .iter()
            .filter(|record| registry_metadata_matches(app, record))
            .collect::<Vec<_>>();
        let Some(first) = matches.first() else {
            continue;
        };
        if !matches
            .iter()
            .all(|record| record.uninstall_signature == first.uninstall_signature)
        {
            continue;
        }
        app.can_uninstall = true;
        if app.description.is_none() {
            app.description = first.description.clone();
        }
        if app.version.is_none() {
            app.version = first.version.clone();
        }
        if app.publisher.is_none() {
            app.publisher = first.publisher.clone();
        }
        if app.install_location.is_none() {
            app.install_location = first
                .install_location
                .clone()
                .filter(|location| dedup::location_holds_target(location, app));
        }
    }
}

fn registry_metadata_matches(app: &AppInfo, record: &registry::RegistryMetadata) -> bool {
    if dedup::normalized_product_family(&app.name) != dedup::normalized_product_family(&record.name)
    {
        return false;
    }
    let target = app.resolved_path.as_deref().unwrap_or(&app.path);
    if (app.launch_kind == super::LaunchKind::Shortcut && app.resolved_path.is_none())
        || !std::path::Path::new(target).is_absolute()
        || !record.install_location.as_deref().is_some_and(|location| {
            let normalized = dedup::normalize_path(location);
            let root = std::path::Path::new(&normalized);
            std::path::Path::new(location).is_absolute()
                && root.is_absolute()
                && root.parent().is_some()
                && dedup::location_holds_target(location, app)
        })
    {
        return false;
    }
    match (&app.publisher, &record.publisher) {
        (Some(app_publisher), Some(record_publisher)) => {
            app_publisher.eq_ignore_ascii_case(record_publisher)
        }
        _ => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::{AppCategory, ArtifactKind, LaunchKind, SourceKind};

    fn app(name: &str, path: &str) -> AppInfo {
        AppInfo {
            id: String::new(),
            name: name.to_string(),
            path: path.to_string(),
            icon_base64: None,
            artifact_kind: ArtifactKind::Application,
            category: AppCategory::Other,
            launch_kind: LaunchKind::Executable,
            source_kind: SourceKind::Registry,
            description: None,
            version: None,
            publisher: None,
            product_name: None,
            original_filename: None,
            install_location: None,
            can_uninstall: false,
            resolved_path: None,
            shortcut_icon_path: None,
            launch_arguments: None,
            canonical_identity: None,
            preference_identity: None,
            legacy_preference_identities: Vec::new(),
            visibility_class: Default::default(),
            visibility_score: 0,
            visibility_reasons: Vec::new(),
            target_availability: None,
            category_reasons: Vec::new(),
            close_risk: None,
            scan_folder: None,
            volume_id: None,
        }
    }

    fn registry_metadata(
        name: &str,
        publisher: Option<&str>,
        executable: &str,
    ) -> registry::RegistryMetadata {
        registry::RegistryMetadata {
            name: name.into(),
            description: None,
            version: None,
            publisher: publisher.map(String::from),
            install_location: std::path::Path::new(executable)
                .parent()
                .map(|path| path.to_string_lossy().into_owned()),
            uninstall_signature: format!("{executable}\u{1f}"),
        }
    }

    #[test]
    fn attaches_registered_uninstall_to_matching_shortcut() {
        let mut apps = vec![app("Steam", r"C:\Menu\Steam.lnk")];
        apps[0].launch_kind = LaunchKind::Shortcut;
        apps[0].resolved_path = Some(r"C:\Steam\Steam.exe".into());
        attach_registry_metadata(
            &mut apps,
            &[registry_metadata(
                "Steam",
                Some("Valve"),
                r"C:\Steam\uninstall.exe",
            )],
        );
        assert!(apps[0].can_uninstall);
        assert_eq!(apps[0].publisher.as_deref(), Some("Valve"));
    }

    #[test]
    fn attaches_version_labelled_registry_entry_to_plain_shortcut_name() {
        let mut apps = vec![app("Ollama", r"C:\Menu\Ollama.lnk")];
        apps[0].launch_kind = LaunchKind::Shortcut;
        apps[0].resolved_path = Some(r"C:\Ollama\Ollama.exe".into());
        attach_registry_metadata(
            &mut apps,
            &[registry_metadata(
                "Ollama version 0.24.0",
                Some("Ollama"),
                r"C:\Ollama\unins000.exe",
            )],
        );
        assert!(apps[0].can_uninstall);
    }

    #[test]
    fn does_not_attach_ambiguous_uninstall_commands() {
        let mut apps = vec![app("Studio", r"C:\Alpha\Studio.exe")];
        attach_registry_metadata(
            &mut apps,
            &[
                registry_metadata("Studio", None, r"C:\Alpha\uninstall.exe"),
                registry_metadata("Studio", None, r"C:\Alpha\uninstall2.exe"),
            ],
        );
        assert!(!apps[0].can_uninstall);
    }

    #[test]
    fn does_not_attach_metadata_from_a_conflicting_publisher() {
        let mut apps = vec![app("Studio", r"C:\Beta\Studio.exe")];
        apps[0].publisher = Some("Alpha".into());
        attach_registry_metadata(
            &mut apps,
            &[registry_metadata(
                "Studio",
                Some("Beta"),
                r"C:\Beta\uninstall.exe",
            )],
        );
        assert!(!apps[0].can_uninstall);
    }
    #[test]
    fn regression_registry_metadata_requires_matching_installation() {
        let mut metadata = registry_metadata(
            "Editor",
            Some("Vendor"),
            r"C:\Installed\Editor\uninstall.exe",
        );
        metadata.install_location = Some(r"C:\Installed\Editor".into());
        metadata.version = Some("2.0".into());
        metadata.description = Some("Installed editor".into());
        let mut apps = [
            app("Editor", r"F:\Portable\Editor.exe"),
            app("Editor", r"C:\Installed\EditorSibling\Editor.exe"),
            app("Editor", r"C:\Installed\Editor\bin\Editor.exe"),
        ];
        for item in &mut apps {
            item.source_kind = SourceKind::Portable;
        }
        attach_registry_metadata(&mut apps, &[metadata]);
        for item in &apps[..2] {
            assert!(!item.can_uninstall);
            assert!(
                item.publisher.is_none()
                    && item.version.is_none()
                    && item.description.is_none()
                    && item.install_location.is_none()
            );
        }
        assert!(apps[2].can_uninstall);
        assert_eq!(apps[2].version.as_deref(), Some("2.0"));
        assert_eq!(apps[2].publisher.as_deref(), Some("Vendor"));
    }
    #[test]
    fn unresolved_shortcut_and_installation_with_no_location_are_not_witnesses() {
        let mut unresolved = app("Tool", r"C:\Installed\Tool\Tool.lnk");
        unresolved.launch_kind = LaunchKind::Shortcut;
        let mut executable = app("Tool", r"C:\Installed\Tool\Tool.exe");
        let record = registry_metadata("Tool", Some("Vendor"), r"C:\Installed\Tool\uninstall.exe");
        attach_registry_metadata(
            std::slice::from_mut(&mut unresolved),
            std::slice::from_ref(&record),
        );
        assert!(!unresolved.can_uninstall);
        let mut no_location = record;
        no_location.install_location = None;
        attach_registry_metadata(std::slice::from_mut(&mut executable), &[no_location]);
        assert!(!executable.can_uninstall);
        assert!(executable.publisher.is_none());
    }

    #[test]
    fn unrelated_same_named_registrations_do_not_hide_unique_matching_root() {
        let mut item = app("Tool", r"C:\Alpha\Tool.exe");
        let first = registry_metadata("Tool", Some("Vendor"), r"C:\Alpha\uninstall.exe");
        let second = registry_metadata("Tool", Some("Vendor"), r"C:\Beta\uninstall.exe");
        attach_registry_metadata(std::slice::from_mut(&mut item), &[second, first]);
        assert!(item.can_uninstall);
        assert_eq!(item.install_location.as_deref(), Some(r"C:\Alpha"));
    }
    #[test]
    fn registry_installation_boundary_normalizes_parent_components_before_matching() {
        let record = registry_metadata("Tool", Some("Vendor"), r"C:\Apps\Installed\uninstall.exe");
        let mut apps = [
            app("Tool", r"C:\Apps\Installed\..\Portable\Tool.exe"),
            app("Tool", r"C:\Apps\Installed\bin\..\Tool.exe"),
        ];
        attach_registry_metadata(&mut apps, &[record]);
        assert!(!apps[0].can_uninstall);
        assert!(apps[0].publisher.is_none());
        assert!(apps[1].can_uninstall);
    }
    #[test]
    fn regression_registry_root_cannot_collapse_to_drive_root() {
        let mut record =
            registry_metadata("Tool", Some("Vendor"), r"C:\Apps\Installed\uninstall.exe");
        record.install_location = Some(r"C:\Apps\Installed\..\..".into());
        let mut app = app("Tool", r"C:\Portable\Tool.exe");
        app.source_kind = SourceKind::Portable;
        attach_registry_metadata(
            std::slice::from_mut(&mut app),
            std::slice::from_ref(&record),
        );
        assert!(!app.can_uninstall);
        assert!(app.publisher.is_none());
        record.install_location = Some(r"C:\Apps\Installed\bin\..".into());
        let mut installed = super::tests::app("Tool", r"C:\Apps\Installed\Tool.exe");
        attach_registry_metadata(std::slice::from_mut(&mut installed), &[record]);
        assert!(installed.can_uninstall);
    }
}
