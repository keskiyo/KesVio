import { describe, expect, it, vi } from 'vitest'
import { createAppStore } from '../../../../src/app/store/appStore'
import {
	normalizePreferences,
	PREFERENCES_KEY,
} from '../../../../src/app/store/preferences'
import { reconcileDriveCategories } from '../../../../src/app/store/driveCategories'
import { identityRekeys } from '../../../../src/app/store/identityRekey'
import {
	selectCategorizedApps,
	type AppInfo,
	type AppsClient,
} from '../../../../src/entities/app'
import { type CategoryDefinition } from '../../../../src/entities/category'

function record(id: string, attrs: Partial<AppInfo> = {}): AppInfo {
	return {
		id,
		name: id,
		path: 'F:\\Tools\\tool.exe',
		category: 'utilities',
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'portable',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		...attrs,
	}
}

const a = record('tool', {
	preferenceIdentity: 'preference:alpha',
	scanFolder: 'F:\\',
	volumeId: '11111111',
	iconBase64: 'data:image/png;base64,AAAA',
})
const b = record('tool', {
	preferenceIdentity: 'preference:beta',
	scanFolder: 'F:\\',
	volumeId: '22222222',
})
const local = record('local', {
	path: 'C:\\Tools\\local.exe',
	sourceKind: 'registry',
})

function memoryStorage(): Storage {
	const values = new Map<string, string>()
	return {
		length: values.size,
		clear: () => values.clear(),
		key: n => [...values.keys()][n] ?? null,
		getItem: key => values.get(key) ?? null,
		setItem: (key, value) => void values.set(key, value),
		removeItem: key => void values.delete(key),
	}
}

function client(overrides: Partial<AppsClient> = {}): AppsClient {
	return {
		getApps: vi
			.fn()
			.mockResolvedValue({ apps: [a], generation: 1, hasCache: true }),
		refreshApps: vi.fn().mockResolvedValue({ apps: [b], generation: 2 }),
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
		...overrides,
	}
}

function delta(
	generation: number,
	upserted: AppInfo[],
	removedIds: string[] = [],
) {
	return {
		generation,
		upserted,
		removedIds,
		summary: {
			added: 0,
			updated: upserted.length,
			removed: removedIds.length,
		},
	}
}

describe('durable volume identity', () => {
	it.each(['refresh', 'delta'] as const)(
		'does not transfer marks, icon, history or first seen between different volumes on %s',
		async mode => {
			const store = createAppStore(client(), memoryStorage())
			await store.getState().load()
			store.getState().toggleFavorite(a.id)
			store.getState().hideApp(a.id)
			store.setState({
				categoryOverrides: { [a.id]: 'games' },
				categoryOverrideIdentities: {
					[a.preferenceIdentity!]: 'games',
				},
			})
			store.setState({
				firstSeenAt: { 'preference:alpha': 100 },
				appLaunchStats: {
					'preference:alpha': { count: 3, lastLaunchedAt: 100 },
				},
			})
			if (mode === 'refresh') await store.getState().refresh()
			else store.getState().applyDelta(delta(2, [b]))
			const state = store.getState()
			expect(state.favoriteAppIds).toEqual([])
			expect(state.favoriteAppIdentities).toEqual(['preference:alpha'])
			expect(state.hiddenAppIds).toEqual([])
			expect(state.hiddenAppIdentities).toEqual(['preference:alpha'])
			expect(state.categoryOverrides).toEqual({})
			expect(state.categoryOverrideIdentities).toEqual({
				'preference:alpha': 'games',
			})
			expect(state.firstSeenAt['preference:alpha']).toBe(100)
			expect(state.firstSeenAt['preference:beta']).not.toBe(100)
			expect(state.appLaunchStats['preference:beta']).toBeUndefined()
			expect(state.apps[0].iconBase64).toBeNull()
		},
	)

	it('does not resurrect a mismatched persisted id on cold startup', async () => {
		const storage = memoryStorage()
		storage.setItem(
			PREFERENCES_KEY,
			JSON.stringify({
				version: 25,
				favoriteAppIds: [a.id],
				favoriteAppIdentities: [a.preferenceIdentity],
				hiddenAppIds: [a.id],
				hiddenAppIdentities: [a.preferenceIdentity],
				categoryOverrides: { [a.id]: 'games' },
				categoryOverrideIdentities: {
					[a.preferenceIdentity!]: 'games',
				},
				firstSeenAt: { [a.preferenceIdentity!]: 100 },
				firstSeenVolumes: { [a.preferenceIdentity!]: a.volumeId },
			}),
		)
		const store = createAppStore(
			client({
				getApps: vi.fn().mockResolvedValue({
					apps: [b],
					generation: 2,
					hasCache: true,
				}),
			}),
			storage,
		)
		await store.getState().load()
		expect(store.getState().favoriteAppIds).toEqual([])
		expect(store.getState().favoriteAppIdentities).toEqual([
			'preference:alpha',
		])
		expect(store.getState().hiddenAppIds).toEqual([])
		expect(store.getState().categoryOverrides).toEqual({})
	})

	it('does not rekey a recorded volume into another or into a record of unknown volume', () => {
		expect(identityRekeys([a], [b]).size).toBe(0)
		expect(identityRekeys([a], [{ ...b, volumeId: null }]).size).toBe(0)
	})
})

describe('catalog snapshot and delta ordering', () => {
	it('buffers an early delta without losing an unchanged row in the initial snapshot', async () => {
		let complete!: (snapshot: {
			apps: AppInfo[]
			generation: number
			hasCache: boolean
		}) => void
		const store = createAppStore(
			client({
				getApps: () =>
					new Promise(resolve => {
						complete = resolve
					}),
			}),
			memoryStorage(),
		)
		const pending = store.getState().load()
		store.getState().applyDelta(delta(2, [b]))
		store
			.getState()
			.applyPatches([{ id: b.id, generation: 2, publisher: 'Hydrated' }])
		complete({ apps: [a, local], generation: 1, hasCache: true })
		await pending
		expect(store.getState().apps).toEqual([
			{ ...b, publisher: 'Hydrated' },
			local,
		])
		expect(store.getState().catalogGeneration).toBe(2)
		expect(store.getState().hasCache).toBe(true)
	})

	it('repairs a skipped generation with an authoritative snapshot, not an incomplete delta', async () => {
		const added = record('new', { path: 'C:\\Tools\\new.exe' })
		const getApps = vi
			.fn()
			.mockResolvedValueOnce({
				apps: [local],
				generation: 1,
				hasCache: true,
			})
			.mockResolvedValueOnce({
				apps: [local, added, b],
				generation: 3,
				hasCache: true,
			})
		const store = createAppStore(client({ getApps }), memoryStorage())
		await store.getState().load()
		store.getState().applyDelta(delta(3, [b]))
		await vi.waitFor(() =>
			expect(store.getState().catalogGeneration).toBe(3),
		)
		expect(store.getState().apps).toEqual([local, added, b])
		expect(getApps).toHaveBeenCalledTimes(2)
	})
	it('keeps the previous complete snapshot on failed gap repair and retries on a new delta', async () => {
		const added = record('new', { path: 'C:\\Tools\\new.exe' })
		const getApps = vi
			.fn()
			.mockResolvedValueOnce({
				apps: [local],
				generation: 1,
				hasCache: true,
			})
			.mockRejectedValueOnce(new Error('temporary'))
			.mockResolvedValueOnce({
				apps: [local, added, b],
				generation: 4,
				hasCache: true,
			})
		const store = createAppStore(client({ getApps }), memoryStorage())
		await store.getState().load()
		store.getState().applyDelta(delta(3, [b]))
		await vi.waitFor(() => expect(store.getState().isLoading).toBe(false))
		expect(store.getState().apps).toEqual([local])
		expect(store.getState().catalogGeneration).toBe(1)
		expect(getApps).toHaveBeenCalledTimes(2)
		store.getState().applyDelta(delta(4, [added]))
		await vi.waitFor(() =>
			expect(store.getState().catalogGeneration).toBe(4),
		)
		expect(store.getState().apps).toEqual([local, added, b])
		expect(getApps).toHaveBeenCalledTimes(3)
	})

	it('repairs a future hydration event even if its corresponding delta was never delivered', async () => {
		const getApps = vi
			.fn()
			.mockResolvedValueOnce({
				apps: [local, a],
				generation: 1,
				hasCache: true,
			})
			.mockResolvedValueOnce({ apps: [b], generation: 2, hasCache: true })
		const store = createAppStore(client({ getApps }), memoryStorage())
		await store.getState().load()
		store
			.getState()
			.applyPatches([{ id: b.id, generation: 2, publisher: 'Recovered' }])
		store
			.getState()
			.applyPatches([{ id: b.id, generation: 2, version: '2' }])
		await vi.waitFor(() =>
			expect(store.getState().catalogGeneration).toBe(2),
		)
		expect(store.getState().apps).toEqual([
			{ ...b, publisher: 'Recovered', version: '2' },
		])
		expect(getApps).toHaveBeenCalledTimes(2)
	})

	it('merges patches that arrived before their same-generation delta without losing fields', async () => {
		const store = createAppStore(client(), memoryStorage())
		await store.getState().load()
		store.getState().applyPatches([
			{ id: b.id, generation: 2, publisher: 'Changed' },
			{ id: b.id, generation: 2, version: '2' },
		])
		store.getState().applyDelta(delta(2, [b]))
		await vi.waitFor(() =>
			expect(store.getState().catalogGeneration).toBe(2),
		)
		expect(store.getState().apps).toEqual([
			{ ...b, publisher: 'Changed', version: '2' },
		])
	})
})

describe('category identity', () => {
	const legacy: CategoryDefinition = {
		id: 'drive:f',
		label: 'Disk F',
		builtIn: false,
	}
	const custom: CategoryDefinition = {
		id: 'custom:disk',
		label: 'Disk F',
		builtIn: false,
	}
	function state(categories: CategoryDefinition[]) {
		return {
			categories,
			categoryOrder: categories.map(item => item.id),
			collapsedCategories: ['drive:f'],
			categoryOverrides: { local: 'drive:f' },
			categoryOverrideIdentities: { local: 'drive:f' },
			legacyCanonicalPreferences: {
				favorite: [],
				hidden: [],
				promoted: [],
				installer: [],
				document: [],
				categoryOverrides: { legacy: 'drive:f' },
			},
		}
	}
	it('migrates every reference to the volume-keyed category', () => {
		expect(reconcileDriveCategories(state([legacy]), [a])).toMatchObject({
			collapsedCategories: ['drive:11111111'],
			categoryOverrides: { local: 'drive:11111111' },
			categoryOverrideIdentities: { local: 'drive:11111111' },
			legacyCanonicalPreferences: {
				categoryOverrides: { legacy: 'drive:11111111' },
			},
		})
	})

	it('generates a distinct automatic name and later relabels it after a letter change', () => {
		const before = state([custom])
		const created = reconcileDriveCategories(before, [a])!
		const normalized = normalizePreferences({ version: 25, ...created })
		expect(normalized.categories.map(item => item.id)).toContain(
			'drive:11111111',
		)
		const renamed = reconcileDriveCategories(created, [
			{ ...a, scanFolder: 'G:\\' },
		])
		expect(
			renamed?.categories.find(item => item.id === 'drive:11111111')
				?.label,
		).toBe('Disk G')
		expect(
			renamed?.categories.find(item => item.id === custom.id)?.label,
		).toBe('Disk F')
	})

	it('preserves saved drive categories and references when cache-first load has no authoritative app snapshot', async () => {
		const storage = memoryStorage()
		storage.setItem(
			PREFERENCES_KEY,
			JSON.stringify({
				version: 25,
				categories: [{ id: 'drive:11111111', label: 'Disk F' }],
				categoryOrder: ['drive:11111111'],
				collapsedCategories: ['drive:11111111'],
				categoryOverrides: { local: 'drive:11111111' },
				categoryOverrideIdentities: { local: 'drive:11111111' },
			}),
		)
		const store = createAppStore(
			client({
				getApps: vi.fn().mockResolvedValue({
					apps: [],
					generation: 0,
					hasCache: false,
				}),
			}),
			storage,
		)
		await store.getState().load()
		expect(
			store
				.getState()
				.categories.some(category => category.id === 'drive:11111111'),
		).toBe(true)
		expect(store.getState().categoryOrder).toContain('drive:11111111')
		expect(store.getState().collapsedCategories).toContain('drive:11111111')
		expect(store.getState().categoryOverrideIdentities).toEqual({
			local: 'drive:11111111',
		})
	})

	it('normalizes duplicate category ids deterministically, without duplicate order entries', () => {
		const normalized = normalizePreferences({
			version: 25,
			categories: [
				{ id: 'custom:x', label: 'X' },
				{ id: 'custom:x', label: 'Y' },
			],
		})
		expect(
			normalized.categories.filter(item => item.id === 'custom:x'),
		).toHaveLength(1)
		expect(
			normalized.categoryOrder.filter(id => id === 'custom:x'),
		).toHaveLength(1)
	})

	it('retains the derived record when an unrelated USB entry is patched', () => {
		const second = record('second', {
			scanFolder: 'F:\\',
			volumeId: '11111111',
			path: 'F:\\Tools\\other.exe',
		})
		const base = {
			apps: [a, second],
			categoryOverrides: {},
			categoryOverrideIdentities: {},
			promotedAppIds: [],
			promotedAppIdentities: [],
			installerAppIds: [],
			installerAppIdentities: [],
			documentAppIds: [],
			documentAppIdentities: [],
		}
		const first = selectCategorizedApps(base)
		const next = selectCategorizedApps({
			...base,
			apps: [a, { ...second, publisher: 'Changed' }],
		})
		expect(next[0]).toBe(first[0])
		expect(next[1]).not.toBe(first[1])
	})
	it.each([100, 1000, 2000, 10000, 25000])(
		'preserves %i USB-derived card references across a one-record patch',
		count => {
			const apps = Array.from({ length: count }, (_, index) =>
				record('card-' + index, {
					path: 'F:\\Tools\\card-' + index + '.exe',
					scanFolder: 'F:\\',
					volumeId: '11111111',
				}),
			)
			const base = {
				apps,
				categoryOverrides: {},
				categoryOverrideIdentities: {},
				promotedAppIds: [],
				promotedAppIdentities: [],
				installerAppIds: [],
				installerAppIdentities: [],
				documentAppIds: [],
				documentAppIdentities: [],
			}
			const before = selectCategorizedApps(base)
			const after = selectCategorizedApps({
				...base,
				apps: [
					...apps.slice(0, -1),
					{ ...apps[count - 1], publisher: 'Changed' },
				],
			})
			expect(after).toHaveLength(count)
			expect(
				after
					.slice(0, -1)
					.every((entry, index) => entry === before[index]),
			).toBe(true)
			expect(after[count - 1]).not.toBe(before[count - 1])
		},
	)
})

describe('repair while newer events are buffered', () => {
	type Snapshot = Awaited<ReturnType<AppsClient['getApps']>>
	function snapshot(generation: number, apps: AppInfo[]): Snapshot {
		return { generation, apps, hasCache: true }
	}
	function heldSnapshot() {
		let resolve!: (value: Snapshot) => void
		let reject!: (reason: Error) => void
		const promise = new Promise<Snapshot>((done, fail) => {
			resolve = done
			reject = fail
		})
		return { promise, resolve, reject }
	}

	it.each(['delta', 'patch'] as const)(
		'repairs G5 announced by %s during the G3 repair without another event',
		async kind => {
			const held = heldSnapshot()
			const fifth = { ...local, id: 'five', name: 'Fifth' }
			const third = {
				...local,
				id: 'three',
				name: 'Third',
				categoryReasons: ['reason'],
			}
			const getApps = vi
				.fn()
				.mockResolvedValueOnce(snapshot(1, [local]))
				.mockReturnValueOnce(held.promise)
				.mockResolvedValueOnce(
					snapshot(5, structuredClone([local, third, fifth])),
				)
			const store = createAppStore(client({ getApps }), memoryStorage())
			await store.getState().load()
			const firstRecord = store.getState().apps[0]
			let thirdRecord: AppInfo | undefined
			const unsubscribe = store.subscribe(state => {
				if (state.catalogGeneration === 3)
					thirdRecord = state.apps.find(app => app.id === third.id)
			})
			store.getState().applyDelta(delta(3, [third]))
			const repair = store.getState().load()
			if (kind === 'delta') {
				store.getState().applyDelta(delta(5, [fifth]))
				store.getState().applyDelta(delta(5, [fifth]))
			} else {
				store
					.getState()
					.applyPatches([
						{ id: fifth.id, generation: 5, publisher: 'Hydrated' },
					])
			}
			expect(getApps).toHaveBeenCalledTimes(2)
			held.resolve(snapshot(3, structuredClone([local, third])))
			await repair
			await vi.waitFor(() =>
				expect(store.getState().catalogGeneration).toBe(5),
			)
			expect(store.getState().apps).toEqual([
				local,
				third,
				kind === 'patch' ? { ...fifth, publisher: 'Hydrated' } : fifth,
			])
			unsubscribe()
			expect(store.getState().apps[0]).toBe(firstRecord)
			expect(store.getState().apps[1]).toBe(thirdRecord)
			expect(getApps).toHaveBeenCalledTimes(3)
		},
	)

	it('applies G4 and G5 buffered in reverse order without redundant repair', async () => {
		const held = heldSnapshot()
		const getApps = vi
			.fn()
			.mockResolvedValueOnce(snapshot(1, [local]))
			.mockReturnValueOnce(held.promise)
		const store = createAppStore(client({ getApps }), memoryStorage())
		await store.getState().load()
		store.getState().applyDelta(delta(3, [a]))
		const repair = store.getState().load()
		store.getState().applyDelta(delta(5, [b]))
		store.getState().applyDelta(delta(4, [{ ...local, name: 'Renamed' }]))
		held.resolve(snapshot(3, [local, a]))
		await repair
		expect(store.getState().catalogGeneration).toBe(5)
		expect(store.getState().apps).toEqual([
			{ ...local, name: 'Renamed' },
			b,
		])
		expect(getApps).toHaveBeenCalledTimes(2)
	})

	it.each(['same', 'error'] as const)(
		'stops automatic repair after %s without progress and resumes on new demand',
		async mode => {
			const held = heldSnapshot()
			const getApps = vi
				.fn()
				.mockResolvedValueOnce(snapshot(1, [local]))
				.mockReturnValueOnce(held.promise)
				.mockResolvedValueOnce(snapshot(4, [local, a]))
			const store = createAppStore(client({ getApps }), memoryStorage())
			await store.getState().load()
			store
				.getState()
				.applyPatches([{ id: a.id, generation: 3, version: '3' }])
			const repair = store.getState().load()
			if (mode === 'same') held.resolve(snapshot(1, [local]))
			else held.reject(new Error('unavailable'))
			await repair
			await Promise.resolve()
			expect(store.getState().catalogGeneration).toBe(1)
			expect(getApps).toHaveBeenCalledTimes(2)
			store.getState().applyDelta(delta(4, [a]))
			await vi.waitFor(() =>
				expect(store.getState().catalogGeneration).toBe(4),
			)
			expect(getApps).toHaveBeenCalledTimes(3)
		},
	)

	it('stops after the follow-up yields no progress, then applies the retained G5 after G4', async () => {
		const first = heldSnapshot()
		const second = heldSnapshot()
		const getApps = vi
			.fn()
			.mockResolvedValueOnce(snapshot(1, [local]))
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(second.promise)
		const store = createAppStore(client({ getApps }), memoryStorage())
		await store.getState().load()
		store.getState().applyDelta(delta(3, [a]))
		const firstRepair = store.getState().load()
		store.getState().applyDelta(delta(5, [b]))
		first.resolve(snapshot(3, [local, a]))
		await firstRepair
		await vi.waitFor(() => expect(getApps).toHaveBeenCalledTimes(3))
		const secondRepair = store.getState().load()
		store.getState().applyDelta(delta(5, [b]))
		second.resolve(snapshot(3, [local, a]))
		await secondRepair
		await Promise.resolve()
		expect(store.getState().catalogGeneration).toBe(3)
		expect(getApps).toHaveBeenCalledTimes(3)
		store.getState().applyDelta(delta(4, [{ ...local, name: 'Renamed' }]))
		expect(store.getState().catalogGeneration).toBe(5)
		expect(store.getState().apps).toEqual([
			{ ...local, name: 'Renamed' },
			b,
		])
		expect(getApps).toHaveBeenCalledTimes(3)
	})

	it('does not adopt an old in-flight repair after cache reset', async () => {
		const held = heldSnapshot()
		const getApps = vi
			.fn()
			.mockResolvedValueOnce(snapshot(1, [local]))
			.mockReturnValueOnce(held.promise)
		const store = createAppStore(
			client({
				getApps,
				resetCatalogCache: vi
					.fn()
					.mockResolvedValue({ apps: [b], generation: 6 }),
			}),
			memoryStorage(),
		)
		await store.getState().load()
		store.getState().applyDelta(delta(3, [a]))
		const repair = store.getState().load()
		store.getState().applyDelta(delta(5, [a]))
		await store.getState().resetCatalogCache()
		held.resolve(snapshot(3, [a]))
		await repair
		expect(store.getState().catalogGeneration).toBe(6)
		expect(store.getState().apps).toEqual([b])
		expect(getApps).toHaveBeenCalledTimes(2)
	})

	it('does not issue the deferred follow-up after the final lifecycle subscriber releases', async () => {
		const held = heldSnapshot()
		let publish!: NonNullable<
			Parameters<NonNullable<AppsClient['onCatalogDelta']>>[0]
		>
		const getApps = vi
			.fn()
			.mockResolvedValueOnce(snapshot(1, [local]))
			.mockReturnValueOnce(held.promise)
		const store = createAppStore(
			client({
				getApps,
				onCatalogDelta: async handler => {
					publish = handler
					return () => undefined
				},
			}),
			memoryStorage(),
		)
		const dispose = await store.getState().initialize()
		publish(delta(3, [a]))
		const repair = store.getState().load()
		publish(delta(5, [b]))
		dispose()
		publish(delta(7, [local]))
		held.resolve(snapshot(3, [local, a]))
		await repair
		await Promise.resolve()
		expect(getApps).toHaveBeenCalledTimes(2)
	})
})

describe('same-generation observed volume availability', () => {
	const offline = 'target.unverifiable.unmounted_volume'

	it.each([
		[offline, null],
		[null, offline],
	] as const)(
		'adopts %s then %s from sequential observed snapshots, excluding late scan/delta',
		async (before, after) => {
			const initial = {
				...a,
				targetAvailability: before,
				iconBase64: null,
			}
			const observed = { ...initial, targetAvailability: after }
			let completeScan!: (value: {
				apps: AppInfo[]
				generation: number
			}) => void
			const getApps = vi
				.fn()
				.mockResolvedValueOnce({
					apps: [initial, local],
					generation: 1,
					hasCache: true,
				})
				.mockResolvedValueOnce({
					apps: [observed, { ...local }],
					generation: 1,
					hasCache: true,
				})
				.mockResolvedValueOnce({
					apps: [observed, { ...local }],
					generation: 1,
					hasCache: true,
				})
			const store = createAppStore(
				client({
					getApps,
					refreshApps: () =>
						new Promise(resolve => {
							completeScan = resolve
						}),
				}),
				memoryStorage(),
			)
			const delayedScan = store.getState().refresh()
			await store.getState().load()
			const originalLocal = store.getState().apps[1]
			const firstHydration = {
				id: a.id,
				generation: 1,
				iconBase64: 'data:image/png;base64,AGAIN',
				publisher: 'Known',
			}
			store.getState().applyPatches([firstHydration])
			await store.getState().load()
			const observedRecord = store.getState().apps[0]
			expect(observedRecord).toMatchObject({
				targetAvailability: after,
				iconBase64: firstHydration.iconBase64,
				publisher: 'Known',
			})
			expect(store.getState().apps[1]).toBe(originalLocal)
			completeScan({ apps: [initial, local], generation: 1 })
			await delayedScan
			store.getState().applyDelta(delta(1, [initial]))
			expect(store.getState().apps[0]).toBe(observedRecord)
			store
				.getState()
				.applyPatches([{ id: a.id, generation: 1, version: '2' }])
			const hydrated = store.getState().apps[0]
			expect(hydrated).toMatchObject({
				targetAvailability: after,
				iconBase64: firstHydration.iconBase64,
				publisher: 'Known',
				version: '2',
			})
			await store.getState().load()
			expect(store.getState().apps[0]).toBe(hydrated)
			expect(store.getState().apps[1]).toBe(originalLocal)
			expect(getApps).toHaveBeenCalledTimes(3)
		},
	)
})

describe('launch statistics follow proven catalog rekeys', () => {
	function holdLaunch() {
		let succeed!: () => void
		let fail!: (reason: Error) => void
		const promise = new Promise<void>((resolve, reject) => {
			succeed = resolve
			fail = reject
		})
		return { succeed, fail, launchApp: vi.fn().mockReturnValue(promise) }
	}

	it.each(['launch', 'launchElevated'] as const)(
		'counts a delayed %s exactly once after multiple accepted rekeys, preserving the existing destination count',
		async mode => {
			const storage = memoryStorage()
			const held = holdLaunch()
			const middle = { ...a, preferenceIdentity: 'preference:middle' }
			const destination = { ...a, preferenceIdentity: 'preference:final' }
			const api = client({
				launchApp: held.launchApp,
				launchAppElevated: held.launchApp,
				refreshApps: vi
					.fn()
					.mockResolvedValue({ apps: [destination], generation: 3 }),
			})
			const store = createAppStore(api, storage)
			await store.getState().load()
			store.setState({
				appLaunchStats: {
					'preference:final': { count: 7, lastLaunchedAt: 100 },
				},
			})
			const pending = store.getState()[mode](a)
			const duplicate = store.getState()[mode](a)
			await Promise.resolve()
			store.getState().applyDelta(delta(2, [middle]))
			await store.getState().refresh()
			held.succeed()
			held.succeed()
			await Promise.all([pending, duplicate])
			store.getState().clearLaunching(a.id)
			expect(held.launchApp).toHaveBeenCalledOnce()
			expect(held.launchApp).toHaveBeenCalledWith({
				id: a.id,
				requestId: expect.any(Number),
				expectedIdentity: '11111111|preference:alpha',
			})
			expect(store.getState().appLaunchStats).toEqual({
				'preference:final': {
					count: 8,
					lastLaunchedAt: expect.any(Number),
				},
			})
			const restarted = createAppStore(
				client({
					getApps: vi.fn().mockResolvedValue({
						apps: [destination],
						generation: 3,
						hasCache: true,
					}),
				}),
				storage,
			)
			await restarted.getState().load()
			expect(restarted.getState().appLaunchStats).toEqual(
				store.getState().appLaunchStats,
			)
		},
	)

	it('follows a uniquely proven legacy alias when the same volume target receives a new id', async () => {
		const held = holdLaunch()
		const store = createAppStore(
			client({ launchApp: held.launchApp }),
			memoryStorage(),
		)
		await store.getState().load()
		const pending = store.getState().launch(a)
		const remapped = {
			...a,
			id: 'remapped-tool',
			preferenceIdentity: 'preference:remapped',
			legacyPreferenceIdentities: [a.preferenceIdentity!],
		}
		store.getState().applyDelta(delta(2, [remapped], [a.id]))
		held.succeed()
		await pending
		store.getState().clearLaunching(a.id)
		expect(store.getState().appLaunchStats).toEqual({
			'preference:remapped': {
				count: 1,
				lastLaunchedAt: expect.any(Number),
			},
		})
	})

	it('does not credit a reused id on another volume, even with the same native identity', async () => {
		const held = holdLaunch()
		const storage = memoryStorage()
		const store = createAppStore(
			client({ launchApp: held.launchApp }),
			storage,
		)
		await store.getState().load()
		const pending = store.getState().launch(a)
		const foreign = { ...b, preferenceIdentity: a.preferenceIdentity }
		store.getState().applyDelta(delta(2, [foreign]))
		held.succeed()
		await pending
		store.getState().clearLaunching(a.id)
		const identity = store.getState().apps[0].isolatedPreferenceIdentity!
		expect(identity).toBeTruthy()
		expect(store.getState().appLaunchStats[identity]).toBeUndefined()
		expect(
			store.getState().appLaunchStats[a.preferenceIdentity!]?.count,
		).toBe(1)
		const restarted = createAppStore(
			client({
				getApps: vi.fn().mockResolvedValue({
					apps: [foreign],
					generation: 2,
					hasCache: true,
				}),
			}),
			storage,
		)
		await restarted.getState().load()
		expect(restarted.getState().apps[0].isolatedPreferenceIdentity).toBe(
			identity,
		)
		expect(restarted.getState().appLaunchStats[identity]).toBeUndefined()
	})

	it('preserves historical ownership after disappearance before success and foreign replacement after restart', async () => {
		const held = holdLaunch()
		const storage = memoryStorage()
		const another = {
			...a,
			id: 'another',
			preferenceIdentity: 'preference:another',
		}
		const store = createAppStore(
			client({
				launchApp: held.launchApp,
				refreshApps: vi
					.fn()
					.mockResolvedValueOnce({ apps: [another], generation: 2 })
					.mockResolvedValueOnce({ apps: [another], generation: 3 }),
			}),
			storage,
		)
		await store.getState().load()
		const pending = store.getState().launch(a)
		await store.getState().refresh()
		held.succeed()
		await pending
		store.getState().clearLaunching(a.id)
		expect(
			store.getState().appLaunchStats[a.preferenceIdentity!]?.count,
		).toBe(1)
		await store.getState().refresh()
		expect(store.getState().firstSeenVolumes[a.preferenceIdentity!]).toBe(
			a.volumeId,
		)
		const foreign = { ...b, preferenceIdentity: a.preferenceIdentity }
		const restarted = createAppStore(
			client({
				getApps: vi.fn().mockResolvedValue({
					apps: [foreign],
					generation: 3,
					hasCache: true,
				}),
			}),
			storage,
		)
		await restarted.getState().load()
		const isolated = restarted.getState().apps[0].isolatedPreferenceIdentity
		expect(isolated).toBeTruthy()
		expect(restarted.getState().appLaunchStats[isolated!]).toBeUndefined()
	})

	it('preserves a pending owner through pruning before a different volume claims its raw identity', async () => {
		const held = holdLaunch()
		const another = {
			...a,
			id: 'another',
			preferenceIdentity: 'preference:another',
		}
		const store = createAppStore(
			client({
				launchApp: held.launchApp,
				refreshApps: vi
					.fn()
					.mockResolvedValue({ apps: [another], generation: 2 }),
			}),
			memoryStorage(),
		)
		await store.getState().load()
		const pending = store.getState().launch(a)
		await store.getState().refresh()
		const foreign = { ...b, preferenceIdentity: a.preferenceIdentity }
		store.getState().applyDelta(delta(3, [foreign]))
		held.succeed()
		await pending
		store.getState().clearLaunching(a.id)
		const owner = store.getState().apps.find(app => app.id === b.id)!
		expect(owner.isolatedPreferenceIdentity).toBeTruthy()
		expect(
			store.getState().appLaunchStats[owner.isolatedPreferenceIdentity!],
		).toBeUndefined()
		expect(
			store.getState().appLaunchStats[a.preferenceIdentity!]?.count,
		).toBe(1)
	})

	it('does not record a rejected request even after a valid rekey', async () => {
		const held = holdLaunch()
		const store = createAppStore(
			client({ launchApp: held.launchApp }),
			memoryStorage(),
		)
		await store.getState().load()
		const pending = store.getState().launch(a)
		const result = expect(pending).rejects.toThrow('denied')
		store
			.getState()
			.applyDelta(
				delta(2, [{ ...a, preferenceIdentity: 'preference:final' }]),
			)
		held.fail(new Error('denied'))
		await result
		expect(store.getState().appLaunchStats).toEqual({})
	})
})
