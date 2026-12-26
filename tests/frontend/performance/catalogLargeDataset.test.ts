import { describe, expect, it } from 'vitest'
import {
	createMarkLookup,
	filterAppsByQuery,
	filterVisibleApps,
	selectCategorizedApps,
} from '../../../src/app/store/selectors'
import type { AppInfo } from '../../../src/entities/app'
import { DEFAULT_PREFERENCES } from '../../../src/app/store/preferences'
import { reconcileMarks } from '../../../src/app/store/reconciliation'

function app(index: number): AppInfo {
	const category =
		index % 3 === 0
			? 'development'
			: index % 3 === 1
				? 'games'
				: 'utilities'
	return {
		id: `app-${index}`,
		name: `Sample App ${index}`,
		path: `C:\\Program Files\\Sample ${index}\\Sample.exe`,
		category,
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: index % 100 === 0 ? 'Large catalog marker' : null,
		version: null,
		publisher: index % 2 === 0 ? 'Sample Publisher' : null,
		installLocation: `C:\\Program Files\\Sample ${index}`,
		canUninstall: false,
	}
}

describe('large catalog selector behavior', () => {
	it('resolves migrated marks in catalog order with bounded identity reads', () => {
		let reads = 0
		const apps = Array.from({ length: 1000 }, (_, index) => ({
			...app(index),
			get preferenceIdentity() {
				reads++
				return 'key-' + index
			},
		}))
		const rekeys = new Map(
			apps.map((_, index) => ['old-' + index, 'key-' + index] as const),
		)
		const marks = reconcileMarks(
			{
				...DEFAULT_PREFERENCES,
				legacyCanonicalPreferences: {
					...DEFAULT_PREFERENCES.legacyCanonicalPreferences,
					favorite: [...rekeys.keys()].reverse(),
					categoryOverrides: { 'old-0': 'games' },
				},
			},
			apps,
			rekeys,
		)
		expect(marks?.favoriteAppIds).toEqual(apps.map(item => item.id))
		expect(marks?.favoriteAppIdentities[0]).toBe('key-999')
		expect(marks?.categoryOverrides).toEqual({ 'app-0': 'games' })
		expect(reads).toBeLessThan(12 * apps.length)
	})

	it('keeps ambiguous migrations unresolved and excludes isolated canonical matches', () => {
		const apps = [
			{
				...app(1),
				preferenceIdentity: 'shared',
				canonicalIdentity: 'canonical',
			},
			{ ...app(2), preferenceIdentity: 'shared' },
			{
				...app(3),
				isolatedPreferenceIdentity: 'private',
				canonicalIdentity: 'canonical',
			},
		]
		const rekeys = new Map([['old', 'shared']])
		const marks = reconcileMarks(
			{
				...DEFAULT_PREFERENCES,
				legacyCanonicalPreferences: {
					...DEFAULT_PREFERENCES.legacyCanonicalPreferences,
					favorite: ['old'],
					hidden: ['canonical'],
					categoryOverrides: { old: 'games' },
				},
			},
			apps,
			rekeys,
		)
		expect(marks?.favoriteAppIds).toEqual([])
		expect(marks?.hiddenAppIds).toEqual(['app-1', 'app-2'])
		expect(marks?.legacyCanonicalPreferences.favorite).toEqual(['old'])
		expect(marks?.legacyCanonicalPreferences.categoryOverrides).toEqual({
			old: 'games',
		})
		expect(reconcileMarks(marks!, apps, rekeys)).toBeNull()
	})

	it('filters a 10000 item catalog without changing result semantics', () => {
		const apps = Array.from({ length: 10000 }, (_, index) => app(index))
		const visible = filterVisibleApps(
			apps,
			'all',
			createMarkLookup(['app-1', 'app-9999'], []),
			createMarkLookup(['app-100', 'app-200'], []),
		)
		expect(visible).toHaveLength(9998)

		const searchMatches = filterAppsByQuery(visible, 'large marker')
		expect(searchMatches.map(item => item.id).slice(0, 3)).toEqual([
			'app-0',
			'app-100',
			'app-200',
		])
		expect(searchMatches).toHaveLength(100)
	})

	// Identity is what keeps memo(AppCard) effective while icon hydration streams in:
	// a patch event must not hand every card a new reference.
	it('preserves every record reference through a single-app patch', () => {
		const apps = Array.from({ length: 10000 }, (_, index) => app(index))
		const before = selectCategorizedApps({
			apps,
			categoryOverrides: {},
			categoryOverrideIdentities: {},
			promotedAppIds: [],
			promotedAppIdentities: [],
			installerAppIds: [],
			installerAppIdentities: [],
			documentAppIds: [],
			documentAppIdentities: [],
		})
		expect(before[0]).toBe(apps[0])

		const patched = apps.map(entry =>
			entry.id === 'app-500'
				? { ...entry, iconBase64: 'data:png' }
				: entry,
		)
		const after = selectCategorizedApps({
			apps: patched,
			categoryOverrides: {},
			categoryOverrideIdentities: {},
			promotedAppIds: [],
			promotedAppIdentities: [],
			installerAppIds: [],
			installerAppIdentities: [],
			documentAppIds: [],
			documentAppIdentities: [],
		})
		const changed = after.filter((entry, index) => entry !== before[index])
		expect(changed).toHaveLength(1)
		expect(changed[0].id).toBe('app-500')
	})
})
