use serde::{Serialize, Serializer};
use std::fmt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppErrorPayload {
    code: &'static str,
    message: &'static str,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum AppError {
    AppDataDir(String),
    Interrupted {
        context: &'static str,
        source: String,
    },
    Coalesced {
        what: &'static str,
    },
    ScanCancelled,
    ScanFailed,
    SaveScanSettings(String),
    SaveWindowSettings(String),
    InvalidGlobalShortcut,
    GlobalShortcutUnavailable,
    SaveGlobalShortcut(String),
    UpdateStartupEntry(String),
    SavePreferencesBackup(String),
    ExportDiagnostics(String),
    ResetCatalogCache(String),
    ResetIconCache(String),
    ClearIconCache(String),
    ScanPathNotAbsolute(String),
    ScanSettingsTooLarge,
    InvalidReleaseVersion,
    InvalidHydrationRequest,
    LaunchDataUnavailable,
    LaunchUnavailable,
    LaunchCancelled,
    // Retain the published error code for wire compatibility after feature withdrawal.
    #[allow(dead_code)]
    WindowActivationUnavailable,
    CloseDataUnavailable,
    AppDetailsUnavailable,
    OpenFolderUnavailable,
    ProductNameMissing,
    NoNewerCopy,
    Other(String),
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.safe_message())
    }
}

impl AppError {
    pub(crate) fn code(&self) -> &'static str {
        match self {
            Self::AppDataDir(_) => "APP_DATA_UNAVAILABLE",
            Self::Interrupted { .. } => "OPERATION_INTERRUPTED",
            Self::Coalesced { .. } => "SCAN_COALESCED",
            Self::ScanCancelled => "SCAN_CANCELLED",
            Self::ScanFailed => "SCAN_FAILED",
            Self::SaveScanSettings(_) => "SAVE_SCAN_SETTINGS_FAILED",
            Self::SaveWindowSettings(_) => "SAVE_WINDOW_SETTINGS_FAILED",
            Self::InvalidGlobalShortcut => "INVALID_GLOBAL_SHORTCUT",
            Self::GlobalShortcutUnavailable => "GLOBAL_SHORTCUT_UNAVAILABLE",
            Self::SaveGlobalShortcut(_) => "SAVE_GLOBAL_SHORTCUT_FAILED",
            Self::UpdateStartupEntry(_) => "STARTUP_ENTRY_UPDATE_FAILED",
            Self::SavePreferencesBackup(_) => "SAVE_PREFERENCES_BACKUP_FAILED",
            Self::ExportDiagnostics(_) => "EXPORT_DIAGNOSTICS_FAILED",
            Self::ResetCatalogCache(_) => "RESET_CATALOG_CACHE_FAILED",
            Self::ResetIconCache(_) => "RESET_ICON_CACHE_FAILED",
            Self::ClearIconCache(_) => "CLEAR_ICON_CACHE_FAILED",
            Self::ScanPathNotAbsolute(_) => "SCAN_PATH_NOT_ABSOLUTE",
            Self::ScanSettingsTooLarge => "SCAN_SETTINGS_TOO_LARGE",
            Self::InvalidReleaseVersion => "INVALID_RELEASE_VERSION",
            Self::InvalidHydrationRequest => "INVALID_HYDRATION_REQUEST",
            Self::LaunchDataUnavailable => "LAUNCH_DATA_UNAVAILABLE",
            Self::LaunchUnavailable => "LAUNCH_UNAVAILABLE",
            Self::LaunchCancelled => "LAUNCH_CANCELLED",
            Self::WindowActivationUnavailable => "WINDOW_ACTIVATION_UNAVAILABLE",
            Self::CloseDataUnavailable => "CLOSE_DATA_UNAVAILABLE",
            Self::AppDetailsUnavailable => "APP_DETAILS_UNAVAILABLE",
            Self::OpenFolderUnavailable => "OPEN_FOLDER_UNAVAILABLE",
            Self::ProductNameMissing => "PRODUCT_NAME_MISSING",
            Self::NoNewerCopy => "NO_NEWER_COPY",
            Self::Other(_) => "OPERATION_FAILED",
        }
    }

    fn safe_message(&self) -> &'static str {
        match self {
            Self::AppDataDir(_source) => "Could not access application data. Try again.",
            Self::Interrupted {
                context: _context,
                source: _source,
            } => "The operation was interrupted. Try again.",
            Self::Coalesced { what: _what } => "The scan could not be completed. Try again.",
            Self::ScanCancelled => "Application scan cancelled.",
            Self::ScanFailed => "The application scan stopped unexpectedly. Try again.",
            Self::SaveScanSettings(_source) => {
                "Could not read or save scan settings. Check the settings file and try again."
            }
            Self::SaveWindowSettings(_source) => "Could not save the window setting. Try again.",
            Self::InvalidGlobalShortcut => {
                "Use a letter, number or function key with Win, Ctrl or Alt."
            }
            Self::GlobalShortcutUnavailable => {
                "That shortcut is already in use. Choose another one."
            }
            Self::SaveGlobalShortcut(_source) => "Could not save the shortcut. Try again.",
            Self::UpdateStartupEntry(_source) => "Could not change the startup setting. Try again.",
            Self::SavePreferencesBackup(_source) => "Could not save settings. Try again.",
            Self::ExportDiagnostics(_source) => "Could not save the diagnostics log. Try again.",
            Self::ResetCatalogCache(_source) => "Could not reset the catalog cache. Try again.",
            Self::ResetIconCache(_source) => "Could not reset the icon cache. Try again.",
            Self::ClearIconCache(_source) => "Could not clear the icon cache. Try again.",
            Self::ScanPathNotAbsolute(_path) => "Scan paths must be absolute.",
            Self::ScanSettingsTooLarge => "Too many scan folders, or a folder path is too long.",
            Self::InvalidReleaseVersion => "The release version is invalid.",
            Self::InvalidHydrationRequest => "The icon hydration request is invalid.",
            Self::LaunchDataUnavailable => "Launch data is temporarily unavailable.",
            Self::LaunchUnavailable => "This application is not available for launch.",
            Self::LaunchCancelled => "The launch was cancelled.",
            Self::WindowActivationUnavailable => "The application window could not be activated.",
            Self::CloseDataUnavailable => "Close data is temporarily unavailable.",
            Self::AppDetailsUnavailable => "Application details are unavailable.",
            Self::OpenFolderUnavailable => "The application folder is unavailable.",
            Self::ProductNameMissing => "The installed application could not be identified.",
            Self::NoNewerCopy => "No newer installed copy was found.",
            Self::Other(_message) => "The operation could not be completed. Try again.",
        }
    }
}

impl std::error::Error for AppError {}

#[cfg(test)]
pub(crate) fn every_variant() -> Vec<AppError> {
    vec![
        AppError::AppDataDir(String::new()),
        AppError::Interrupted {
            context: "x",
            source: String::new(),
        },
        AppError::Coalesced { what: "x" },
        AppError::ScanCancelled,
        AppError::ScanFailed,
        AppError::SaveScanSettings(String::new()),
        AppError::SaveWindowSettings(String::new()),
        AppError::InvalidGlobalShortcut,
        AppError::GlobalShortcutUnavailable,
        AppError::SaveGlobalShortcut(String::new()),
        AppError::UpdateStartupEntry(String::new()),
        AppError::SavePreferencesBackup(String::new()),
        AppError::ExportDiagnostics(String::new()),
        AppError::ResetCatalogCache(String::new()),
        AppError::ResetIconCache(String::new()),
        AppError::ClearIconCache(String::new()),
        AppError::ScanPathNotAbsolute(String::new()),
        AppError::ScanSettingsTooLarge,
        AppError::InvalidReleaseVersion,
        AppError::InvalidHydrationRequest,
        AppError::LaunchDataUnavailable,
        AppError::LaunchUnavailable,
        AppError::LaunchCancelled,
        AppError::WindowActivationUnavailable,
        AppError::CloseDataUnavailable,
        AppError::AppDetailsUnavailable,
        AppError::OpenFolderUnavailable,
        AppError::ProductNameMissing,
        AppError::NoNewerCopy,
        AppError::Other(String::new()),
    ]
}

#[cfg(test)]
pub(crate) fn every_code() -> Vec<&'static str> {
    let mut codes = every_variant()
        .iter()
        .map(AppError::code)
        .collect::<Vec<_>>();
    codes.sort_unstable();
    codes
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        AppErrorPayload {
            code: self.code(),
            message: self.safe_message(),
        }
        .serialize(serializer)
    }
}

impl From<String> for AppError {
    fn from(message: String) -> Self {
        AppError::Other(message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_to_a_safe_error_envelope() {
        let error = AppError::AppDataDir("denied".into());
        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            serde_json::json!({
                "code": "APP_DATA_UNAVAILABLE",
                "message": "Could not access application data. Try again.",
            })
        );
    }

    #[test]
    fn bubbled_strings_do_not_reach_the_webview() {
        let error: AppError = "This uninstaller was blocked for safety."
            .to_string()
            .into();
        assert_eq!(
            error.to_string(),
            "The operation could not be completed. Try again."
        );
    }

    #[test]
    fn error_codes_form_the_expected_stable_contract() {
        let all = every_variant();
        for error in &all {
            let code = error.code();
            assert!(!code.is_empty());
            assert!(
                code.chars()
                    .all(|c| c.is_ascii_uppercase() || c == '_' || c.is_ascii_digit()),
                "code not SCREAMING_SNAKE: {code}"
            );
            assert!(!error.safe_message().is_empty());
        }
        let mut codes = every_code();
        let total = codes.len();
        codes.dedup();
        assert_eq!(codes.len(), total, "duplicate error codes");
        assert_eq!(
            codes,
            [
                "APP_DATA_UNAVAILABLE",
                "APP_DETAILS_UNAVAILABLE",
                "CLEAR_ICON_CACHE_FAILED",
                "CLOSE_DATA_UNAVAILABLE",
                "EXPORT_DIAGNOSTICS_FAILED",
                "GLOBAL_SHORTCUT_UNAVAILABLE",
                "INVALID_GLOBAL_SHORTCUT",
                "INVALID_HYDRATION_REQUEST",
                "INVALID_RELEASE_VERSION",
                "LAUNCH_CANCELLED",
                "LAUNCH_DATA_UNAVAILABLE",
                "LAUNCH_UNAVAILABLE",
                "NO_NEWER_COPY",
                "OPEN_FOLDER_UNAVAILABLE",
                "OPERATION_FAILED",
                "OPERATION_INTERRUPTED",
                "PRODUCT_NAME_MISSING",
                "RESET_CATALOG_CACHE_FAILED",
                "RESET_ICON_CACHE_FAILED",
                "SAVE_GLOBAL_SHORTCUT_FAILED",
                "SAVE_PREFERENCES_BACKUP_FAILED",
                "SAVE_SCAN_SETTINGS_FAILED",
                "SAVE_WINDOW_SETTINGS_FAILED",
                "SCAN_CANCELLED",
                "SCAN_COALESCED",
                "SCAN_FAILED",
                "SCAN_PATH_NOT_ABSOLUTE",
                "SCAN_SETTINGS_TOO_LARGE",
                "STARTUP_ENTRY_UPDATE_FAILED",
                "WINDOW_ACTIVATION_UNAVAILABLE",
            ]
        );
    }

    #[test]
    fn every_variant_reaches_the_recorded_contract() {
        assert_eq!(
            every_variant().len(),
            every_code().len(),
            "every variant contributes exactly one recorded code"
        );
        assert!(
            every_code().contains(&"SAVE_WINDOW_SETTINGS_FAILED"),
            "set_close_behavior can return this code, so the webview has to know it"
        );
    }

    #[test]
    fn context_variants_have_safe_messages() {
        assert_eq!(
            AppError::Interrupted {
                context: "Application scanning",
                source: "panicked".into(),
            }
            .to_string(),
            "The operation was interrupted. Try again."
        );
        assert_eq!(
            AppError::Coalesced {
                what: "Application refresh",
            }
            .to_string(),
            "The scan could not be completed. Try again."
        );
    }

    #[test]
    fn scan_cancellation_has_a_stable_safe_envelope() {
        assert_eq!(
            serde_json::to_value(AppError::ScanCancelled).unwrap(),
            serde_json::json!({
                "code": "SCAN_CANCELLED",
                "message": "Application scan cancelled.",
            })
        );
    }

    #[test]
    fn a_scan_failure_is_reported_under_its_own_error_code() {
        assert_ne!(
            AppError::ScanFailed.code(),
            AppError::Interrupted {
                context: "Application scan result",
                source: String::new(),
            }
            .code()
        );
        assert_eq!(
            serde_json::to_value(AppError::ScanFailed).unwrap(),
            serde_json::json!({
                "code": "SCAN_FAILED",
                "message": "The application scan stopped unexpectedly. Try again.",
            })
        );
    }

    #[test]
    fn a_cancelled_elevation_has_a_stable_safe_envelope() {
        assert_eq!(
            serde_json::to_value(AppError::LaunchCancelled).unwrap(),
            serde_json::json!({
                "code": "LAUNCH_CANCELLED",
                "message": "The launch was cancelled.",
            })
        );
    }

    #[test]
    fn invalid_hydration_requests_have_a_stable_safe_envelope() {
        assert_eq!(
            serde_json::to_value(AppError::InvalidHydrationRequest).unwrap(),
            serde_json::json!({
                "code": "INVALID_HYDRATION_REQUEST",
                "message": "The icon hydration request is invalid.",
            })
        );
    }

    #[test]
    fn global_shortcut_failures_have_distinct_safe_envelopes() {
        assert_eq!(
            serde_json::to_value(AppError::InvalidGlobalShortcut).unwrap(),
            serde_json::json!({
                "code": "INVALID_GLOBAL_SHORTCUT",
                "message": "Use a letter, number or function key with Win, Ctrl or Alt.",
            })
        );
        assert_eq!(
            serde_json::to_value(AppError::GlobalShortcutUnavailable).unwrap(),
            serde_json::json!({
                "code": "GLOBAL_SHORTCUT_UNAVAILABLE",
                "message": "That shortcut is already in use. Choose another one.",
            })
        );
        assert_eq!(
            serde_json::to_value(AppError::SaveGlobalShortcut(String::new())).unwrap(),
            serde_json::json!({
                "code": "SAVE_GLOBAL_SHORTCUT_FAILED",
                "message": "Could not save the shortcut. Try again.",
            })
        );
    }
}
