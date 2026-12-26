import { describe, expect, it, vi } from 'vitest'
import { createAppStore } from '../../../../src/app/store/appStore'
import {
	DEFAULT_PREFERENCES,
	PREFERENCES_BACKUP_KEY,
	PREFERENCES_KEY,
	serializePreferences,
	savePreferences,
} from '../../../../src/app/store/preferences'
import type { AppInfo, AppsClient } from '../../../../src/entities/app'

function testStorage(primary: string, backup: string) {
	const entries = new Map([
		[PREFERENCES_KEY, primary],
		[PREFERENCES_BACKUP_KEY, backup],
	])
	let rejected: string | null = null
	const storage: Storage = {
		get length() {
			return entries.size
		},
		clear: () => entries.clear(),
		key: index => [...entries.keys()][index] ?? null,
		getItem: key => entries.get(key) ?? null,
		removeItem: key => {
			entries.delete(key)
		},
		setItem: (key, value) => {
			if (key === rejected)
				throw new DOMException('Denied', 'QuotaExceededError')
			entries.set(key, value)
		},
	}
	return {
		storage,
		entries,
		reject: (key: string | null) => {
			rejected = key
		},
	}
}

function client(): AppsClient {
	return {
		getApps: vi.fn().mockResolvedValue({ apps: [], hasCache: true }),
		refreshApps: vi.fn().mockResolvedValue({ apps: [], generation: 1 }),
		cancelScan: vi.fn().mockResolvedValue(undefined),
		launchApp: vi.fn().mockResolvedValue(undefined),
		closeApps: vi.fn().mockResolvedValue({
			closed: 0,
			notRunning: 0,
			unavailable: 0,
			failed: 0,
		}),
		getAppDetails: vi.fn().mockResolvedValue({
			fileSizeBytes: null,
			fileCreatedAt: null,
			fileModifiedAt: null,
			architecture: 'unknown',
			signature: 'unavailable',
			executableExists: null,
			installLocationExists: null,
		}),
		openAppFolder: vi.fn().mockResolvedValue(undefined),
		onScanProgress: vi.fn().mockResolvedValue(() => undefined),
	}
}

const primary = serializePreferences({
	...DEFAULT_PREFERENCES,
	favoriteAppIds: ['primary'],
})
const backup = serializePreferences({
	...DEFAULT_PREFERENCES,
	favoriteAppIds: ['backup'],
})
const future = '{"version":26,"future":"keep verbatim"}'

describe('preference transfers', () => {
	it('reports failed backup rotation independently of successful ordinary saves', () => {
		const { storage, entries, reject } = testStorage(primary, backup)
		const store = createAppStore(client(), storage)
		reject(PREFERENCES_BACKUP_KEY)
		store.getState().setCatalogDensity('dense')
		expect(store.getState().preferencesPersisted).toBe(true)
		expect(store.getState().preferencesBackupWarning).toMatch(
			/previous settings could not be kept/,
		)
		expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
		expect(JSON.parse(entries.get(PREFERENCES_KEY)!).catalogDensity).toBe(
			'dense',
		)
		reject(null)
		store.getState().setCatalogDensity('dense')
		expect(store.getState().preferencesBackupWarning).toBeTruthy()
		store.getState().setCatalogDensity('comfortable')
		expect(store.getState().preferencesBackupWarning).toBeNull()
		expect(
			JSON.parse(entries.get(PREFERENCES_BACKUP_KEY)!).catalogDensity,
		).toBe('dense')
	})
	it('rejects duplicate IDs in imported files but repairs recoverable local copies explicitly', () => {
		const ambiguous = JSON.stringify({
			version: 25,
			categories: [
				{ id: 'custom:x', label: 'X' },
				{ id: 'custom:x', label: 'Y' },
			],
		})
		const { storage, entries } = testStorage(primary, ambiguous)
		const store = createAppStore(client(), storage)
		expect(store.getState().validatePreferencesImport(ambiguous).ok).toBe(
			false,
		)
		expect(store.getState().importPreferences(ambiguous).ok).toBe(false)
		expect(entries.get(PREFERENCES_KEY)).toBe(primary)
		expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(ambiguous)
		expect(store.getState().restorePreferencesBackup()).toEqual({
			ok: true,
			warning:
				'Duplicate category IDs were repaired by keeping their first definition.',
		})
		expect(
			store
				.getState()
				.categories.filter(category => category.id === 'custom:x'),
		).toMatchObject([{ id: 'custom:x', label: 'X' }])
		expect(
			store.getState().categoryOrder.filter(id => id === 'custom:x'),
		).toEqual(['custom:x'])
	})

	it('does not rotate away the only earlier backup on an unchanged write', () => {
		const { storage, entries } = testStorage(primary, backup)
		expect(
			savePreferences(storage, {
				...DEFAULT_PREFERENCES,
				favoriteAppIds: ['primary'],
			}).ok,
		).toBe(true)
		expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
	})

	it.each(['restore', 'import'] as const)(
		'leaves both slots and existing state intact if %s fails',
		action => {
			const { storage, entries, reject } = testStorage(primary, backup)
			const store = createAppStore(client(), storage)
			const state = store.getState()
			reject(PREFERENCES_KEY)
			const result =
				action === 'restore'
					? state.restorePreferencesBackup()
					: state.importPreferences(backup)
			expect(result.ok).toBe(false)
			expect(store.getState()).toBe(state)
			expect(entries.get(PREFERENCES_KEY)).toBe(primary)
			expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
			reject(null)
			expect(state.restorePreferencesBackup()).toEqual({ ok: true })
			expect(store.getState().favoriteAppIds).toEqual(['backup'])
			expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(primary)
		},
	)

	it.each([primary, '{broken'])(
		'protects future backup through repeated writes behind %s',
		current => {
			const { storage, entries } = testStorage(current, future)
			const store = createAppStore(client(), storage)
			store.getState().setCatalogDensity('dense')
			expect(store.getState().preferencesPersisted).toBe(false)
			expect(savePreferences(storage, DEFAULT_PREFERENCES).ok).toBe(false)
			expect(store.getState().importPreferences(backup).ok).toBe(false)
			expect(entries.get(PREFERENCES_KEY)).toBe(current)
			expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(future)
		},
	)

	it('refuses writes when backup cannot be read', () => {
		const { storage, entries } = testStorage(primary, backup)
		const get = storage.getItem
		storage.getItem = key => {
			if (key === PREFERENCES_BACKUP_KEY) throw new Error('Denied')
			return get(key)
		}
		expect(savePreferences(storage, DEFAULT_PREFERENCES).ok).toBe(false)
		expect(entries.get(PREFERENCES_KEY)).toBe(primary)
		expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
	})

	it('reports a backup rotation failure separately after the primary was saved', () => {
		const { storage, entries, reject } = testStorage(primary, backup)
		const store = createAppStore(client(), storage)
		reject(PREFERENCES_BACKUP_KEY)
		expect(store.getState().restorePreferencesBackup()).toEqual({
			ok: true,
			warning:
				'Settings saved, but the previous settings could not be kept as a local backup.',
		})
		expect(store.getState().favoriteAppIds).toEqual(['backup'])
		expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
		expect(JSON.parse(entries.get(PREFERENCES_KEY)!)).toMatchObject({
			favoriteAppIds: ['backup'],
		})
	})

	it('reconciles an imported drive category before persisting preferences', () => {
		const { storage, entries } = testStorage(primary, backup)
		const store = createAppStore(client(), storage)
		const app: AppInfo = {
			id: 'tool',
			name: 'Tool',
			path: 'F:\\tool.exe',
			category: 'utilities',
			scanFolder: 'F:\\',
			volumeId: '12345678',
			iconBase64: null,
			launchKind: 'executable',
			sourceKind: 'portable',
			platformKind: null,
			description: null,
			version: null,
			publisher: null,
			installLocation: null,
			canUninstall: false,
		}
		store.setState({ apps: [app], hasCache: true })
		expect(store.getState().importPreferences(backup).ok).toBe(true)
		expect(store.getState().categoryOrder).toContain('drive:12345678')
		expect(JSON.parse(entries.get(PREFERENCES_KEY)!)).toMatchObject({
			categoryOrder: expect.arrayContaining(['drive:12345678']),
		})
	})

	it('round trips a large synthetic catalog history without discarding unknown fields', () => {
		const { storage } = testStorage(primary, backup)
		const store = createAppStore(client(), storage)
		const identities = Array.from(
			{ length: 10000 },
			(_, i) => 'preference:' + i.toString(16).padStart(64, '0'),
		)
		const firstSeenAt = Object.fromEntries(
			identities.map(id => [id, 1700000000000]),
		)
		const firstSeenVolumes = Object.fromEntries(
			identities.map(id => [id, '12345678']),
		)
		store.setState({
			firstSeenAt,
			firstSeenVolumes,
			unknownPreferenceFields: { future: 'preserve' },
		})
		const source = store.getState().exportPreferences()
		expect(source.length).toBeGreaterThan(1048576)
		const result = store.getState().importPreferences(source)
		expect(result.ok).toBe(true)
		expect(store.getState().firstSeenAt).toEqual(firstSeenAt)
		expect(store.getState().firstSeenVolumes).toEqual(firstSeenVolumes)
		expect(store.getState().unknownPreferenceFields).toEqual({
			future: 'preserve',
		})
	})
	it.each(['import', 'restore'] as const)(
		'isolates a foreign card before %s and preserves pending owner preferences',
		action => {
			const old = 'preference:legacy'
			const current = 'preference:current'
			const foreign: AppInfo = {
				id: 'foreign',
				name: 'Tool',
				path: 'H:\\Tool.exe',
				category: 'utilities',
				volumeId: null,
				preferenceIdentity: old,
				iconBase64: null,
				launchKind: 'executable',
				sourceKind: 'portable',
				platformKind: null,
				description: null,
				version: null,
				publisher: null,
				installLocation: null,
				canUninstall: false,
			}
			const source = serializePreferences({
				...DEFAULT_PREFERENCES,
				favoriteAppIds: [foreign.id],
				favoriteAppIdentities: [old],
				hiddenAppIds: [foreign.id],
				hiddenAppIdentities: [old],
				promotedAppIds: [foreign.id],
				promotedAppIdentities: [old],
				categoryOverrides: { [foreign.id]: 'other' },
				categoryOverrideIdentities: { [old]: 'other' },
				firstSeenAt: { [old]: 100 },
				firstSeenVolumes: { [old]: 'a1b2c3d4' },
				appLaunchStats: { [old]: { count: 2, lastLaunchedAt: 100 } },
				trayPins: [{ kind: 'app', identity: old, label: 'Tool' }],
				scenarios: [
					{
						id: 'scenario',
						name: 'Work',
						launchIdentities: [old],
						closeIdentities: [],
						createdAt: 1,
					},
				],
			})
			const { storage, entries, reject } = testStorage(primary, source)
			const store = createAppStore(client(), storage)
			store.setState({
				apps: [foreign],
				hasCache: true,
				catalogGeneration: 1,
				isLoading: false,
			})
			const run = () =>
				action === 'import'
					? store.getState().importPreferences(source)
					: store.getState().restorePreferencesBackup()
			const before = store.getState()
			reject(PREFERENCES_KEY)
			expect(run().ok).toBe(false)
			expect(store.getState()).toBe(before)
			expect(entries.get(PREFERENCES_KEY)).toBe(primary)
			expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(source)
			reject(null)
			expect(run().ok).toBe(true)
			const saved = store.getState()
			expect(saved.apps[0].isolatedPreferenceIdentity).toBe(
				'isolated-preference:untracked:' + old,
			)
			expect(foreign.isolatedPreferenceIdentity).toBeUndefined()
			expect(saved.favoriteAppIds).toEqual([])
			expect(saved.hiddenAppIds).toEqual([])
			expect(saved.promotedAppIds).toEqual([])
			expect(saved.categoryOverrides).toEqual({})
			expect(saved.favoriteAppIdentities).toEqual([old])
			expect(saved.firstSeenVolumes[old]).toBe('a1b2c3d4')
			expect(saved.firstSeenAt[old]).toBe(100)
			expect(saved.appLaunchStats[old]?.count).toBe(2)
			expect(saved.trayPins).toMatchObject([{ identity: old }])
			expect(saved.scenarios[0].launchIdentities).toEqual([old])
			const legitimate = {
				...foreign,
				id: 'legitimate',
				path: 'G:\\Tool.exe',
				preferenceIdentity: current,
				volumeId: 'a1b2c3d4',
				legacyPreferenceIdentities: [old],
			}
			const alreadyLoaded = createAppStore(
				client(),
				testStorage(primary, source).storage,
			)
			alreadyLoaded.setState({
				apps: [legitimate],
				hasCache: true,
				isLoading: false,
			})
			expect(alreadyLoaded.getState().importPreferences(source).ok).toBe(
				true,
			)
			expect(alreadyLoaded.getState().favoriteAppIds).toEqual([
				'legitimate',
			])
			expect(alreadyLoaded.getState().firstSeenVolumes[current]).toBe(
				'a1b2c3d4',
			)
			expect(
				alreadyLoaded.getState().appLaunchStats[current]?.count,
			).toBe(2)
			expect(
				alreadyLoaded.getState().scenarios[0].launchIdentities,
			).toEqual([current])
			expect(alreadyLoaded.getState().trayPins).toMatchObject([
				{ identity: current },
			])
			const conflicted = JSON.parse(source)
			conflicted.appLaunchStats[current] = {
				count: 8,
				lastLaunchedAt: 200,
			}
			conflicted.firstSeenAt[current] = 50
			conflicted.firstSeenVolumes[current] = 'a1b2c3d4'
			expect(
				alreadyLoaded
					.getState()
					.importPreferences(JSON.stringify(conflicted)).ok,
			).toBe(true)
			expect(alreadyLoaded.getState().appLaunchStats[current]).toEqual({
				count: 8,
				lastLaunchedAt: 200,
			})
			expect(alreadyLoaded.getState().appLaunchStats[old]).toBeUndefined()
			expect(alreadyLoaded.getState().firstSeenAt[current]).toBe(50)
			expect(alreadyLoaded.getState().firstSeenAt[old]).toBeUndefined()
			store.getState().flushCatalogEvents(true)
			store.getState().applyDelta({
				generation: 2,
				upserted: [legitimate],
				removedIds: [foreign.id],
				summary: { added: 1, removed: 1, updated: 0 },
			})
			expect(store.getState().favoriteAppIds).toEqual(['legitimate'])
			expect(store.getState().firstSeenVolumes[current]).toBe('a1b2c3d4')
			expect(store.getState().appLaunchStats[current]?.count).toBe(2)
			expect(store.getState().scenarios[0].launchIdentities).toEqual([
				current,
			])
			expect(store.getState().trayPins).toMatchObject([
				{ identity: current },
			])
			expect(
				createAppStore(client(), storage).getState()
					.favoriteAppIdentities,
			).toEqual([current])
		},
	)
	it('preserves the deliberate sparse external import contract while retaining the previous document', () => {
		const { storage, entries } = testStorage(primary, backup)
		const store = createAppStore(client(), storage)
		const source = '{"version":25}'
		expect(store.getState().validatePreferencesImport(source).ok).toBe(true)
		expect(store.getState().importPreferences(source).ok).toBe(true)
		expect(store.getState().favoriteAppIds).toEqual([])
		expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(primary)
	})
	it('commits explicit category and scenario forms only after primary save, then permits retry and undo', () => {
		const { storage, entries, reject } = testStorage(primary, backup)
		let sequence = 0
		const store = createAppStore(
			client(),
			storage,
			() => `custom:${++sequence}`,
		)
		function expectRefused(run: () => { ok: boolean }) {
			const before = store.getState()
			const originalPrimary = entries.get(PREFERENCES_KEY)
			const originalBackup = entries.get(PREFERENCES_BACKUP_KEY)
			reject(PREFERENCES_KEY)
			expect(run().ok).toBe(false)
			expect(store.getState()).toBe(before)
			expect(entries.get(PREFERENCES_KEY)).toBe(originalPrimary)
			expect(entries.get(PREFERENCES_BACKUP_KEY)).toBe(originalBackup)
			reject(null)
		}
		expectRefused(() => store.getState().createCategory('Work'))
		const created = store.getState().createCategory('Work')
		if (!created.ok) throw new Error(created.error)
		expectRefused(() =>
			store.getState().renameCategory(created.id, 'Tools'),
		)
		expect(store.getState().renameCategory(created.id, 'Tools').ok).toBe(
			true,
		)
		expect(store.getState().undo().ok).toBe(true)
		expect(
			store
				.getState()
				.categories.find(category => category.id === created.id)?.label,
		).toBe('Work')
		expectRefused(() => store.getState().deleteCategory(created.id))
		expect(store.getState().deleteCategory(created.id).ok).toBe(true)
		expectRefused(() => store.getState().createScenario('Start work'))
		const scenario = store.getState().createScenario('Start work')
		if (!scenario.ok) throw new Error(scenario.error)
		expectRefused(() =>
			store.getState().renameScenario(scenario.id, 'Open work'),
		)
		reject(PREFERENCES_BACKUP_KEY)
		expect(
			store.getState().renameScenario(scenario.id, 'Open work').ok,
		).toBe(true)
		expect(store.getState().preferencesPersisted).toBe(true)
		expect(store.getState().preferencesBackupWarning).toBeTruthy()
		expect(
			createAppStore(client(), storage).getState().scenarios[0].name,
		).toBe('Open work')
		reject(PREFERENCES_KEY)
		store.getState().deleteScenario(scenario.id)
		expect(store.getState().scenarios).toEqual([])
		expect(store.getState().preferencesPersisted).toBe(false)
		expect(
			createAppStore(client(), storage).getState().scenarios[0].name,
		).toBe('Open work')
		reject(null)
		expect(store.getState().undo().ok).toBe(true)
		expect(store.getState().scenarios[0].name).toBe('Open work')
	})
	it.each([
		['import', true],
		['restore', true],
		['import', false],
		['restore', false],
	] as const)(
		'credits an in-flight native launch only to its live identity after %s (saved=%s)',
		async (action, saved) => {
			const raw = 'preference:legacy-launch'
			const isolated = 'isolated-preference:untracked:' + raw
			const foreign: AppInfo = {
				id: 'foreign',
				name: 'Tool',
				path: 'H:\\Tool.exe',
				category: 'utilities',
				volumeId: null,
				preferenceIdentity: raw,
				iconBase64: null,
				launchKind: 'executable',
				sourceKind: 'portable',
				platformKind: null,
				description: null,
				version: null,
				publisher: null,
				installLocation: null,
				canUninstall: false,
			}
			const other = {
				...foreign,
				id: 'other',
				preferenceIdentity: 'preference:other',
				path: 'H:\\Other.exe',
			}
			const beforeImport = serializePreferences({
				...DEFAULT_PREFERENCES,
				firstSeenAt: { [raw]: 10 },
			})
			const imported = serializePreferences({
				...DEFAULT_PREFERENCES,
				favoriteAppIdentities: [raw],
				firstSeenAt: { [raw]: 100 },
				firstSeenVolumes: { [raw]: 'a1b2c3d4' },
				appLaunchStats: { [raw]: { count: 8, lastLaunchedAt: 200 } },
			})
			const { storage, reject, entries } = testStorage(
				beforeImport,
				imported,
			)
			const fake = client()
			const resolutions = new Map<string, () => void>()
			fake.launchApp = vi.fn(
				request =>
					new Promise<void>(resolve =>
						resolutions.set(request.id, resolve),
					),
			)
			const store = createAppStore(fake, storage)
			store.setState({
				apps: [foreign, other],
				hasCache: true,
				isLoading: false,
			})
			const launch = store.getState().launch(foreign)
			const another = store.getState().launch(other)
			await Promise.resolve()
			expect(fake.launchApp).toHaveBeenCalledWith(
				expect.objectContaining({
					id: foreign.id,
					expectedIdentity: '|' + raw,
				}),
			)
			const transfer = (source = imported) =>
				action === 'import'
					? store.getState().importPreferences(source)
					: store.getState().restorePreferencesBackup()
			if (!saved) reject(PREFERENCES_KEY)
			expect(transfer().ok).toBe(saved)
			reject(null)
			if (saved) {
				expect(
					store.getState().apps[0].isolatedPreferenceIdentity,
				).toBe(isolated)
				expect(transfer(beforeImport).ok).toBe(true)
				expect(
					store.getState().apps[0].isolatedPreferenceIdentity,
				).toBeUndefined()
				expect(transfer().ok).toBe(true)
				expect(
					store.getState().apps[0].isolatedPreferenceIdentity,
				).toBe(isolated)
			}
			resolutions.get(foreign.id)!()
			resolutions.get(other.id)!()
			await Promise.all([launch, another])
			store.getState().clearLaunching(foreign.id)
			store.getState().clearLaunching(other.id)
			const current = store.getState()
			expect(current.appLaunchStats[raw]?.count).toBe(saved ? 8 : 1)
			expect(current.appLaunchStats[isolated]?.count).toBe(
				saved ? 1 : undefined,
			)
			expect(
				current.appLaunchStats[other.preferenceIdentity]?.count,
			).toBe(1)
			expect(current.favoriteAppIds).toEqual([])
			expect(fake.launchApp).toHaveBeenCalledTimes(2)
			expect(
				JSON.parse(entries.get(PREFERENCES_KEY)!).appLaunchStats,
			).toEqual(current.appLaunchStats)
		},
	)
})
