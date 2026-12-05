use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

pub(crate) const VIEW_EVENT: &str = "tray://view";

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum TrayView {
    QuickLaunch,
    Scenarios,
    CatalogHealth,
    ManagePins,
}

#[derive(Default)]
pub(super) struct TrayViewIntent(Mutex<Option<TrayView>>);

impl TrayViewIntent {
    fn raise(&self, view: TrayView) {
        if let Ok(mut pending) = self.0.lock() {
            *pending = Some(view);
        }
    }

    fn take(&self) -> Option<TrayView> {
        self.0.lock().ok()?.take()
    }
}

pub(super) fn request(app: &AppHandle, view: TrayView) {
    if let Some(intent) = app.try_state::<TrayViewIntent>() {
        intent.raise(view);
    }
    crate::lifecycle::show_main_window(app);
    if let Err(error) = app.emit(VIEW_EVENT, ()) {
        log::error!("Could not dispatch the tray view request: {error}");
    }
}

pub(crate) fn take_intent(app: &AppHandle) -> Option<TrayView> {
    app.try_state::<TrayViewIntent>()?.take()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_early_click_keeps_only_the_latest_view_and_is_taken_once() {
        let intent = TrayViewIntent::default();
        assert_eq!(intent.take(), None);
        intent.raise(TrayView::QuickLaunch);
        intent.raise(TrayView::Scenarios);
        assert_eq!(intent.take(), Some(TrayView::Scenarios));
        assert_eq!(intent.take(), None);
    }
}
