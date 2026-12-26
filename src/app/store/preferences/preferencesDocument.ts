import {
	CATALOG_DENSITIES,
	EMPTY_CRITERIA,
	normalizeLaunchStats,
	normalizeSavedFilter,
	type CatalogDensity,
} from '../../../entities/app'
import { normalizeScenarioAppSnapshot } from '../../../entities/scenario'
import { normalizeTrayPins } from '../../../entities/system'
import { normalizeScenarios } from './preferencesScenarios'
import {
	CURRENT_PREFERENCES_VERSION,
	DEFAULT_PREFERENCES,
} from './preferencesSchema'

function isRecord(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isText(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0
}

function isMoment(value: unknown): boolean {
	return (
		value === null ||
		(typeof value === 'number' && Number.isFinite(value) && value > 0)
	)
}

function isStringList(value: unknown): boolean {
	return Array.isArray(value) && value.every(isText)
}

function isMap(value: unknown, valid: (entry: unknown) => boolean): boolean {
	return (
		isRecord(value) &&
		Object.entries(value).every(
			([key, entry]) => isText(key) && valid(entry),
		)
	)
}

function matchesShape(value: unknown, fallback: unknown): boolean {
	if (Array.isArray(fallback)) return Array.isArray(value)
	if (fallback === null) return isMoment(value)
	if (isRecord(fallback)) return isRecord(value)
	return typeof value === typeof fallback
}

function validCategory(value: unknown): boolean {
	return (
		isRecord(value) &&
		isText(value.id) &&
		isText(value.label) &&
		(!('builtIn' in value) || typeof value.builtIn === 'boolean') &&
		(!('accent' in value) || isText(value.accent))
	)
}

function validScenario(value: unknown): boolean {
	return (
		isRecord(value) &&
		normalizeScenarios([value]).length === 1 &&
		['launchIdentities', 'closeIdentities'].every(
			key => !(key in value) || isStringList(value[key]),
		) &&
		['createdAt', 'lastRunAt'].every(
			key => !(key in value) || isMoment(value[key]),
		) &&
		['launchAppSnapshots', 'closeAppSnapshots'].every(
			key =>
				!(key in value) ||
				isMap(
					value[key],
					entry => !!normalizeScenarioAppSnapshot(entry),
				),
		) &&
		(!('forceClose' in value) || typeof value.forceClose === 'boolean') &&
		(!('triggerVolumeId' in value) || isText(value.triggerVolumeId))
	)
}

function validFilter(value: unknown): boolean {
	return (
		isRecord(value) &&
		!!normalizeSavedFilter(value) &&
		(!('criteria' in value) ||
			(isRecord(value.criteria) &&
				Object.entries(EMPTY_CRITERIA).every(([key, fallback]) => {
					const criteria = value.criteria as Record<string, unknown>
					return (
						!(key in criteria) ||
						(Array.isArray(fallback)
							? isStringList(criteria[key])
							: isMoment(criteria[key]))
					)
				})))
	)
}

function validCurrentField(
	key: string,
	value: unknown,
	fallback: unknown,
): boolean {
	if (!matchesShape(value, fallback)) return false
	switch (key) {
		case 'catalogDensity':
			return CATALOG_DENSITIES.includes(value as CatalogDensity)
		case 'categories':
			return Array.isArray(value) && value.every(validCategory)
		case 'scenarios':
			return Array.isArray(value) && value.every(validScenario)
		case 'savedFilters':
			return Array.isArray(value) && value.every(validFilter)
		case 'trayPins':
			return (
				Array.isArray(value) &&
				value.every(entry => normalizeTrayPins([entry]).length === 1)
			)
		case 'appLaunchStats':
			return (
				isRecord(value) &&
				Object.entries(value).every(
					([id, entry]) =>
						Object.keys(normalizeLaunchStats({ [id]: entry }))
							.length === 1,
				)
			)
		case 'firstSeenAt':
			return isMap(
				value,
				entry => typeof entry === 'number' && isMoment(entry),
			)
		case 'legacyCanonicalPreferences':
			return (
				isRecord(value) &&
				Object.entries(
					DEFAULT_PREFERENCES.legacyCanonicalPreferences,
				).every(
					([field, initial]) =>
						!(field in value) ||
						(Array.isArray(initial)
							? isStringList(value[field])
							: isMap(value[field], isText)),
				)
			)
		default:
			if (Array.isArray(fallback)) return isStringList(value)
			if (isRecord(fallback)) return isMap(value, isText)
			return true
	}
}

export function parseStoredPreferences(
	source: string,
): Record<string, unknown> | null {
	try {
		const value: unknown = JSON.parse(source)
		if (!isRecord(value)) return null
		if ('version' in value) {
			if (
				typeof value.version !== 'number' ||
				!Number.isSafeInteger(value.version) ||
				value.version < 1
			)
				return null
			if (value.version > CURRENT_PREFERENCES_VERSION) return value
		}
		const fields = Object.entries(DEFAULT_PREFERENCES).filter(
			([key]) => key !== 'version' && key in value,
		)
		if (value.version === CURRENT_PREFERENCES_VERSION)
			return fields.length &&
				fields.every(([key, fallback]) =>
					validCurrentField(key, value[key], fallback),
				)
				? value
				: null
		return fields.some(([key, fallback]) =>
			matchesShape(value[key], fallback),
		)
			? value
			: null
	} catch {
		return null
	}
}
