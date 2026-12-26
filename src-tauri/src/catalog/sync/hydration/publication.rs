use crate::app_state::AppState;
use crate::catalog::{self, hydration::HydrationOutcome, scan_settings::StoredScanSettings};
use std::path::Path;
use std::sync::atomic::Ordering;

pub(super) struct Publication<'a> {
    pub(super) state: &'a AppState,
    pub(super) directory: &'a Path,
    pub(super) generation: u64,
    pub(super) epoch: u64,
    pub(super) stored: &'a StoredScanSettings,
}

impl Publication<'_> {
    pub(super) fn is_current(&self) -> bool {
        self.state.published_generation.load(Ordering::Acquire) == self.generation
            && self.state.hydration_epoch.load(Ordering::Acquire) == self.epoch
    }

    pub(super) fn settings_current(&self) -> bool {
        catalog::scan_settings::read_stored(self.directory)
            .ok()
            .as_ref()
            == Some(self.stored)
    }

    pub(super) fn publish_icons(&self, batch: &mut Vec<HydrationOutcome>) -> bool {
        let _guard = self.state.lock_sync();
        if !self.is_current() || !self.settings_current() {
            return false;
        }
        if batch
            .iter()
            .any(|outcome| outcome.verified_volume.is_some())
        {
            let mounted = crate::platform::windows::volumes::mounted_volumes();
            retain_verified_volumes(
                batch,
                &mounted,
                catalog::volumes::path_matches_volume_at_letter,
            );
        }
        let mut written = std::collections::HashMap::new();
        for outcome in batch {
            if let Some((id, fingerprint, bytes)) = &outcome.pending_icon {
                if catalog::icon_cache::write_icon(self.directory, id, fingerprint, bytes).is_ok() {
                    written.insert(id.clone(), fingerprint.clone());
                }
            }
        }
        catalog::icon_cache::sweep_superseded(
            self.directory,
            &written.into_iter().collect::<Vec<_>>(),
        );
        true
    }
}

pub(super) fn retain_verified_volumes(
    batch: &mut Vec<HydrationOutcome>,
    mounted: &[crate::platform::windows::volumes::MountedVolume],
    path_matches: impl Fn(&str, &str) -> bool,
) {
    batch.retain(|outcome| {
        outcome
            .verified_volume
            .as_ref()
            .is_none_or(|(path, serial)| {
                catalog::volumes::folder_letter(path).is_some_and(|letter| {
                    catalog::volumes::unique_serial_at_letter(mounted, letter, serial)
                }) && path_matches(path, serial)
            })
    });
}
