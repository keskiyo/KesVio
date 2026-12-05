import {
	CURRENT_PREFERENCES_VERSION,
	hasPreferenceBackup,
	hasNewerStoredPreferences,
	parsePreferenceImport,
	readPreferenceBackup,
	serializePreferences,
	type AppPreferencesV25,
	type PreferenceTransferResult,
} from '../preferences'
import { reconcileMarks } from '../reconciliation'
import type {
	AppState,
	GetAppState,
	PersistPreferences,
	SetAppState,
} from '../types'

interface PreferenceTransferOptions {
	set: SetAppState
	get: GetAppState
	persist: PersistPreferences
	storage: Storage
}

type PreferenceTransferActions = Pick<
	AppState,
	| 'exportPreferences'
	| 'validatePreferencesImport'
	| 'importPreferences'
	| 'restorePreferencesBackup'
	| 'hasPreferencesBackup'
>

function preferencesFromState(state: AppState): AppPreferencesV25 {
	return {
		version: CURRENT_PREFERENCES_VERSION,
		catalogDensity: state.catalogDensity,
		categories: state.categories,
		categoryOrder: state.categoryOrder,
		favoriteAppIds: state.favoriteAppIds,
		favoriteAppIdentities: state.favoriteAppIdentities,
		collapsedCategories: state.collapsedCategories,
		categoryOverrides: state.categoryOverrides,
		categoryOverrideIdentities: state.categoryOverrideIdentities,
		hiddenAppIds: state.hiddenAppIds,
		hiddenAppIdentities: state.hiddenAppIdentities,
		promotedAppIds: state.promotedAppIds,
		promotedAppIdentities: state.promotedAppIdentities,
		installerAppIds: state.installerAppIds,
		installerAppIdentities: state.installerAppIdentities,
		documentAppIds: state.documentAppIds,
		documentAppIdentities: state.documentAppIdentities,
		scenarios: state.scenarios,
		favoriteScenarioIds: state.favoriteScenarioIds,
		trayPins: state.trayPins,
		firstSeenAt: state.firstSeenAt,
		firstSeenVolumes: state.firstSeenVolumes,
		savedFilters: state.savedFilters,
		appLaunchStats: state.appLaunchStats,
		launchHistorySince: state.launchHistorySince,
		legacyCanonicalPreferences: state.legacyCanonicalPreferences,
		unknownFields: state.unknownPreferenceFields,
	}
}

function preferenceState(preferences: AppPreferencesV25) {
	return {
		catalogDensity: preferences.catalogDensity,
		categories: preferences.categories,
		categoryOrder: preferences.categoryOrder,
		favoriteAppIds: preferences.favoriteAppIds,
		favoriteAppIdentities: preferences.favoriteAppIdentities,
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
		legacyCanonicalPreferences: preferences.legacyCanonicalPreferences,
		unknownPreferenceFields: preferences.unknownFields ?? {},
	}
}

export function createPreferenceTransferActions({
	set,
	get,
	persist,
	storage,
}: PreferenceTransferOptions): PreferenceTransferActions {
	function applyPreferences(
		preferences: AppPreferencesV25,
	): PreferenceTransferResult {
		if (hasNewerStoredPreferences(storage)) {
			return {
				ok: false,
				error: 'Settings cannot be replaced by this version of KesVio.',
			}
		}
		set(state => ({
			...preferenceState(preferences),
			undoable: null,
			preferencesRevision: state.preferencesRevision + 1,
		}))
		set(reconcileMarks(get(), get().apps) ?? {})
		persist()
		return { ok: true }
	}

	return {
		exportPreferences() {
			return serializePreferences(preferencesFromState(get()))
		},
		validatePreferencesImport(source) {
			const result = parsePreferenceImport(source)
			return result.ok ? { ok: true } : result
		},
		importPreferences(source) {
			const result = parsePreferenceImport(source)
			return result.ok ? applyPreferences(result.preferences) : result
		},
		hasPreferencesBackup() {
			return hasPreferenceBackup(storage)
		},
		restorePreferencesBackup() {
			const result = readPreferenceBackup(storage)
			return result.ok ? applyPreferences(result.preferences) : result
		},
	}
}
