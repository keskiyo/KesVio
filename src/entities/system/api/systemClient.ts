import { open } from '@tauri-apps/plugin-dialog'
import type {
	SystemClient,
	TrayAppLaunch,
	TrayView,
	WindowBackdrop,
} from '../model/system.types'
import { observeScanSettings } from './observeScanSettings'
import {
	invokeIfTauri,
	invokeTauri,
	isTauriRuntime,
	listenIfTauri,
} from '../../../shared/api/tauri/client'

export const tauriSystemClient: SystemClient = observeScanSettings({
	getUntrackedRemovableDrives: () =>
		invokeIfTauri('get_untracked_removable_drives'),
	onVolumesChanged: handler =>
		listenIfTauri<null>('volumes://changed', handler),
	measureBrowserCache: () =>
		invokeTauri<number | null>('measure_browser_cache'),
	clearBrowserCache: () => invokeTauri<boolean>('clear_browser_cache'),
	getSettings: () => invokeIfTauri('get_system_settings'),
	setScanSettings: settings => invokeTauri('set_scan_settings', { settings }),
	setCloseBehavior: hideToTray =>
		invokeTauri('set_close_behavior', { hideToTray }),
	setGlobalShortcut: binding =>
		invokeTauri('set_global_shortcut', { binding }),
	savePreferencesBackup: contents =>
		invokeTauri('save_preferences_backup', { contents }),
	exportDiagnosticsLog: () => invokeTauri('export_diagnostics_log'),
	previewDiagnosticsLog: () => invokeTauri('preview_diagnostics_log'),
	pickFolder: () =>
		open({ directory: true }).then(result =>
			typeof result === 'string' ? result : null,
		),
	openTelegram: () => invokeTauri('open_telegram'),
	openGithub: () => invokeTauri('open_github'),
	openAppsSettings: () => invokeTauri('open_apps_settings'),
	setStartupEnabled: enabled =>
		invokeTauri('set_startup_enabled', { enabled }),
	openRelease: version => invokeTauri('open_release', { version }),
	staleCopyStatus: () => invokeTauri('stale_copy_status'),
	openInstalledCopy: () => invokeTauri('open_installed_copy'),
	logClientError: (kind, detail) =>
		invokeTauri('log_client_error', { kind, detail }),
	setTrayScenarios: entries =>
		invokeIfTauri('set_tray_scenarios', { entries }),
	setTrayRunning: label => invokeIfTauri('set_tray_running', { label }),
	setTrayScanState: busy => invokeIfTauri('set_tray_scan_state', { busy }),
	onTrayForceFullScan: handler =>
		listenIfTauri<null>('tray://force-full-scan', handler),
	onTrayScenarioRun: handler =>
		listenIfTauri<{ id: string }>('tray://run-scenario', payload =>
			handler(payload.id),
		),
	setTrayFavorites: (entries, more) =>
		invokeIfTauri('set_tray_favorites', { entries, more }),
	setTrayPins: entries => invokeIfTauri('set_tray_pins', { entries }),
	onTrayLaunchApp: handler =>
		listenIfTauri<TrayAppLaunch>('tray://launch-app', payload => {
			if (
				typeof payload?.id === 'string' &&
				typeof payload.expectedIdentity === 'string'
			)
				handler(payload.id, payload.expectedIdentity)
		}),
	onTrayShowFavorites: handler =>
		listenIfTauri<null>('tray://show-favorites', handler),
	onShortcutActivated: handler =>
		listenIfTauri<null>('shortcut://activated', handler),
	onTraySearch: handler => listenIfTauri<null>('tray://search', handler),
	takeTraySearchIntent: () =>
		isTauriRuntime()
			? invokeTauri<boolean>('take_tray_search_intent')
			: Promise.resolve(false),
	onTrayView: handler => listenIfTauri<null>('tray://view', handler),
	takeTrayViewIntent: () =>
		isTauriRuntime()
			? invokeTauri<TrayView | null>('take_tray_view_intent')
			: Promise.resolve(null),
	onVolumesArrived: handler =>
		listenIfTauri<{ volumeIds: unknown }>('volumes://arrived', payload =>
			handler(
				Array.isArray(payload.volumeIds)
					? payload.volumeIds.filter(
							(id): id is string => typeof id === 'string',
						)
					: [],
			),
		),
	getWindowBackdrop: () =>
		isTauriRuntime()
			? invokeTauri<WindowBackdrop>('get_window_backdrop')
			: Promise.resolve('solid'),
})
