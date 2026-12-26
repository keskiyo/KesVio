mod icon;
mod queue;
mod sources;

pub(crate) use queue::HydrationQueue;
pub(in crate::catalog) use sources::icon_source_candidates;

use crate::catalog::{AppInfo, PlatformKind};
use icon::hydrate_icon;
use serde::Serialize;
use std::path::Path;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AppHydrationPatch {
    pub id: String,
    pub generation: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub platform_kind: Option<PlatformKind>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon_base64: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub publisher: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub product_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub original_filename: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub install_location: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub can_uninstall: Option<bool>,
}

pub(crate) struct HydrationOutcome {
    pub patch: AppHydrationPatch,
    pub pending_icon: Option<(String, String, Vec<u8>)>,
    pub metadata_fingerprint: Option<String>,
    pub verified_volume: Option<(String, String)>,
}

pub(crate) fn hydrate_one(
    app_data_dir: &Path,
    raw_app: &AppInfo,
    generation: u64,
    learned: Option<&crate::catalog::cache::LearnedAppMetadata>,
) -> Option<HydrationOutcome> {
    let metadata_fingerprint = verified_target_fingerprint(raw_app);
    let mut resolved = raw_app.clone();
    if let Some(learned) = learned {
        learned.apply_at_fingerprint(&mut resolved, metadata_fingerprint.as_deref());
    }
    let app = &resolved;
    let target = app.resolved_path.as_deref().unwrap_or(&app.path);
    let metadata = (metadata_fingerprint.is_some()
        && needs_executable_metadata(app)
        && source_allowed(app, target))
    .then(|| crate::platform::windows::executable_metadata::read(Path::new(target)));
    let icon = hydrate_icon(app_data_dir, app);
    let publisher = app
        .publisher
        .clone()
        .or_else(|| metadata.as_ref().and_then(|value| value.publisher.clone()));
    let product_name = app.product_name.clone().or_else(|| {
        metadata
            .as_ref()
            .and_then(|value| value.product_name.clone())
    });
    let install_location = app.install_location.clone().or_else(|| {
        Path::new(target)
            .parent()
            .map(|path| path.to_string_lossy().into_owned())
    });
    let patch = AppHydrationPatch {
        id: app.id.clone(),
        generation,
        platform_kind: crate::catalog::platform_kind::platform_kind_with_metadata(
            app,
            product_name.as_deref(),
            publisher.as_deref(),
            install_location.as_deref(),
        ),
        icon_base64: icon.data_url,
        description: app.description.clone().or_else(|| {
            metadata
                .as_ref()
                .and_then(|value| value.description.clone())
        }),
        version: app
            .version
            .clone()
            .or_else(|| metadata.as_ref().and_then(|value| value.version.clone())),
        publisher,
        product_name,
        original_filename: app.original_filename.clone().or_else(|| {
            metadata
                .as_ref()
                .and_then(|value| value.original_filename.clone())
        }),
        install_location,
        can_uninstall: Some(app.can_uninstall),
    };
    if verified_target_fingerprint(app) != metadata_fingerprint {
        return None;
    }
    Some(HydrationOutcome {
        patch,
        pending_icon: icon.pending.map(|(fingerprint, bytes)| {
            (
                crate::catalog::icon_cache::app_cache_id(app),
                fingerprint,
                bytes,
            )
        }),
        metadata_fingerprint,
        verified_volume: app
            .volume_id
            .as_ref()
            .filter(|_| {
                app.target_availability.as_deref() != Some("target.unverifiable.unmounted_volume")
            })
            .map(|serial| (target.to_owned(), serial.clone())),
    })
}

pub(crate) fn verified_target_fingerprint(app: &AppInfo) -> Option<String> {
    let target = app.resolved_path.as_deref().unwrap_or(&app.path);
    if !Path::new(target)
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"))
        || !source_allowed(app, target)
    {
        return None;
    }
    crate::catalog::icon_cache::verified_source_fingerprint(target).filter(|_| {
        app.volume_id.as_deref().is_none_or(|serial| {
            crate::catalog::volumes::path_matches_volume_at_letter(target, serial)
        })
    })
}

fn source_allowed(app: &AppInfo, source: &str) -> bool {
    if app.target_availability.as_deref() == Some("target.unverifiable.unmounted_volume") {
        return false;
    }
    if let Some(serial) = &app.volume_id {
        return crate::catalog::volumes::path_matches_volume(source, serial);
    }
    crate::platform::windows::volumes::is_local_file_path(Path::new(source))
        || (app.source_kind == crate::catalog::SourceKind::Portable
            && app.scan_folder.as_deref().is_some_and(|root| {
                crate::catalog::path_is_within(&source.to_lowercase(), &root.to_lowercase())
            }))
}

fn needs_executable_metadata(app: &AppInfo) -> bool {
    app.description.is_none()
        || app.version.is_none()
        || app.publisher.is_none()
        || app.product_name.is_none()
        || app.original_filename.is_none()
}

#[cfg(test)]
mod tests {
    use super::{hydrate_one, needs_executable_metadata};
    use crate::app_state::cached_app;
    use crate::catalog::PlatformKind;

    #[test]
    fn hydration_patch_carries_the_platform_derived_from_metadata() {
        let directory = tempfile::tempdir().unwrap();
        let mut app = cached_app("Hearthstone", r"X:\Missing\Hearthstone.exe");
        app.publisher = Some("Blizzard Entertainment".into());

        let outcome = hydrate_one(directory.path(), &app, 4, None).unwrap();

        assert_eq!(outcome.patch.platform_kind, Some(PlatformKind::BattleNet));
    }

    #[test]
    fn complete_scanner_metadata_does_not_require_another_executable_read() {
        let mut app = cached_app("Editor", r"C:\Editor.exe");
        app.description = Some("Editor".into());
        app.version = Some("1.0".into());
        app.publisher = Some("Vendor".into());
        app.product_name = Some("Editor".into());
        app.original_filename = Some("Editor.exe".into());

        assert!(!needs_executable_metadata(&app));
        app.version = None;
        assert!(needs_executable_metadata(&app));
    }
}
