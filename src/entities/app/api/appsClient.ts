import { appTargetIdentity } from '../lib/appIdentity'
import type {
	AppDetails,
	AppHydrationPatch,
	AppsClient,
	CatalogDelta,
	CatalogDiagnostics,
	CatalogScanResult,
	CatalogSnapshot,
	CloseAppsResult,
	CloseProgress,
	FolderSize,
	LaunchStatus,
	ScanProgress,
} from '../model/app.types'
import {
	invokeIfTauri,
	invokeTauri,
	isTauriRuntime,
	listenIfTauri,
} from '../../../shared/api/tauri/client'

export const tauriAppsClient: AppsClient = {
	getApps: () =>
		isTauriRuntime()
			? invokeTauri<CatalogSnapshot>('get_apps')
			: Promise.resolve({ apps: [], hasCache: false }),
	refreshApps: () => invokeIfTauri<CatalogScanResult>('refresh_apps'),
	forceFullScan: () => invokeIfTauri<CatalogScanResult>('force_full_scan'),
	resetCatalogCache: () =>
		invokeIfTauri<CatalogScanResult>('reset_catalog_cache'),
	clearIconCache: () =>
		isTauriRuntime()
			? invokeTauri<void>('clear_icon_cache')
			: Promise.resolve(),
	hydrateVisibleIcons: ids =>
		isTauriRuntime()
			? invokeTauri<void>('hydrate_visible_icons', { ids })
			: Promise.resolve(),
	startBackgroundSync: () =>
		isTauriRuntime()
			? invokeTauri<void>('start_background_sync')
			: Promise.resolve(),
	cancelScan: () =>
		isTauriRuntime() ? invokeTauri<void>('cancel_scan') : Promise.resolve(),
	launchApp: app =>
		invokeIfTauri<void>('launch_app', {
			id: app.id,
			requestId: app.requestId,
			...(app.expectedIdentity === undefined
				? {}
				: { expectedIdentity: app.expectedIdentity }),
		}),
	launchAppElevated: app =>
		invokeIfTauri<void>('launch_app_elevated', {
			id: app.id,
			requestId: app.requestId,
			...(app.expectedIdentity === undefined
				? {}
				: { expectedIdentity: app.expectedIdentity }),
		}),
	canLaunchElevated: app =>
		isTauriRuntime()
			? invokeTauri<boolean>('can_launch_elevated', {
					id: app.id,
					expectedIdentity: appTargetIdentity(app),
				})
			: Promise.resolve(false),
	closeApps: (
		ids,
		allowForce = false,
		expectedIdentities,
		protectedLaunches,
	) =>
		invokeIfTauri<CloseAppsResult>('close_apps', {
			ids,
			allowForce,
			...(expectedIdentities === undefined ? {} : { expectedIdentities }),
			...(protectedLaunches === undefined ? {} : { protectedLaunches }),
		}),
	getAppDetails: (id, expectedIdentity) =>
		invokeIfTauri<AppDetails>('get_app_details', {
			id,
			...(expectedIdentity === undefined ? {} : { expectedIdentity }),
		}),
	openAppFolder: (id, expectedIdentity) =>
		invokeIfTauri<void>('open_app_folder', {
			id,
			...(expectedIdentity === undefined ? {} : { expectedIdentity }),
		}),
	measureAppFolder: (id, expectedIdentity) =>
		invokeIfTauri<FolderSize>('measure_app_folder', {
			id,
			...(expectedIdentity === undefined ? {} : { expectedIdentity }),
		}),
	async onCatalogDelta(handler) {
		return listenIfTauri<CatalogDelta>('catalog://delta', handler)
	},
	async onCatalogPatches(handler) {
		return listenIfTauri<AppHydrationPatch[]>('catalog://patches', handler)
	},
	async onCatalogDiagnostics(handler) {
		return listenIfTauri<CatalogDiagnostics>(
			'catalog://diagnostics',
			handler,
		)
	},
	async onScanProgress(handler) {
		return listenIfTauri<ScanProgress>('scan://progress', handler)
	},
	async onLaunchStatus(handler) {
		return listenIfTauri<LaunchStatus>('launch://status', handler)
	},
	async onCloseProgress(handler) {
		return listenIfTauri<CloseProgress>('close://progress', handler)
	},
}
