import { toAppClientError } from '../../../shared/api/tauri/errors'
import { adoptCatalog } from '../catalogAdoption'
import {
	catalogGenerationOrder,
	keepHeldRecords,
	newerDiagnostics,
} from '../catalogGeneration'
import { pruneFirstSeen } from '../firstSeen'
import type { AppsClient, CatalogScanResult } from '../../../entities/app'
import type {
	AppState,
	GetAppState,
	PersistPreferences,
	RekeyPendingLaunches,
	SetAppState,
} from '../types'

interface CatalogActionOptions {
	set: SetAppState
	get: GetAppState
	client: AppsClient
	persist: PersistPreferences
	rekeyPendingLaunches: RekeyPendingLaunches
}

function errorMessage(error: unknown): string | null {
	const clientError = toAppClientError(error)
	return clientError.code === 'SCAN_CANCELLED' ? null : clientError.message
}

type CatalogActions = Pick<
	AppState,
	| 'load'
	| 'refresh'
	| 'forceFullScan'
	| 'resetCatalogCache'
	| 'cancelScan'
	| 'setQuery'
	| 'setActiveView'
>

export function createCatalogActions({
	set,
	get,
	client,
	persist,
	rekeyPendingLaunches,
}: CatalogActionOptions): CatalogActions {
	let scansInFlight = 0
	let loadInFlight: Promise<void> | null = null

	function beginScan() {
		scansInFlight += 1
		set({ isRefreshing: true, error: null })
	}

	function endScan() {
		scansInFlight = Math.max(0, scansInFlight - 1)
		if (scansInFlight === 0)
			set({ isRefreshing: false, scanProgress: null })
	}

	async function runScan(scan: () => Promise<CatalogScanResult>) {
		beginScan()
		try {
			const result = await scan()
			commitScan(result)
			return result.diagnostics ?? null
		} finally {
			endScan()
		}
	}

	function commitScan(scan: CatalogScanResult) {
		const order = catalogGenerationOrder(
			scan.generation,
			get().catalogGeneration,
		)
		if (order === 'stale') return
		const apps = keepHeldRecords(get().apps, scan.apps, order)
		const adopted = adoptCatalog(get(), apps)
		const pendingIdentities = rekeyPendingLaunches(
			adopted.rekeys,
			adopted.patch.apps,
		)
		const firstSeen = pruneFirstSeen(
			adopted.patch.apps,
			{
				firstSeenAt: adopted.patch.firstSeenAt,
				firstSeenVolumes: adopted.patch.firstSeenVolumes,
			},
			new Set([
				...Object.keys(adopted.patch.appLaunchStats),
				...pendingIdentities,
			]),
		)
		set({
			...adopted.patch,
			...firstSeen,
			hasCache: true,
			catalogGeneration: scan.generation,
			catalogDiagnostics: newerDiagnostics(
				get().catalogDiagnostics,
				scan.diagnostics,
			),
			lastScanChanges: order === 'newer' ? null : get().lastScanChanges,
			scanChangesBaseline:
				order === 'newer' && get().apps.length <= 10000
					? {
							generation: scan.generation,
							apps: get().apps.map(({ id, name }) => ({
								id,
								name: name.slice(0, 256),
							})),
						}
					: order === 'same'
						? get().scanChangesBaseline
						: null,
		})
		if (
			adopted.changed ||
			firstSeen.firstSeenAt !== adopted.patch.firstSeenAt
		)
			persist()
		get().flushCatalogEvents(true)
	}

	async function loadSnapshot() {
		set({ isLoading: true, error: null })
		try {
			const snapshot = await client.getApps()
			const order = catalogGenerationOrder(
				snapshot.generation,
				get().catalogGeneration,
			)
			if (order === 'stale') return
			const apps = keepHeldRecords(get().apps, snapshot.apps, order, true)
			const adopted = adoptCatalog(get(), apps, false)
			rekeyPendingLaunches(adopted.rekeys, adopted.patch.apps)
			set({
				...adopted.patch,
				hasCache: snapshot.hasCache,
				catalogGeneration: snapshot.generation ?? 0,
				catalogDiagnostics: newerDiagnostics(
					get().catalogDiagnostics,
					snapshot.diagnostics,
				),
			})
			persist()
			get().flushCatalogEvents(true)
		} catch (error) {
			set({ error: errorMessage(error) })
		} finally {
			set({ isLoading: false })
		}
	}

	return {
		load() {
			if (!loadInFlight) {
				loadInFlight = loadSnapshot().finally(() => {
					loadInFlight = null
					get().flushCatalogEvents()
				})
			}
			return loadInFlight
		},
		refresh: () => runScan(() => client.refreshApps()),
		forceFullScan: () =>
			runScan(() =>
				client.forceFullScan
					? client.forceFullScan()
					: client.refreshApps(),
			),
		async resetCatalogCache() {
			const reset = client.resetCatalogCache
			if (!reset) {
				await get().forceFullScan()
				return
			}
			await runScan(() => reset())
		},
		async cancelScan() {
			await client.cancelScan()
		},
		setQuery(query) {
			set({ query })
		},
		setActiveView(activeView) {
			set({ activeView })
		},
	}
}
