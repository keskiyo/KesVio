import { describe, expect, it, vi } from 'vitest'
import {
	DEFAULT_PREFERENCES,
	PREFERENCES_BACKUP_KEY,
	PREFERENCES_KEY,
	normalizePreferences,
	parsePreferenceImport,
	readPreferences,
	serializePreferences,
	savePreferences,
} from '../../../../src/app/store/preferences'
import { stableCustomCategoryAccent } from '../../../../src/entities/category/lib/categoryAccents'
import { CATEGORY_ORDER } from '../../../../src/entities/category'

describe('preferences', () => {
	// Every supported version upgrades to the current one. Each field is read only from the
	// version that introduced it, so the table pins each gate from both sides, including the
	// versions (3, 13, 16) that had no dedicated upgrade test before.
	it.each(Array.from({ length: 25 }, (_, index) => index + 1))(
		'upgrades a version %i document to the current schema',
		version => {
			const upgraded = normalizePreferences({
				version,
				favoriteAppIds: ['editor'],
				favoriteAppIdentities: ['identity:editor'],
				hiddenAppIds: ['updater'],
				installerAppIds: ['setup'],
				documentAppIds: ['manual'],
				firstSeenAt: { 'identity:editor': 1_700_000_000_000 },
				firstSeenVolumes: { 'identity:editor': '1a2b3c4d' },
				appLaunchStats: {
					'identity:editor': {
						count: 4,
						lastLaunchedAt: 1_700_000_500_000,
					},
				},
				launchHistorySince: 1_700_000_000_000,
				futureField: 'kept',
			})

			expect(upgraded.version).toBe(25)
			expect(upgraded.appLaunchStats).toEqual(
				version >= 24
					? {
							'identity:editor': {
								count: 4,
								lastLaunchedAt: 1_700_000_500_000,
							},
						}
					: {},
			)
			expect(upgraded.launchHistorySince).toBe(
				version >= 24 ? 1_700_000_000_000 : null,
			)
			expect(upgraded.firstSeenVolumes).toEqual(
				version >= 23 ? { 'identity:editor': '1a2b3c4d' } : {},
			)
			expect(upgraded.favoriteAppIds).toEqual(['editor'])
			expect(upgraded.hiddenAppIds).toEqual(['updater'])
			expect(upgraded.favoriteAppIdentities).toEqual(
				version >= 7 ? ['identity:editor'] : [],
			)
			expect(upgraded.installerAppIds).toEqual(
				version >= 9 ? ['setup'] : [],
			)
			expect(upgraded.documentAppIds).toEqual(
				version >= 16 ? ['manual'] : [],
			)
			expect(upgraded.firstSeenAt).toEqual(
				version >= 10 ? { 'identity:editor': 1_700_000_000_000 } : {},
			)
			expect(upgraded.unknownFields?.futureField).toBe('kept')
		},
	)

	it('upgrades v21 preserving legacy close behavior and roundtrips explicit graceful policy', () => {
		const scenario = {
			id: 'work',
			name: 'Work',
			launchIdentities: [],
			closeIdentities: ['editor'],
		}
		const legacy = normalizePreferences({
			version: 21,
			scenarios: [scenario],
			extra: 'kept',
		})
		expect(legacy.version).toBe(25)
		expect(legacy.scenarios[0].forceClose ?? true).toBe(true)
		expect(legacy.unknownFields?.extra).toBe('kept')
		const graceful = normalizePreferences({
			version: 24,
			scenarios: [{ ...scenario, forceClose: false }],
		})
		expect(
			parsePreferenceImport(serializePreferences(graceful)),
		).toMatchObject({
			ok: true,
			preferences: { scenarios: [{ forceClose: false }] },
		})
		expect(
			normalizePreferences({
				version: 24,
				scenarios: [{ ...scenario, forceClose: 'yes' }],
			}).scenarios[0].forceClose,
		).toBe(false)
	})
	it('carries launch history through a backup and drops malformed entries', () => {
		const document = normalizePreferences({
			version: 24,
			appLaunchStats: {
				code: { count: 3, lastLaunchedAt: 1_700_000_000_000 },
				broken: { count: -1, lastLaunchedAt: 1 },
			},
			launchHistorySince: 'yesterday',
		})

		expect(document.appLaunchStats).toEqual({
			code: { count: 3, lastLaunchedAt: 1_700_000_000_000 },
		})
		expect(document.launchHistorySince).toBeNull()
		expect(
			parsePreferenceImport(serializePreferences(document)),
		).toMatchObject({
			ok: true,
			preferences: {
				appLaunchStats: {
					code: { count: 3, lastLaunchedAt: 1_700_000_000_000 },
				},
			},
		})
	})

	it('accepts a normalized backup document and preserves unknown fields', () => {
		expect(
			parsePreferenceImport(
				JSON.stringify({
					version: 14,
					favoriteAppIds: ['code'],
					futurePreference: { density: 'compact' },
				}),
			),
		).toMatchObject({
			ok: true,
			preferences: {
				favoriteAppIds: ['code'],
				unknownFields: { futurePreference: { density: 'compact' } },
			},
		})
	})

	it('rejects malformed and newer backup documents', () => {
		expect(parsePreferenceImport('{')).toEqual({
			ok: false,
			error: 'The selected file is not a KesVio backup.',
		})
		expect(parsePreferenceImport(JSON.stringify({}))).toEqual({
			ok: false,
			error: 'The selected file is not a KesVio backup.',
		})
		expect(parsePreferenceImport(JSON.stringify({ version: 26 }))).toEqual({
			ok: false,
			error: 'This backup was created by a newer version of KesVio.',
		})
	})

	it('normalizes scenario snapshots for matching identities only', () => {
		const normalized = normalizePreferences({
			version: 14,
			scenarios: [
				{
					id: 'scenario-work',
					name: 'Work',
					launchIdentities: ['app:chat'],
					closeIdentities: ['app:music'],
					launchAppSnapshots: {
						'app:chat': {
							name: ' ChatGPT ',
							iconBase64: 'data:image/png;base64,AAAA',
						},
						'orphan:app': {
							name: 'Orphan',
							iconBase64: 'data:image/png;base64,AAAA',
						},
					},
					closeAppSnapshots: {
						'app:music': {
							name: 'Music',
							iconBase64: `data:image/png;base64,${'A'.repeat(32_769)}`,
						},
					},
				},
			],
		})

		expect(normalized.scenarios[0]).toMatchObject({
			launchAppSnapshots: {
				'app:chat': {
					name: 'ChatGPT',
					iconBase64: 'data:image/png;base64,AAAA',
				},
			},
			closeAppSnapshots: {
				'app:music': { name: 'Music', iconBase64: null },
			},
		})
	})

	it('defaults legacy scenarios to empty snapshot maps', () => {
		const normalized = normalizePreferences({
			version: 14,
			scenarios: [
				{
					id: 'scenario-legacy',
					name: 'Legacy',
					launchIdentities: ['app:chat'],
					closeIdentities: [],
				},
			],
		})

		expect(normalized.scenarios[0]).toMatchObject({
			launchAppSnapshots: {},
			closeAppSnapshots: {},
		})
	})

	it('uses complete defaults', () => {
		expect(DEFAULT_PREFERENCES).toMatchObject({
			version: 25,
			catalogDensity: 'compact',
			favoriteScenarioIds: [],
			categoryOrder: CATEGORY_ORDER,
			favoriteAppIds: [],
			collapsedCategories: [],
			categoryOverrides: {},
			categoryOverrideIdentities: {},
			hiddenAppIds: [],
			promotedAppIds: [],
			promotedAppIdentities: [],
		})
		expect(DEFAULT_PREFERENCES.categories).toHaveLength(
			CATEGORY_ORDER.length,
		)
	})

	it('appends the reserved Installers & Docs category to saved preferences', () => {
		const normalized = normalizePreferences({
			version: 8,
			categories: [{ id: 'games', label: 'Games', builtIn: true }],
			categoryOrder: ['games'],
		})

		expect(normalized.categories).toContainEqual({
			id: 'installers_docs',
			label: 'Installers & Docs',
			builtIn: true,
		})
		expect(normalized.categoryOrder).toContain('installers_docs')
	})

	// Eight accents repeated visibly once a user had more than a handful of categories. The palette
	// is wider now, and a document written before it keeps no accent of its own so every category is
	// redealt across the whole range; a document already on the wide palette keeps what it has.
	it('redeals accents stored before the palette widened', () => {
		const migrated = normalizePreferences({
			version: 7,
			categories: [
				{ id: 'custom:work', label: 'Work', builtIn: false },
				{
					id: 'custom:personal',
					label: 'Personal',
					builtIn: false,
					accent: 'red',
				},
			],
			favoriteAppIdentities: ['identity:codex'],
		})

		expect(migrated).toMatchObject({
			version: 25,
			favoriteAppIdentities: ['identity:codex'],
		})
		expect(migrated.categories).toContainEqual(
			expect.objectContaining({
				id: 'custom:work',
				accent: stableCustomCategoryAccent('custom:work'),
			}),
		)
		expect(migrated.categories).toContainEqual(
			expect.objectContaining({
				id: 'custom:personal',
				accent: stableCustomCategoryAccent('custom:personal'),
			}),
		)
	})

	it('keeps an accent chosen on the wide palette', () => {
		const normalized = normalizePreferences({
			version: 17,
			categories: [
				{
					id: 'custom:personal',
					label: 'Personal',
					builtIn: false,
					accent: 'red',
				},
			],
		})

		expect(normalized.categories).toContainEqual(
			expect.objectContaining({ id: 'custom:personal', accent: 'red' }),
		)
	})

	it('keeps a renamed drive category after preferences reload', () => {
		const normalized = normalizePreferences({
			version: 19,
			categories: [
				{
					id: 'drive:f',
					label: 'Rescue tools',
					builtIn: false,
					accent: 'red',
				},
			],
			categoryOrder: ['drive:f'],
		})

		expect(normalized.categories).toContainEqual(
			expect.objectContaining({
				id: 'drive:f',
				label: 'Rescue tools',
				accent: 'red',
			}),
		)
		expect(normalized.categoryOrder[0]).toBe('drive:f')
	})

	it('keeps a volume-keyed drive category and drops an id that is neither a letter nor a volume', () => {
		const normalized = normalizePreferences({
			version: 24,
			categories: [
				{
					id: 'drive:1a2b3c4d',
					label: 'Rescue tools',
					builtIn: false,
					accent: 'red',
				},
				{ id: 'drive:not-a-volume', label: 'Stray', builtIn: false },
			],
			categoryOrder: ['drive:1a2b3c4d', 'drive:not-a-volume'],
		})

		expect(normalized.categories).toContainEqual(
			expect.objectContaining({
				id: 'drive:1a2b3c4d',
				label: 'Rescue tools',
				accent: 'red',
			}),
		)
		expect(normalized.categories.map(entry => entry.id)).not.toContain(
			'drive:not-a-volume',
		)
		expect(normalized.categoryOrder).toContain('drive:1a2b3c4d')
		expect(normalized.categoryOrder).not.toContain('drive:not-a-volume')
	})

	it('upgrades a v17 document to the current schema with the default density and no data loss', () => {
		const upgraded = normalizePreferences({
			version: 17,
			favoriteAppIds: ['code'],
			hiddenAppIds: ['installer'],
			firstSeenAt: { code: 1 },
		})

		expect(upgraded).toMatchObject({
			version: 25,
			catalogDensity: 'compact',
			favoriteAppIds: ['code'],
			hiddenAppIds: ['installer'],
			firstSeenAt: { code: 1 },
		})
	})

	it('keeps a stored density and falls back on an unusable one', () => {
		expect(
			normalizePreferences({ version: 18, catalogDensity: 'dense' })
				.catalogDensity,
		).toBe('dense')
		expect(
			normalizePreferences({ version: 18, catalogDensity: 'huge' })
				.catalogDensity,
		).toBe('compact')
		expect(
			normalizePreferences({ version: 18, catalogDensity: 7 })
				.catalogDensity,
		).toBe('compact')
	})

	it('keeps a stored comfortable density on every supported version', () => {
		for (const version of [1, 7, 9, 10, 11, 16, 17, 18, 19]) {
			expect(
				normalizePreferences({ version, catalogDensity: 'comfortable' })
					.catalogDensity,
			).toBe('comfortable')
		}
	})

	it('round-trips the density through a write and read', () => {
		const values = new Map<string, string>()
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void values.set(key, value),
		} as unknown as Storage

		expect(
			savePreferences(storage, {
				...DEFAULT_PREFERENCES,
				catalogDensity: 'compact',
			}).ok,
		).toBe(true)

		expect(readPreferences(storage).catalogDensity).toBe('compact')
		expect(
			JSON.parse(values.get(PREFERENCES_KEY) ?? '{}').catalogDensity,
		).toBe('compact')
	})

	it('migrates v1 preferences to v2', () => {
		expect(
			normalizePreferences({
				version: 1,
				categoryOrder: ['games'],
				favoriteAppIds: ['codex'],
				collapsedCategories: ['other'],
			}),
		).toMatchObject({
			version: 25,
			favoriteAppIds: ['codex'],
			collapsedCategories: ['other'],
			categoryOverrides: {},
			hiddenAppIds: [],
			promotedAppIds: [],
			promotedAppIdentities: [],
		})
	})

	it('upgrades v4 and retains unknown root fields for the next write', () => {
		const normalized = normalizePreferences({
			version: 5,
			favoriteAppIds: ['code'],
			experimentalLayout: { density: 'compact' },
		})

		expect(normalized).toMatchObject({
			version: 25,
			favoriteAppIds: ['code'],
			unknownFields: {
				experimentalLayout: { density: 'compact' },
			},
		})
	})

	it('writes retained unknown fields back at the document root', () => {
		const values = new Map<string, string>([
			[
				PREFERENCES_KEY,
				JSON.stringify({
					version: 4,
					favoriteAppIds: ['code'],
					experimentalLayout: { density: 'compact' },
				}),
			],
		])
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void values.set(key, value),
		} as unknown as Storage

		const preferences = readPreferences(storage)
		expect(
			savePreferences(storage, {
				...preferences,
				favoriteAppIds: ['code', 'editor'],
			}).ok,
		).toBe(true)

		expect(JSON.parse(values.get(PREFERENCES_KEY) ?? '{}')).toMatchObject({
			version: 25,
			favoriteAppIds: ['code', 'editor'],
			experimentalLayout: { density: 'compact' },
		})
		expect(
			JSON.parse(values.get(PREFERENCES_KEY) ?? '{}'),
		).not.toHaveProperty('unknownFields')
	})

	it('keeps only valid category overrides', () => {
		expect(
			normalizePreferences({
				version: 2,
				categoryOverrides: {
					codex: 'ai',
					wow: 'games',
					broken: 'missing',
					'': 'games',
				},
			}).categoryOverrides,
		).toEqual({ codex: 'ai', wow: 'games' })
	})

	it('migrates a v5 document by defaulting the durable override identity map', () => {
		const normalized = normalizePreferences({
			version: 5,
			categoryOverrides: { codex: 'ai' },
		})
		// The id-keyed map is preserved (the store folds it into identities on the next catalog
		// load); the new identity map defaults to empty so nothing is lost on upgrade.
		expect(normalized.version).toBe(25)
		expect(normalized.categoryOverrides).toEqual({ codex: 'ai' })
		expect(normalized.categoryOverrideIdentities).toEqual({})
	})

	it('quarantines v6 canonical identities for collision-safe catalog reconciliation', () => {
		const normalized = normalizePreferences({
			version: 6,
			favoriteAppIds: ['cmd-shortcut'],
			favoriteAppIdentities: ['product:command-prompt'],
			hiddenAppIds: ['cmd-shortcut'],
			hiddenAppIdentities: ['product:command-prompt'],
			promotedAppIds: ['cmd-shortcut'],
			promotedAppIdentities: ['product:command-prompt'],
			categoryOverrides: { 'cmd-shortcut': 'utilities' },
			categoryOverrideIdentities: {
				'product:command-prompt': 'utilities',
			},
		})

		expect(normalized).toMatchObject({
			version: 25,
			favoriteAppIds: ['cmd-shortcut'],
			favoriteAppIdentities: [],
			hiddenAppIds: ['cmd-shortcut'],
			hiddenAppIdentities: [],
			promotedAppIds: ['cmd-shortcut'],
			promotedAppIdentities: [],
			categoryOverrides: { 'cmd-shortcut': 'utilities' },
			categoryOverrideIdentities: {},
			legacyCanonicalPreferences: {
				favorite: ['product:command-prompt'],
				hidden: ['product:command-prompt'],
				promoted: ['product:command-prompt'],
				categoryOverrides: {
					'product:command-prompt': 'utilities',
				},
			},
		})
	})

	it('keeps v7 card preference identities out of the legacy quarantine', () => {
		const normalized = normalizePreferences({
			version: 8,
			favoriteAppIdentities: ['preference:cmd-shortcut'],
			legacyCanonicalPreferences: {
				favorite: ['product:unresolved'],
			},
		})

		expect(normalized.favoriteAppIdentities).toEqual([
			'preference:cmd-shortcut',
		])
		expect(normalized.legacyCanonicalPreferences.favorite).toEqual([
			'product:unresolved',
		])
	})

	it('upgrades a v8 document to empty manual installer marks without touching the rest', () => {
		const normalized = normalizePreferences({
			version: 8,
			favoriteAppIds: ['code'],
			favoriteAppIdentities: ['preference:code'],
			hiddenAppIdentities: ['preference:helper'],
			promotedAppIdentities: ['preference:tool'],
			categoryOverrideIdentities: { 'preference:code': 'utilities' },
		})

		// v8 could not carry the marks, so the upgrade must default them rather than invent any,
		// and every field the older document did carry has to survive untouched.
		expect(normalized.version).toBe(25)
		expect(normalized.installerAppIds).toEqual([])
		expect(normalized.installerAppIdentities).toEqual([])
		expect(normalized.legacyCanonicalPreferences.installer).toEqual([])
		expect(normalized.favoriteAppIdentities).toEqual(['preference:code'])
		expect(normalized.hiddenAppIdentities).toEqual(['preference:helper'])
		expect(normalized.promotedAppIdentities).toEqual(['preference:tool'])
		expect(normalized.categoryOverrideIdentities).toEqual({
			'preference:code': 'utilities',
		})
	})

	it('reads back the manual installer marks a v9 document carries', () => {
		const normalized = normalizePreferences({
			version: 9,
			installerAppIds: ['setup', 'setup', '', 42],
			installerAppIdentities: ['preference:setup'],
			legacyCanonicalPreferences: { installer: ['product:unresolved'] },
		})

		expect(normalized.installerAppIds).toEqual(['setup'])
		expect(normalized.installerAppIdentities).toEqual(['preference:setup'])
		expect(normalized.legacyCanonicalPreferences.installer).toEqual([
			'product:unresolved',
		])
	})

	it('upgrades a v9 document to empty first-seen stamps', () => {
		const normalized = normalizePreferences({
			version: 9,
			installerAppIdentities: ['preference:setup'],
			firstSeenAt: { 'preference:setup': 1 },
		})

		// v9 could not carry stamps, so a value under that key is not ours to trust; the store
		// refills the map from the next catalog load.
		expect(normalized.version).toBe(25)
		expect(normalized.firstSeenAt).toEqual({})
		expect(normalized.installerAppIdentities).toEqual(['preference:setup'])
	})

	it('keeps only usable first-seen stamps from a v10 document', () => {
		const normalized = normalizePreferences({
			version: 10,
			firstSeenAt: {
				'preference:code': 1700000000000,
				'preference:broken': 'yesterday',
				'preference:zero': 0,
				'preference:infinite': Number.POSITIVE_INFINITY,
				'': 1700000000000,
			},
		})

		expect(normalized.firstSeenAt).toEqual({
			'preference:code': 1700000000000,
		})
	})

	it('upgrades a v10 document to no scenarios and keeps its stamps', () => {
		const normalized = normalizePreferences({
			version: 10,
			firstSeenAt: { 'preference:code': 1700000000000 },
			scenarios: [{ id: 's1', name: 'Work', launchIdentities: ['x'] }],
		})

		// v10 could not carry scenarios, so a value under that key is not ours to trust.
		expect(normalized.version).toBe(25)
		expect(normalized.scenarios).toEqual([])
		expect(normalized.firstSeenAt).toEqual({
			'preference:code': 1700000000000,
		})
	})

	it('keeps only scenarios a stored document can act on', () => {
		const normalized = normalizePreferences({
			version: 12,
			scenarios: [
				{
					id: 'work',
					name: '  Work  ',
					launchIdentities: ['a', 'a', '', 42, 'b'],
					closeIdentities: ['c'],
					createdAt: 1700000000000,
				},
				// A duplicate id would make rename and delete ambiguous.
				{ id: 'work', name: 'Work again', launchIdentities: [] },
				{ id: '', name: 'No id' },
				{ id: 'unnamed', name: '   ' },
				'not an object',
			],
		})

		expect(normalized.scenarios).toEqual([
			{
				id: 'work',
				name: 'Work',
				launchIdentities: ['a', 'b'],
				closeIdentities: ['c'],
				launchAppSnapshots: {},
				closeAppSnapshots: {},
				createdAt: 1700000000000,
				lastRunAt: null,
			},
		])
	})

	// v11 stored scenarios without a creation date. Stamping them during the migration would
	// claim they were made today, so they stay undated and the row simply omits it.
	it('upgrades a v11 scenario to an undated one and keeps the rest of it', () => {
		const normalized = normalizePreferences({
			version: 11,
			scenarios: [
				{
					id: 'work',
					name: 'Work',
					launchIdentities: ['a'],
					closeIdentities: ['b'],
				},
			],
		})

		expect(normalized.version).toBe(25)
		expect(normalized.scenarios).toEqual([
			{
				id: 'work',
				name: 'Work',
				launchIdentities: ['a'],
				closeIdentities: ['b'],
				launchAppSnapshots: {},
				closeAppSnapshots: {},
				createdAt: null,
				lastRunAt: null,
			},
		])
	})

	// v18 predates run stamps. Stamping them during the migration would claim every scenario ran
	// just now and reorder the tray around a fiction, so they upgrade unstamped.
	it('upgrades a v18 scenario to an unrun one and keeps the rest of it', () => {
		const normalized = normalizePreferences({
			version: 18,
			scenarios: [
				{
					id: 'work',
					name: 'Work',
					launchIdentities: ['a'],
					closeIdentities: ['b'],
					createdAt: 1700000000000,
				},
			],
			favoriteScenarioIds: ['work'],
		})

		expect(normalized.version).toBe(25)
		expect(normalized.favoriteScenarioIds).toEqual(['work'])
		expect(normalized.scenarios[0]).toMatchObject({
			launchIdentities: ['a'],
			closeIdentities: ['b'],
			createdAt: 1700000000000,
			lastRunAt: null,
		})
	})

	it('keeps a stored run stamp and drops an unusable one', () => {
		const stamps = normalizePreferences({
			version: 19,
			scenarios: [
				{ id: 'kept', name: 'Kept', lastRunAt: 1700000000000 },
				{ id: 'nan', name: 'Nan', lastRunAt: Number.NaN },
				{ id: 'past', name: 'Past', lastRunAt: -1 },
				{ id: 'text', name: 'Text', lastRunAt: '1700000000000' },
			],
		}).scenarios.map(scenario => scenario.lastRunAt)

		expect(stamps).toEqual([1700000000000, null, null, null])
	})

	// v12 had no starred scenarios, so the upgrade defaults them and leaves the scenarios alone.
	it('upgrades a v12 document to no starred scenarios', () => {
		const normalized = normalizePreferences({
			version: 12,
			scenarios: [{ id: 'work', name: 'Work', createdAt: 1700000000000 }],
		})

		expect(normalized.version).toBe(25)
		expect(normalized.favoriteScenarioIds).toEqual([])
		expect(normalized.scenarios).toHaveLength(1)
	})

	// A star that names nothing would render a row with no scenario behind it.
	it('keeps only starred scenarios the document still has', () => {
		const normalized = normalizePreferences({
			version: 15,
			scenarios: [{ id: 'work', name: 'Work' }],
			favoriteScenarioIds: ['work', 'work', 'deleted', '', 42],
		})

		expect(normalized.favoriteScenarioIds).toEqual(['work'])
	})

	// Scenario run history was written by 0.3.4 and is no longer read. Dropping the reader must not
	// drop the data: it has to survive as an unknown root field so a later version can still use it.
	it('retains scenario run history written by an earlier version', () => {
		const history = [
			{
				id: 'run-1',
				scenarioId: 'work',
				scenarioName: 'Work',
				startedAt: 1000,
				finishedAt: 2000,
				launched: 1,
				closed: 0,
				notRunning: 0,
				unavailable: 0,
				blocked: 0,
				failed: 0,
				cancelled: false,
			},
		]
		const normalized = normalizePreferences({
			version: 15,
			favoriteAppIds: ['code'],
			scenarioHistory: history,
		})

		expect(normalized).not.toHaveProperty('scenarioHistory')
		expect(normalized.unknownFields).toEqual({ scenarioHistory: history })
		expect(JSON.parse(serializePreferences(normalized))).toMatchObject({
			favoriteAppIds: ['code'],
			scenarioHistory: history,
		})
	})

	it('rejects a malformed creation date instead of showing it', () => {
		const normalized = normalizePreferences({
			version: 12,
			scenarios: [
				{ id: 'a', name: 'Zero', createdAt: 0 },
				{ id: 'b', name: 'Text', createdAt: 'yesterday' },
				{
					id: 'c',
					name: 'Infinite',
					createdAt: Number.POSITIVE_INFINITY,
				},
			],
		})

		expect(
			normalized.scenarios.map(scenario => scenario.createdAt),
		).toEqual([null, null, null])
	})

	it('caps the scenario list and each scenario list', () => {
		const normalized = normalizePreferences({
			version: 12,
			scenarios: Array.from({ length: 80 }, (_, index) => ({
				id: `s${index}`,
				name: `Scenario ${index}`,
				launchIdentities: Array.from(
					{ length: 40 },
					(_, entry) => `app-${entry}`,
				),
				closeIdentities: [],
			})),
		})

		// One click runs the whole scenario, so the work it can start is bounded on read too —
		// a hand-edited document cannot smuggle in an unbounded batch.
		expect(normalized.scenarios).toHaveLength(50)
		expect(normalized.scenarios[0]?.launchIdentities).toHaveLength(20)
	})

	it('keeps only valid durable override identities', () => {
		expect(
			normalizePreferences({
				version: 7,
				categoryOverrideIdentities: {
					'ci:codex': 'ai',
					'ci:wow': 'games',
					'ci:broken': 'missing',
					'': 'games',
				},
			}).categoryOverrideIdentities,
		).toEqual({ 'ci:codex': 'ai', 'ci:wow': 'games' })
	})

	it('normalizes duplicates and appends missing categories', () => {
		expect(
			normalizePreferences({
				version: 1,
				categoryOrder: ['browsers', 'games', 'browsers', 'invalid'],
				favoriteAppIds: ['code', 'code', 42],
				collapsedCategories: ['games', 'invalid'],
			}),
		).toEqual({
			version: 25,
			catalogDensity: 'compact',
			categories: DEFAULT_PREFERENCES.categories,
			categoryOrder: [
				'browsers',
				'games',
				...CATEGORY_ORDER.filter(
					category => !['browsers', 'games'].includes(category),
				),
			],
			favoriteAppIds: ['code'],
			favoriteAppIdentities: [],
			collapsedCategories: ['games'],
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
		})
	})

	it('upgrades a v15 document to empty manual document marks and keeps its installer marks', () => {
		const normalized = normalizePreferences({
			version: 15,
			installerAppIds: ['setup'],
			installerAppIdentities: ['identity:setup'],
			documentAppIds: ['handbook'],
			documentAppIdentities: ['identity:handbook'],
		})

		expect(normalized.version).toBe(25)
		expect(normalized.installerAppIds).toEqual(['setup'])
		expect(normalized.installerAppIdentities).toEqual(['identity:setup'])
		expect(normalized.documentAppIds).toEqual([])
		expect(normalized.documentAppIdentities).toEqual([])
		expect(normalized.unknownFields).toBeUndefined()
	})

	it('normalizes hidden application ids', () => {
		expect(
			normalizePreferences({ hiddenAppIds: ['code', 'code', '', 42] })
				.hiddenAppIds,
		).toEqual(['code'])
	})

	// The backend cache has always recovered from its `.bak`; this store used to have nothing,
	// so a value that failed to parse silently became "no favorites, nothing hidden".
	it('recovers the previous state when the stored value is corrupt', () => {
		const values = new Map<string, string>()
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void values.set(key, value),
		} as unknown as Storage

		savePreferences(storage, {
			...DEFAULT_PREFERENCES,
			favoriteAppIds: ['code'],
		})
		savePreferences(storage, {
			...DEFAULT_PREFERENCES,
			favoriteAppIds: ['code', 'editor'],
		})
		// Whatever damages the primary value — a partial write, a hand-edit — must not take the
		// user's choices with it.
		values.set(PREFERENCES_KEY, '{truncated')

		expect(readPreferences(storage).favoriteAppIds).toEqual(['code'])
	})

	it('returns complete defaults when storage holds nothing this build wrote', () => {
		const foreign = new Map<string, string>([
			[
				'some-other-product.preferences.v1',
				'{"favoriteAppIds":["code"]}',
			],
		])
		const storage = {
			getItem: (key: string) => foreign.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void foreign.set(key, value),
		} as unknown as Storage

		expect(readPreferences(storage)).toEqual(DEFAULT_PREFERENCES)
	})

	it('keeps the backup one step behind the current value', () => {
		const values = new Map<string, string>()
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void values.set(key, value),
		} as unknown as Storage

		savePreferences(storage, {
			...DEFAULT_PREFERENCES,
			hiddenAppIds: ['a'],
		})
		savePreferences(storage, {
			...DEFAULT_PREFERENCES,
			hiddenAppIds: ['b'],
		})

		expect(readPreferences(storage).hiddenAppIds).toEqual(['b'])
		expect(
			normalizePreferences(
				JSON.parse(values.get(PREFERENCES_BACKUP_KEY) ?? '{}'),
			).hiddenAppIds,
		).toEqual(['a'])
	})

	// A newer build may have written a version 21 document; this build (v20) must not overwrite it
	// with the older shape and strip the fields it does not know about.
	it('does not overwrite a document written by a newer version', () => {
		const future = JSON.stringify({
			version: 26,
			favoriteAppIds: ['keep'],
			futureField: 'preserved',
		})
		const values = new Map<string, string>([[PREFERENCES_KEY, future]])
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void values.set(key, value),
		} as unknown as Storage

		// The write is refused, and it must say so: reporting success hid the "not saved" banner, so
		// every change made after a downgrade vanished silently on the next start.
		expect(savePreferences(storage, DEFAULT_PREFERENCES).ok).toBe(false)
		expect(values.get(PREFERENCES_KEY)).toBe(future)
	})

	it('writes normally when the stored version is current or older', () => {
		const values = new Map<string, string>([
			[
				PREFERENCES_KEY,
				JSON.stringify({ version: 5, favoriteAppIds: [] }),
			],
		])
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) =>
				void values.set(key, value),
		} as unknown as Storage

		savePreferences(storage, {
			...DEFAULT_PREFERENCES,
			favoriteAppIds: ['code'],
		})

		expect(
			JSON.parse(values.get(PREFERENCES_KEY) ?? '{}').favoriteAppIds,
		).toEqual(['code'])
	})

	it('falls back when storage is malformed or unavailable', () => {
		const malformed = {
			getItem: vi.fn(() => '{bad json'),
		} as unknown as Storage
		const throwing = {
			getItem: vi.fn(() => {
				throw new Error('denied')
			}),
		} as unknown as Storage
		expect(readPreferences(malformed)).toEqual(DEFAULT_PREFERENCES)
		expect(readPreferences(throwing)).toEqual(DEFAULT_PREFERENCES)
	})

	it('writes the versioned document and reports success', () => {
		const storage = {
			getItem: vi.fn(() => null),
			setItem: vi.fn(),
		} as unknown as Storage
		expect(savePreferences(storage, DEFAULT_PREFERENCES).ok).toBe(true)
		expect(storage.setItem).toHaveBeenCalledWith(
			PREFERENCES_KEY,
			JSON.stringify(DEFAULT_PREFERENCES),
		)
	})

	// A refused write used to be swallowed, so favorites and hidden apps vanished at the next
	// start with nothing told to the user. It must stay non-throwing, but it has to report.
	it('reports a refused write instead of failing silently', () => {
		const throwing = {
			setItem: vi.fn(() => {
				throw new Error('QuotaExceededError')
			}),
		} as unknown as Storage
		expect(() =>
			savePreferences(throwing, DEFAULT_PREFERENCES),
		).not.toThrow()
		expect(savePreferences(throwing, DEFAULT_PREFERENCES).ok).toBe(false)
	})
})
