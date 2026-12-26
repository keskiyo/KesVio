import {
	type AppLaunchStats,
	type CatalogDensity,
	DEFAULT_CATALOG_DENSITY,
	type SavedFilter,
} from '../../../entities/app'
import {
	type AppCategory,
	CATEGORY_ORDER,
	type CategoryDefinition,
	DEFAULT_CATEGORIES,
} from '../../../entities/category'
import type { Scenario } from '../../../entities/scenario'
import type { TrayPin } from '../../../entities/system'

export const PREFERENCES_KEY = 'kesvio.preferences.v1'

export const CURRENT_PREFERENCES_VERSION = 25

export const PREFERENCES_BACKUP_KEY = 'kesvio.preferences.v1.bak'

export interface LegacyCanonicalPreferences {
	favorite: string[]
	hidden: string[]
	promoted: string[]
	installer: string[]
	document: string[]
	categoryOverrides: Record<string, AppCategory>
}

export interface AppPreferencesV25 {
	version: typeof CURRENT_PREFERENCES_VERSION
	catalogDensity: CatalogDensity
	categories: CategoryDefinition[]
	categoryOrder: AppCategory[]
	favoriteAppIds: string[]
	favoriteAppIdentities: string[]
	collapsedCategories: AppCategory[]
	categoryOverrides: Record<string, AppCategory>
	categoryOverrideIdentities: Record<string, AppCategory>
	hiddenAppIds: string[]
	hiddenAppIdentities: string[]
	promotedAppIds: string[]
	promotedAppIdentities: string[]
	installerAppIds: string[]
	installerAppIdentities: string[]
	documentAppIds: string[]
	documentAppIdentities: string[]
	scenarios: Scenario[]
	favoriteScenarioIds: string[]
	trayPins: TrayPin[]
	firstSeenAt: Record<string, number>
	firstSeenVolumes: Record<string, string>
	savedFilters: SavedFilter[]
	appLaunchStats: AppLaunchStats
	launchHistorySince: number | null
	legacyCanonicalPreferences: LegacyCanonicalPreferences
	unknownFields?: Record<string, unknown>
}

export type PreferenceTransferResult =
	{ ok: true; warning?: string } | { ok: false; error: string }

export type PreferenceImportResult =
	| { ok: true; preferences: AppPreferencesV25; warning?: string }
	| { ok: false; error: string }

export const DEFAULT_PREFERENCES: AppPreferencesV25 = {
	version: CURRENT_PREFERENCES_VERSION,
	catalogDensity: DEFAULT_CATALOG_DENSITY,
	categories: DEFAULT_CATEGORIES.map(category => ({ ...category })),
	categoryOrder: [...CATEGORY_ORDER],
	favoriteAppIds: [],
	favoriteAppIdentities: [],
	collapsedCategories: [],
	categoryOverrides: {},
	categoryOverrideIdentities: {},
	hiddenAppIds: [],
	hiddenAppIdentities: [],
	promotedAppIds: [],
	promotedAppIdentities: [],
	installerAppIds: [],
	installerAppIdentities: [],
	documentAppIds: [],
	documentAppIdentities: [],
	scenarios: [],
	favoriteScenarioIds: [],
	trayPins: [],
	firstSeenAt: {},
	firstSeenVolumes: {},
	savedFilters: [],
	appLaunchStats: {},
	launchHistorySince: null,
	legacyCanonicalPreferences: {
		favorite: [],
		hidden: [],
		promoted: [],
		installer: [],
		document: [],
		categoryOverrides: {},
	},
}
