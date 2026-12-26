import { scanChanges } from '../scanChanges'
import { adoptCatalog } from '../catalogAdoption'
import { mergeIcon } from '../catalogGeneration'
import { createCatalogEventBuffer } from '../catalogEventBuffer'
import type { CatalogDelta, AppHydrationPatch } from '../../../entities/app'
import type {
	AppState,
	GetAppState,
	PersistPreferences,
	RekeyPendingLaunches,
	SetAppState,
} from '../types'

interface CatalogSyncOptions {
	set: SetAppState
	get: GetAppState
	persist: PersistPreferences
	rekeyPendingLaunches: RekeyPendingLaunches
}

type CatalogSyncActions = Pick<
	AppState,
	'applyDelta' | 'applyPatches' | 'flushCatalogEvents' | 'clearCatalogEvents'
>

export function createCatalogSyncActions({
	set,
	get,
	persist,
	rekeyPendingLaunches,
}: CatalogSyncOptions): CatalogSyncActions {
	function applyDelta(delta: CatalogDelta) {
		const state = get()
		if (delta.generation === state.catalogGeneration) {
			if (state.scanChangesBaseline?.generation === delta.generation)
				set({
					lastScanChanges: scanChanges(
						state.scanChangesBaseline.apps,
						delta,
					),
					scanChangesBaseline: null,
				})
			return
		}
		const removed = new Set(delta.removedIds)
		const apps = new Map(
			state.apps
				.filter(app => !removed.has(app.id))
				.map(app => [app.id, app]),
		)
		for (const app of delta.upserted)
			apps.set(app.id, mergeIcon(apps.get(app.id), app))
		const adopted = adoptCatalog(state, [...apps.values()])
		rekeyPendingLaunches(adopted.rekeys, adopted.patch.apps)
		set({
			...adopted.patch,
			hasCache: true,
			catalogGeneration: delta.generation,
			lastScanChanges: scanChanges(state.apps, delta),
			scanChangesBaseline: null,
		})
		if (adopted.changed) persist()
	}

	function applyPatches(patches: AppHydrationPatch[]) {
		if (!patches.length) return
		const byId = new Map<string, AppHydrationPatch>()
		for (const patch of patches)
			byId.set(patch.id, { ...byId.get(patch.id), ...patch })
		set(state => ({
			apps: state.apps.map(app => {
				const patch = byId.get(app.id)
				if (!patch) return app
				const { id: _id, generation: _generation, ...fields } = patch
				return { ...app, ...fields }
			}),
		}))
	}

	return createCatalogEventBuffer(get, applyDelta, applyPatches)
}
