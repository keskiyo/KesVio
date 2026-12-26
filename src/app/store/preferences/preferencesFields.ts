import {
	CATALOG_DENSITIES,
	type CatalogDensity,
	DEFAULT_CATALOG_DENSITY,
	MAX_SAVED_FILTERS,
	normalizeSavedFilter,
	type SavedFilter,
} from '../../../entities/app'
import {
	type AppCategory,
	type CategoryDefinition,
	DEFAULT_CATEGORIES,
	isCustomCategoryAccent,
	isDriveCategoryId,
	stableCustomCategoryAccent,
} from '../../../entities/category'

export function normalizeDensity(value: unknown): CatalogDensity {
	return CATALOG_DENSITIES.includes(value as CatalogDensity)
		? (value as CatalogDensity)
		: DEFAULT_CATALOG_DENSITY
}

export function uniqueStrings(value: unknown): string[] {
	return Array.isArray(value)
		? [
				...new Set(
					value.filter(
						(item): item is string =>
							typeof item === 'string' && item.trim().length > 0,
					),
				),
			]
		: []
}

export function normalizeOverrideMap(
	value: unknown,
	known: Set<string>,
): Record<string, AppCategory> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
	return Object.fromEntries(
		Object.entries(value as Record<string, unknown>).filter(
			([key, category]) =>
				key.trim() &&
				typeof category === 'string' &&
				known.has(category),
		),
	) as Record<string, AppCategory>
}

export function hasDuplicateCategoryIds(raw: unknown): boolean {
	if (!Array.isArray(raw)) return false
	const ids = new Set<string>()
	for (const item of raw) {
		if (!item || typeof item !== 'object') continue
		const id = (item as { id?: unknown }).id
		if (typeof id !== 'string' || !id.trim()) continue
		if (ids.has(id.trim())) return true
		ids.add(id.trim())
	}
	return false
}

export function normalizeDefinitions(
	value: unknown,
	keepsStoredAccents = true,
): CategoryDefinition[] {
	const saved = Array.isArray(value) ? value : []
	const labels = new Set<string>()
	const categories = DEFAULT_CATEGORIES.map(category => {
		const match = saved.find(
			item =>
				item &&
				typeof item === 'object' &&
				(item as { id?: unknown }).id === category.id,
		) as { label?: unknown } | undefined
		const label =
			typeof match?.label === 'string' && match.label.trim()
				? match.label.trim()
				: category.label
		labels.add(label.toLocaleLowerCase())
		return { ...category, label }
	})
	const ids = new Set(categories.map(category => category.id))
	for (const item of saved) {
		if (!item || typeof item !== 'object') continue
		const raw = item as Record<string, unknown>
		const id = typeof raw.id === 'string' ? raw.id.trim() : ''
		const label = typeof raw.label === 'string' ? raw.label.trim() : ''
		if (
			(!id.startsWith('custom:') && !isDriveCategoryId(id)) ||
			!label ||
			ids.has(id) ||
			labels.has(label.toLocaleLowerCase())
		)
			continue
		categories.push({
			id,
			label,
			builtIn: false,
			accent:
				keepsStoredAccents && isCustomCategoryAccent(raw.accent)
					? raw.accent
					: stableCustomCategoryAccent(id),
		})
		labels.add(label.toLocaleLowerCase())
		ids.add(id)
	}
	return categories
}

export function normalizeSavedFilters(value: unknown): SavedFilter[] {
	if (!Array.isArray(value)) return []
	const seen = new Set<string>()
	const filters: SavedFilter[] = []
	for (const item of value) {
		const filter = normalizeSavedFilter(item)
		if (!filter || seen.has(filter.id)) continue
		seen.add(filter.id)
		filters.push(filter)
		if (filters.length === MAX_SAVED_FILTERS) break
	}
	return filters
}

const MAX_VOLUME_ID_LENGTH = 64

export function normalizeVolumeMap(
	value: unknown,
	stamped: Record<string, number>,
): Record<string, string> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
	return Object.fromEntries(
		Object.entries(value as Record<string, unknown>).filter(
			([identity, volume]) =>
				identity in stamped &&
				typeof volume === 'string' &&
				volume.trim().length > 0 &&
				volume.length <= MAX_VOLUME_ID_LENGTH,
		),
	) as Record<string, string>
}

export function normalizeTimestampMap(value: unknown): Record<string, number> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
	return Object.fromEntries(
		Object.entries(value as Record<string, unknown>).filter(
			([key, at]) =>
				key.trim() &&
				typeof at === 'number' &&
				Number.isFinite(at) &&
				at > 0,
		),
	) as Record<string, number>
}
