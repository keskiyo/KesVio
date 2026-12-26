use serde::Deserialize;
use std::sync::Mutex;

pub(crate) const MAX_TRAY_SCENARIOS: usize = 5;
pub(crate) const MAX_TRAY_FAVORITES: usize = 5;
pub(crate) const MAX_TRAY_PINS: usize = 3;
pub(crate) const MAX_SCENARIO_ID_CHARS: usize = 512;
pub(super) const MAX_TRAY_WITNESS_CHARS: usize = 2048;

pub(crate) fn usable_app_identity(identity: &str) -> bool {
    identity.chars().count() <= MAX_TRAY_WITNESS_CHARS
        && identity
            .split_once('|')
            .is_some_and(|(_, value)| !value.is_empty())
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrayScenario {
    pub(crate) id: String,
    pub(crate) label: String,
    #[serde(default)]
    pub(crate) favorite: bool,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrayFavorite {
    pub(crate) id: String,
    pub(crate) label: String,
    pub(crate) expected_identity: String,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) enum TrayPinKind {
    App,
    Scenario,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrayPinEntry {
    pub(crate) kind: TrayPinKind,
    pub(crate) id: Option<String>,
    pub(crate) label: String,
    pub(crate) expected_identity: Option<String>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct TrayModel {
    pub(crate) scenarios: Vec<TrayScenario>,
    pub(crate) favorites: Vec<TrayFavorite>,
    pub(crate) more_favorites: bool,
    pub(crate) pins: Vec<TrayPinEntry>,
}

#[derive(Default)]
pub(crate) struct TrayModelState(Mutex<TrayModel>);

impl TrayModelState {
    pub(super) fn apply(
        &self,
        change: impl FnOnce(&mut TrayModel),
        install: impl FnOnce(&TrayModel) -> Result<(), String>,
    ) -> Result<(), String> {
        let previous = self.0.lock().map_err(|error| error.to_string())?.clone();
        let mut next = previous.clone();
        change(&mut next);
        if previous != next {
            install(&next)?;
            *self.0.lock().map_err(|error| error.to_string())? = next;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_model_reports_only_real_changes() {
        let state = TrayModelState::default();

        assert!(state.apply(|_| {}, |_| panic!("unchanged menu")).is_ok());
        let change = |model: &mut TrayModel| model.more_favorites = true;
        assert!(state
            .apply(change, |model| {
                assert!(model.more_favorites);
                Ok(())
            })
            .is_ok());
        assert!(state.apply(change, |_| panic!("unchanged menu")).is_ok());
    }

    #[test]
    fn a_failed_install_can_retry_the_same_menu() {
        let state = TrayModelState::default();
        let change = |model: &mut TrayModel| model.more_favorites = true;
        assert!(state
            .apply(change, |_| Err("install failed".into()))
            .is_err());
        let mut retried = false;
        assert!(state
            .apply(change, |_| {
                retried = true;
                Ok(())
            })
            .is_ok());
        assert!(retried);
    }
}
