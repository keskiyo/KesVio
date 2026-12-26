export type {
	GlobalShortcutStatus,
	DriveOffer,
	GlobalShortcutBinding,
	ScanSettings,
	StaleCopyInfo,
	StartupEntryState,
	SystemClient,
	SystemSettings,
	TrayFavoriteEntry,
	TrayAppLaunch,
	TrayView,
	WindowBackdrop,
} from './model/system.types'
export {
	MAX_TRAY_PINS,
	normalizeTrayPins,
	trayPinKey,
	type TrayPin,
	type TrayPinEntry,
} from './model/trayPin'
