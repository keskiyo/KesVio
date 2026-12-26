import type { TrayScenarioEntry } from '../../scenario'
import type { TrayPinEntry } from './trayPin'

export interface GlobalShortcutStatus {
	available: boolean
	pending: boolean
	label: string
	error: string | null
}

export interface GlobalShortcutBinding {
	win: boolean
	ctrl: boolean
	alt: boolean
	shift: boolean
	key: string
}

export type StartupEntryState = 'enabled' | 'disabled' | 'missing'

export type WindowBackdrop = 'mica' | 'solid'
export type TrayView =
	'quickLaunch' | 'scenarios' | 'catalogHealth' | 'managePins'

export interface SystemSettings {
	version: string
	shortcut: GlobalShortcutStatus
	scanSettings: ScanSettings
	fixedDrives: string[]
	hideToTrayOnClose: boolean
	startupEntry: StartupEntryState
}

export interface ScanSettings {
	autoScanFixedDrives: boolean
	includedPaths: string[]
	excludedPaths: string[]
}

export interface TrayFavoriteEntry {
	id: string
	label: string
	expectedIdentity: string
}

export interface TrayAppLaunch {
	id: string
	expectedIdentity: string
}

export interface DriveOffer {
	id: string
	letter: string
	label: string
}

export interface SystemClient {
	measureBrowserCache?(): Promise<number | null>
	clearBrowserCache?(): Promise<boolean>
	getSettings(): Promise<SystemSettings>
	setScanSettings(settings: ScanSettings): Promise<ScanSettings>
	onScanSettingsChanged?(
		handler: (settings: ScanSettings) => void,
	): () => void
	setCloseBehavior(hideToTray: boolean): Promise<boolean>
	setGlobalShortcut(
		binding: GlobalShortcutBinding,
	): Promise<GlobalShortcutStatus>
	savePreferencesBackup(contents: string): Promise<boolean>
	exportDiagnosticsLog(): Promise<boolean>
	previewDiagnosticsLog(): Promise<string>
	pickFolder(): Promise<string | null>
	openTelegram(): Promise<void>
	openGithub(): Promise<void>
	openAppsSettings(): Promise<void>
	setStartupEnabled(enabled: boolean): Promise<StartupEntryState>
	openRelease?(version: string): Promise<void>
	staleCopyStatus?(): Promise<StaleCopyInfo | null>
	openInstalledCopy?(): Promise<void>
	logClientError?(kind: string, detail: string): Promise<void>
	setTrayScenarios?(entries: TrayScenarioEntry[]): Promise<void>
	setTrayRunning?(label: string | null): Promise<void>
	onTrayScenarioRun?(handler: (id: string) => void): Promise<() => void>
	setTrayScanState?(busy: boolean): Promise<void>
	onTrayForceFullScan?(handler: () => void): Promise<() => void>
	setTrayFavorites?(
		entries: TrayFavoriteEntry[],
		more: boolean,
	): Promise<void>
	setTrayPins?(entries: TrayPinEntry[]): Promise<void>
	onTrayLaunchApp?(
		handler: (id: string, expectedIdentity: string) => void,
	): Promise<() => void>
	onTrayShowFavorites?(handler: () => void): Promise<() => void>
	onShortcutActivated?(handler: () => void): Promise<() => void>
	onTraySearch?(handler: () => void): Promise<() => void>
	takeTraySearchIntent?(): Promise<boolean>
	onTrayView?(handler: () => void): Promise<() => void>
	takeTrayViewIntent?(): Promise<TrayView | null>
	getWindowBackdrop?(): Promise<WindowBackdrop>
	onVolumesArrived?(
		handler: (volumeIds: string[]) => void,
	): Promise<() => void>
	getUntrackedRemovableDrives?(): Promise<DriveOffer[]>
	onVolumesChanged?(handler: () => void): Promise<() => void>
}

export interface StaleCopyInfo {
	installedVersion: string
	installLocation: string
}
