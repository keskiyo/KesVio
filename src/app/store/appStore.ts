import { createStore, type StoreApi } from 'zustand/vanilla'
import { createAppearanceActions } from './actions/appearanceActions'
import { createAppMarkActions } from './actions/appMarkActions'
import { createAppPlacementActions } from './actions/appPlacementActions'
import { createCatalogActions } from './actions/catalogActions'
import { createCatalogSyncActions } from './actions/catalogSyncActions'
import { createCategoryActions } from './actions/categoryActions'
import { createIconActions } from './actions/iconActions'
import { createLaunchActions } from './actions/launchActions'
import { createLifecycleActions } from './actions/lifecycleActions'
import { createPersist } from './persist'
import { createPreferenceTransferActions } from './actions/preferenceTransferActions'
import { createSavedFilterActions } from './actions/savedFilterActions'
import { createScenarioActions } from './actions/scenarioActions'
import { createScenarioMembershipActions } from './actions/scenarioMembershipActions'
import { createScenarioPolicyActions } from './actions/scenarioPolicyActions'
import { createTransaction } from './transaction'
import { createUndoActions } from './actions/undoActions'
import { readPreferences } from './preferences'
import type { AppPreferencesV25 } from './preferences'
import type { AppsClient } from '../../entities/app'
import { normalizeTrayPins } from '../../entities/system'
import type { AppState } from './types'

function initialState(preferences: AppPreferencesV25) {
	return {
		apps: [],
		query: '',
		isLoading: true,
		isRefreshing: false,
		scanProgress: null,
		hasCache: false,
		catalogGeneration: 0,
		lastScanChanges: null,
		scanChangesBaseline: null,
		catalogDiagnostics: null,
		error: null,
		activeView: 'all' as const,
		catalogDensity: preferences.catalogDensity,
		favoriteAppIds: preferences.favoriteAppIds,
		favoriteAppIdentities: preferences.favoriteAppIdentities,
		categoryOrder: preferences.categoryOrder,
		collapsedCategories: preferences.collapsedCategories,
		categoryOverrides: preferences.categoryOverrides,
		categoryOverrideIdentities: preferences.categoryOverrideIdentities,
		hiddenAppIds: preferences.hiddenAppIds,
		hiddenAppIdentities: preferences.hiddenAppIdentities,
		promotedAppIds: preferences.promotedAppIds,
		promotedAppIdentities: preferences.promotedAppIdentities,
		installerAppIds: preferences.installerAppIds,
		installerAppIdentities: preferences.installerAppIdentities,
		documentAppIds: preferences.documentAppIds,
		documentAppIdentities: preferences.documentAppIdentities,
		scenarios: preferences.scenarios,
		favoriteScenarioIds: preferences.favoriteScenarioIds,
		trayPins: preferences.trayPins,
		firstSeenAt: preferences.firstSeenAt,
		firstSeenVolumes: preferences.firstSeenVolumes,
		savedFilters: preferences.savedFilters,
		appLaunchStats: preferences.appLaunchStats,
		launchHistorySince: preferences.launchHistorySince ?? Date.now(),
		activeSavedFilterId: null,
		legacyCanonicalPreferences: preferences.legacyCanonicalPreferences,
		unknownPreferenceFields: preferences.unknownFields ?? {},
		preferencesPersisted: true,
		preferencesRevision: 0,
		undoable: null,
		categories: preferences.categories,
		launchingIds: [],
	}
}

export function createAppStore(
	client: AppsClient,
	storage: Storage = globalThis.localStorage,
	idFactory: () => string = () => `custom:${crypto.randomUUID()}`,
): StoreApi<AppState> {
	const preferences = readPreferences(storage)
	return createStore<AppState>((set, get) => {
		const persist = createPersist({
			set,
			get,
			storage,
		})
		const transact = createTransaction({ set, get, persist })
		return {
			...initialState(preferences),
			setTrayPins: pins => {
				set({ trayPins: normalizeTrayPins(pins) })
				persist()
			},
			...createLifecycleActions({ set, get, client }),
			...createCatalogActions({ set, get, client, persist }),
			...createCatalogSyncActions({ set, get, persist }),
			...createIconActions({ get, client }),
			...createLaunchActions({ set, get, client, persist }),
			...createAppearanceActions({ set, persist }),
			...createAppMarkActions({ set, get, persist, transact }),
			...createAppPlacementActions({ set, get, transact }),
			...createCategoryActions({
				set,
				get,
				persist,
				transact,
				idFactory,
			}),
			...createScenarioActions({
				set,
				get,
				persist,
				transact,
				idFactory,
			}),
			...createScenarioMembershipActions({ set, get, transact }),
			...createScenarioPolicyActions({ set, get, transact }),
			...createSavedFilterActions({ set, get, transact, idFactory }),
			...createPreferenceTransferActions({ set, get, persist, storage }),
			...createUndoActions({ set, get, persist }),
		}
	})
}

export type { AppState } from './types'

export {
	filterAppsByQuery,
	filterVisibleApps,
	rankAppsByQuery,
	rankAppsByQueryTop,
	selectCatalogCounts,
	selectCategorizedApps,
	selectFilteredApps,
	selectVisibleApps,
} from './selectors'
