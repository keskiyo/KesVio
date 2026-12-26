import {
	CURRENT_PREFERENCES_VERSION,
	type AppPreferencesV25,
} from './preferences'
import type { AppState } from './types'

export function preferencesFromState(state: AppState): AppPreferencesV25 {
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

export function preferenceState(preferences: AppPreferencesV25) {
	const { version, unknownFields, ...fields } = preferences
	void version
	return {
		...fields,
		launchHistorySince: preferences.launchHistorySince ?? Date.now(),
		unknownPreferenceFields: unknownFields ?? {},
	}
}
