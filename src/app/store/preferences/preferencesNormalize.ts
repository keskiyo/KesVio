import { normalizeLaunchStats } from '../../../entities/app'
import { normalizeTrayPins } from '../../../entities/system'
import {
	normalizeDefinitions,
	normalizeDensity,
	normalizeOverrideMap,
	normalizeSavedFilters,
	normalizeTimestampMap,
	normalizeVolumeMap,
	uniqueStrings,
} from './preferencesFields'
import { normalizeScenarios } from './preferencesScenarios'
import {
	type AppPreferencesV25,
	CURRENT_PREFERENCES_VERSION,
	DEFAULT_PREFERENCES,
	type LegacyCanonicalPreferences,
} from './preferencesSchema'

const KNOWN_PREFERENCE_FIELDS = new Set([
	'version',
	'catalogDensity',
	'categories',
	'categoryOrder',
	'favoriteAppIds',
	'favoriteAppIdentities',
	'collapsedCategories',
	'categoryOverrides',
	'categoryOverrideIdentities',
	'hiddenAppIds',
	'hiddenAppIdentities',
	'promotedAppIds',
	'promotedAppIdentities',
	'installerAppIds',
	'installerAppIdentities',
	'documentAppIds',
	'documentAppIdentities',
	'scenarios',
	'favoriteScenarioIds',
	'trayPins',
	'firstSeenAt',
	'firstSeenVolumes',
	'savedFilters',
	'appLaunchStats',
	'launchHistorySince',
	'legacyCanonicalPreferences',
])

function normalizeMoment(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value > 0
		? value
		: null
}

function readLegacy(
	raw: Record<string, unknown>,
	hasDurableIdentities: boolean,
	hasInstallerMarks: boolean,
	hasDocumentMarks: boolean,
	known: Set<string>,
): LegacyCanonicalPreferences {
	const stored =
		hasDurableIdentities &&
		raw.legacyCanonicalPreferences &&
		typeof raw.legacyCanonicalPreferences === 'object' &&
		!Array.isArray(raw.legacyCanonicalPreferences)
			? (raw.legacyCanonicalPreferences as Record<string, unknown>)
			: {}
	return {
		favorite: uniqueStrings(
			hasDurableIdentities ? stored.favorite : raw.favoriteAppIdentities,
		),
		hidden: uniqueStrings(
			hasDurableIdentities ? stored.hidden : raw.hiddenAppIdentities,
		),
		promoted: uniqueStrings(
			hasDurableIdentities ? stored.promoted : raw.promotedAppIdentities,
		),
		installer: uniqueStrings(hasInstallerMarks ? stored.installer : []),
		document: uniqueStrings(hasDocumentMarks ? stored.document : []),
		categoryOverrides: normalizeOverrideMap(
			hasDurableIdentities
				? stored.categoryOverrides
				: raw.categoryOverrideIdentities,
			known,
		),
	}
}

export function normalizePreferences(value: unknown): AppPreferencesV25 {
	if (!value || typeof value !== 'object')
		return structuredClone(DEFAULT_PREFERENCES)
	const raw = value as Record<string, unknown>
	const version = typeof raw.version === 'number' ? raw.version : 0
	const keepsStoredAccents = version >= 17
	const categories = normalizeDefinitions(raw.categories, keepsStoredAccents)
	const known = new Set(categories.map(category => category.id))
	const savedOrder = uniqueStrings(raw.categoryOrder).filter(id =>
		known.has(id),
	)
	const categoryOrder = [
		...savedOrder,
		...categories
			.map(category => category.id)
			.filter(id => !savedOrder.includes(id)),
	]
	const hasDurableIdentities = version >= 7
	const hasInstallerMarks = version >= 9
	const hasDocumentMarks = version >= 16
	const hasFirstSeen = version >= 10
	const hasScenarios = version >= 11
	const hasSavedFilters = version >= 20
	const hasFirstSeenVolumes = version >= 23
	const hasLaunchHistory = version >= 24
	const scenarios = hasScenarios ? normalizeScenarios(raw.scenarios) : []
	const firstSeenAt = hasFirstSeen
		? normalizeTimestampMap(raw.firstSeenAt)
		: {}
	const unknownFields = Object.fromEntries(
		Object.entries(raw).filter(
			([key]) => !KNOWN_PREFERENCE_FIELDS.has(key),
		),
	)
	return {
		version: CURRENT_PREFERENCES_VERSION,
		catalogDensity: normalizeDensity(raw.catalogDensity),
		categories,
		categoryOrder,
		favoriteAppIds: uniqueStrings(raw.favoriteAppIds),
		favoriteAppIdentities: hasDurableIdentities
			? uniqueStrings(raw.favoriteAppIdentities)
			: [],
		collapsedCategories: uniqueStrings(raw.collapsedCategories).filter(id =>
			known.has(id),
		),
		categoryOverrides: normalizeOverrideMap(raw.categoryOverrides, known),
		categoryOverrideIdentities: hasDurableIdentities
			? normalizeOverrideMap(raw.categoryOverrideIdentities, known)
			: {},
		hiddenAppIds: uniqueStrings(raw.hiddenAppIds),
		hiddenAppIdentities: hasDurableIdentities
			? uniqueStrings(raw.hiddenAppIdentities)
			: [],
		promotedAppIds: uniqueStrings(raw.promotedAppIds),
		promotedAppIdentities: hasDurableIdentities
			? uniqueStrings(raw.promotedAppIdentities)
			: [],
		installerAppIds: hasInstallerMarks
			? uniqueStrings(raw.installerAppIds)
			: [],
		installerAppIdentities: hasInstallerMarks
			? uniqueStrings(raw.installerAppIdentities)
			: [],
		documentAppIds: hasDocumentMarks
			? uniqueStrings(raw.documentAppIds)
			: [],
		documentAppIdentities: hasDocumentMarks
			? uniqueStrings(raw.documentAppIdentities)
			: [],
		scenarios,
		favoriteScenarioIds: uniqueStrings(raw.favoriteScenarioIds).filter(id =>
			scenarios.some(scenario => scenario.id === id),
		),
		trayPins: version >= 25 ? normalizeTrayPins(raw.trayPins) : [],
		firstSeenAt,
		firstSeenVolumes: hasFirstSeenVolumes
			? normalizeVolumeMap(raw.firstSeenVolumes, firstSeenAt)
			: {},
		savedFilters: hasSavedFilters
			? normalizeSavedFilters(raw.savedFilters)
			: [],
		appLaunchStats: hasLaunchHistory
			? normalizeLaunchStats(raw.appLaunchStats)
			: {},
		launchHistorySince: hasLaunchHistory
			? normalizeMoment(raw.launchHistorySince)
			: null,
		legacyCanonicalPreferences: readLegacy(
			raw,
			hasDurableIdentities,
			hasInstallerMarks,
			hasDocumentMarks,
			known,
		),
		...(Object.keys(unknownFields).length > 0 ? { unknownFields } : {}),
	}
}
