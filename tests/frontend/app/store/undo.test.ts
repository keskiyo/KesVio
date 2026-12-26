import { describe, expect, it, vi } from 'vitest'
import { createAppStore } from '../../../../src/app/store/appStore'
import { PREFERENCES_KEY } from '../../../../src/app/store/preferences'
import { applyUndoPatch } from '../../../../src/app/store/undoApply'
import {
	snapshotForUndo,
	undoPatch,
	type UndoSnapshot,
} from '../../../../src/app/store/undo'
import type { AppInfo, AppsClient } from '../../../../src/entities/app'

function memoryStorage() {
	const values = new Map<string, string>()

	const storage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value)
		},
	} as unknown as Storage
	return { storage, values }
}

function app(id: string, name: string, category = 'utilities'): AppInfo {
	return {
		id,
		name,
		path: `C:\\${id}.exe`,
		iconBase64: null,
		category,
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
	}
}

const apps = [app('code', 'Visual Studio Code'), app('chrome', 'Google Chrome')]

function client(): AppsClient {
	return {
		getApps: vi
			.fn()
			.mockResolvedValue({ apps, hasCache: true, generation: 1 }),
		refreshApps: vi.fn().mockResolvedValue({ apps, generation: 1 }),
		cancelScan: vi.fn().mockResolvedValue(undefined),
		onScanProgress: vi.fn().mockResolvedValue(() => undefined),
		launchApp: vi.fn().mockResolvedValue(undefined),
		closeApps: vi.fn().mockResolvedValue({
			closed: 0,
			notRunning: 0,
			unavailable: 0,
			failed: 0,
		}),
		getAppDetails: vi.fn(),
		openAppFolder: vi.fn(),
	}
}

function emptySnapshot(overrides: Partial<UndoSnapshot> = {}): UndoSnapshot {
	return {
		hiddenAppIds: [],
		hiddenAppIdentities: [],
		favoriteAppIds: [],
		favoriteAppIdentities: [],
		installerAppIds: [],
		installerAppIdentities: [],
		documentAppIds: [],
		documentAppIdentities: [],
		favoriteScenarioIds: [],
		categoryOverrides: {},
		categoryOverrideIdentities: {},
		categories: [],
		scenarios: [],
		savedFilters: [],
		...overrides,
	}
}

describe('undo patches', () => {
	it('reverses list, record and entity changes without touching unrelated members', () => {
		const before = emptySnapshot({
			hiddenAppIds: ['a'],
			categoryOverrides: { a: 'games', b: 'media' },
			categories: [
				{ id: 'custom:1', label: 'Work', builtIn: false },
				{ id: 'custom:2', label: 'Play', builtIn: false },
			],
		})
		const after = emptySnapshot({
			hiddenAppIds: ['a', 'b'],
			categoryOverrides: { a: 'utilities', c: 'ai' },
			categories: [{ id: 'custom:1', label: 'Office', builtIn: false }],
		})

		const patch = undoPatch(before, after)
		expect(patch).not.toBeNull()

		const later = {
			...after,
			hiddenAppIds: ['a', 'b', 'c'],
			categoryOverrides: { ...after.categoryOverrides, d: 'ai' as const },
		}
		expect(applyUndoPatch(later, patch!)).toEqual({
			hiddenAppIds: ['a', 'c'],
			categoryOverrides: { a: 'games', b: 'media', d: 'ai' },
			categories: [
				{ id: 'custom:1', label: 'Work', builtIn: false },
				{ id: 'custom:2', label: 'Play', builtIn: false },
			],
		})
	})

	it('reports no patch when nothing that is persisted changed', () => {
		const snapshot = emptySnapshot({ scenarios: [] })
		expect(undoPatch(snapshot, { ...snapshot })).toBeNull()
		expect(snapshotForUndo({ ...snapshot, apps: [] } as never)).toEqual(
			snapshot,
		)
	})
})

describe('undo in the store', () => {
	async function ready() {
		const memory = memoryStorage()
		const store = createAppStore(client(), memory.storage)
		await store.getState().load()
		return { store, ...memory }
	}

	it('restores a hidden app after a scan delta remapped the catalog', async () => {
		const { store, values } = await ready()
		store.getState().hideApp('code')
		expect(store.getState().hiddenAppIds).toEqual(['code'])
		expect(store.getState().undoable?.label).toBe('Hid Visual Studio Code')

		store.getState().applyDelta({
			generation: 2,
			upserted: [app('code', 'Visual Studio Code', 'development')],
			removedIds: ['chrome'],
			summary: { added: 0, removed: 1, updated: 1 },
		})

		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIds).toEqual([])
		expect(store.getState().hiddenAppIdentities).toEqual([])
		expect(store.getState().undoable).toBeNull()
		expect(store.getState().catalogGeneration).toBe(2)
		expect(JSON.parse(values.get(PREFERENCES_KEY) ?? '{}')).toMatchObject({
			hiddenAppIds: [],
		})
	})

	it('undoes only the latest change and then has nothing left to undo', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.getState().hideApp('chrome')

		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIds).toEqual(['code'])
		expect(store.getState().undo()).toEqual({
			ok: false,
			error: 'Nothing to undo',
		})
		expect(store.getState().hiddenAppIds).toEqual(['code'])
	})

	it('reverts a move, a category rename and a scenario edit', async () => {
		const { store } = await ready()
		const created = store.getState().createCategory('Work')
		if (!created.ok) throw new Error(created.error)

		store.getState().moveApp('code', created.id)
		expect(store.getState().undoable?.label).toBe(
			'Moved Visual Studio Code to Work',
		)
		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().categoryOverrides).toEqual({})

		store.getState().renameCategory(created.id, 'Office')
		expect(store.getState().undo()).toEqual({ ok: true })
		expect(
			store.getState().categories.find(entry => entry.id === created.id)
				?.label,
		).toBe('Work')

		const scenario = store.getState().createScenario('Morning')
		if (!scenario.ok) throw new Error(scenario.error)
		store.getState().addScenarioApp(scenario.id, 'launch', 'code')
		expect(store.getState().undoable?.label).toBe(
			'Added Visual Studio Code to Morning',
		)
		expect(store.getState().undo()).toEqual({ ok: true })
		expect(
			store.getState().scenarios.find(entry => entry.id === scenario.id)
				?.launchIdentities,
		).toEqual([])

		store.getState().deleteScenario(scenario.id)
		expect(store.getState().scenarios).toEqual([])
		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().scenarios.map(entry => entry.name)).toEqual([
			'Morning',
		])
	})

	it('cannot resurrect a deleted category through its previous rename undo', async () => {
		const { store } = await ready()
		const created = store.getState().createCategory('Work')
		if (!created.ok) throw new Error(created.error)
		store.getState().renameCategory(created.id, 'Office')
		store.getState().deleteCategory(created.id)

		expect(store.getState().undo().ok).toBe(false)
		expect(
			store
				.getState()
				.categories.some(category => category.id === created.id),
		).toBe(false)
		expect(store.getState().categoryOrder).not.toContain(created.id)
	})

	it('clears unresolved legacy overrides when deleting their category', async () => {
		const { store, values } = await ready()
		const created = store.getState().createCategory('Work')
		if (!created.ok) throw new Error(created.error)
		const document = JSON.parse(store.getState().exportPreferences())
		document.legacyCanonicalPreferences.categoryOverrides = {
			'legacy:only-match': created.id,
		}
		expect(
			store.getState().importPreferences(JSON.stringify(document)).ok,
		).toBe(true)
		store.getState().deleteCategory(created.id)
		store.getState().applyDelta({
			generation: 2,
			upserted: [
				{
					...app('new-app', 'New App'),
					canonicalIdentity: 'legacy:only-match',
					preferenceIdentity: 'durable:new',
				},
			],
			removedIds: [],
			summary: { added: 1, removed: 0, updated: 0 },
		})

		expect(store.getState().categoryOverrides).toEqual({})
		expect(store.getState().categoryOverrideIdentities).toEqual({})
		expect(
			JSON.parse(values.get(PREFERENCES_KEY) ?? '{}')
				.legacyCanonicalPreferences.categoryOverrides,
		).toEqual({})
	})

	it('preserves a later run stamp when undoing a scenario rename', async () => {
		const { store } = await ready()
		const scenario = store.getState().createScenario('Morning')
		if (!scenario.ok) throw new Error(scenario.error)
		store.getState().renameScenario(scenario.id, 'Office')
		store.getState().markScenarioRun(scenario.id)
		const lastRunAt = store.getState().scenarios[0].lastRunAt
		expect(lastRunAt).not.toBeNull()

		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().scenarios[0]).toMatchObject({
			name: 'Morning',
			lastRunAt,
		})
	})

	it('does not claim to undo a hidden mark after its identity was rekeyed', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.getState().applyDelta({
			generation: 2,
			upserted: [{ ...apps[0], preferenceIdentity: 'durable:code' }],
			removedIds: [],
			summary: { added: 0, removed: 0, updated: 1 },
		})

		expect(store.getState().hiddenAppIdentities).toEqual(['durable:code'])
		expect(store.getState().undoable).toBeNull()
		expect(store.getState().undo().ok).toBe(false)
	})

	it('does not claim to undo a hide after the app ID was remapped', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.getState().applyDelta({
			generation: 2,
			upserted: [
				{ ...apps[0], id: 'new-code', preferenceIdentity: 'code' },
			],
			removedIds: ['code'],
			summary: { added: 1, removed: 1, updated: 0 },
		})

		expect(store.getState().hiddenAppIds).toEqual(['new-code'])
		expect(store.getState().hiddenAppIdentities).toEqual(['code'])
		expect(store.getState().undoable).toBeNull()
		expect(store.getState().undo().ok).toBe(false)
	})

	it('does not claim to undo a category move after the app ID was remapped', async () => {
		const { store } = await ready()
		const category = store.getState().createCategory('Office')
		if (!category.ok) throw new Error(category.error)
		store.getState().moveApp('code', category.id)
		store.getState().applyDelta({
			generation: 2,
			upserted: [
				{ ...apps[0], id: 'new-code', preferenceIdentity: 'code' },
			],
			removedIds: ['code'],
			summary: { added: 1, removed: 1, updated: 0 },
		})

		expect(store.getState().categoryOverrides).toEqual({
			'new-code': category.id,
		})
		expect(store.getState().undoable).toBeNull()
	})

	it.each(['hide', 'move'] as const)(
		'does not claim to undo a %s after its old ID was reused by another volume',
		async action => {
			const { store } = await ready()
			const original = {
				...apps[0],
				preferenceIdentity: 'durable:original',
				volumeId: '12345678',
			}
			store.getState().applyDelta({
				generation: 2,
				upserted: [original],
				removedIds: [],
				summary: { added: 0, removed: 0, updated: 1 },
			})
			const category = store.getState().createCategory('Office')
			if (!category.ok) throw new Error(category.error)
			if (action === 'hide') store.getState().hideApp('code')
			else store.getState().moveApp('code', category.id)

			store.getState().applyDelta({
				generation: 3,
				upserted: [
					{
						...original,
						preferenceIdentity: 'durable:foreign',
						volumeId: '87654321',
					},
					{ ...original, id: 'moved-code' },
				],
				removedIds: [],
				summary: { added: 1, removed: 0, updated: 1 },
			})

			if (action === 'hide')
				expect(store.getState().hiddenAppIds).toEqual(['moved-code'])
			else
				expect(store.getState().categoryOverrides).toEqual({
					'moved-code': category.id,
				})
			expect(store.getState().undoable).toBeNull()
			expect(store.getState().undo().ok).toBe(false)
		},
	)

	it('preserves unrelated undo when another app ID was reused by a different volume', async () => {
		const { store } = await ready()
		const original = {
			...apps[1],
			preferenceIdentity: 'durable:original',
			volumeId: '12345678',
		}
		store.getState().applyDelta({
			generation: 2,
			upserted: [original],
			removedIds: [],
			summary: { added: 0, removed: 0, updated: 1 },
		})
		store.getState().hideApp('code')
		store.getState().applyDelta({
			generation: 3,
			upserted: [
				{
					...original,
					preferenceIdentity: 'durable:foreign',
					volumeId: '87654321',
				},
				{ ...original, id: 'moved-chrome' },
			],
			removedIds: [],
			summary: { added: 1, removed: 0, updated: 1 },
		})
		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIds).toEqual([])
	})

	it('keeps an undo when an unrelated app ID was remapped', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.getState().applyDelta({
			generation: 2,
			upserted: [
				{ ...apps[1], id: 'new-chrome', preferenceIdentity: 'chrome' },
			],
			removedIds: ['chrome'],
			summary: { added: 1, removed: 1, updated: 0 },
		})

		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIds).toEqual([])
	})

	it('retains a valid undo when an unrelated app identity is rekeyed', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.getState().applyDelta({
			generation: 2,
			upserted: [{ ...apps[1], preferenceIdentity: 'durable:chrome' }],
			removedIds: [],
			summary: { added: 0, removed: 0, updated: 1 },
		})

		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIdentities).toEqual([])
	})

	it.each(['rename', 'move'] as const)(
		'does not reintroduce a legacy drive category after its key migrated (%s)',
		async action => {
			const { store } = await ready()
			const driveApp = {
				...app('usb', 'USB Tool'),
				path: 'F:\\Tool.exe',
				scanFolder: 'F:\\',
				sourceKind: 'portable' as const,
			}
			store.getState().applyDelta({
				generation: 2,
				upserted: [driveApp],
				removedIds: [],
				summary: { added: 1, removed: 0, updated: 0 },
			})
			expect(
				store
					.getState()
					.categories.some(category => category.id === 'drive:f'),
			).toBe(true)
			if (action === 'rename')
				store.getState().renameCategory('drive:f', 'Toolkit')
			else {
				store.getState().moveApp('code', 'drive:f')
				store.getState().moveApp('code', 'utilities')
			}
			store.getState().applyDelta({
				generation: 3,
				upserted: [{ ...driveApp, volumeId: '12345678' }],
				removedIds: [],
				summary: { added: 0, removed: 0, updated: 1 },
			})
			expect(
				store
					.getState()
					.categories.some(
						category => category.id === 'drive:12345678',
					),
			).toBe(true)
			expect(
				store
					.getState()
					.categories.some(category => category.id === 'drive:f'),
			).toBe(false)
			expect(store.getState().undoable).toBeNull()
			expect(store.getState().undo().ok).toBe(false)
		},
	)

	it('preserves unrelated undo when a legacy drive category key migrates', async () => {
		const { store } = await ready()
		const driveApp = {
			...app('usb', 'USB Tool'),
			path: 'F:\\Tool.exe',
			scanFolder: 'F:\\',
			sourceKind: 'portable' as const,
		}
		store.getState().applyDelta({
			generation: 2,
			upserted: [driveApp],
			removedIds: [],
			summary: { added: 1, removed: 0, updated: 0 },
		})
		store.getState().hideApp('code')
		store.getState().applyDelta({
			generation: 3,
			upserted: [{ ...driveApp, volumeId: '12345678' }],
			removedIds: [],
			summary: { added: 0, removed: 0, updated: 1 },
		})
		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIds).toEqual([])
	})

	it('refuses to restore a category name that another category took meanwhile', async () => {
		const { store } = await ready()
		const created = store.getState().createCategory('Work')
		if (!created.ok) throw new Error(created.error)
		store.getState().renameCategory(created.id, 'Office')
		store.setState(state => ({
			categories: [
				...state.categories,
				{ id: 'custom:other', label: 'work', builtIn: false },
			],
		}))

		expect(store.getState().undo()).toEqual({
			ok: false,
			error: 'A category named Work already exists',
		})
		expect(
			store.getState().categories.find(entry => entry.id === created.id)
				?.label,
		).toBe('Office')
		expect(store.getState().undoable).not.toBeNull()
	})

	it('drops a stale entry when the preferences moved on by another route', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.setState(state => ({
			preferencesRevision: state.preferencesRevision + 1,
		}))

		const result = store.getState().undo()

		expect(result.ok).toBe(false)
		expect(store.getState().undoable).toBeNull()
		expect(store.getState().hiddenAppIds).toEqual(['code'])
	})

	it('survives an app that left the catalog and a change that was already reconciled away', async () => {
		const { store } = await ready()
		store.getState().hideApp('chrome')
		store.getState().applyDelta({
			generation: 2,
			upserted: [],
			removedIds: ['chrome'],
			summary: { added: 0, removed: 1, updated: 0 },
		})

		expect(store.getState().undo()).toEqual({ ok: true })
		expect(store.getState().hiddenAppIds).toEqual([])
		expect(store.getState().hiddenAppIdentities).toEqual([])
	})

	it('keeps the undone state in memory and says so when the write fails', async () => {
		const { store, storage } = await ready()
		store.getState().hideApp('code')
		expect(store.getState().preferencesPersisted).toBe(true)
		const write = storage.setItem
		storage.setItem = (key, value) => {
			if (key === PREFERENCES_KEY) throw new Error('quota exceeded')
			write(key, value)
		}

		const result = store.getState().undo()

		expect(result).toEqual({
			ok: false,
			error: 'Undone for this session, but the change could not be saved',
		})
		expect(store.getState().hiddenAppIds).toEqual([])
		expect(store.getState().preferencesPersisted).toBe(false)
		expect(store.getState().undoable).toBeNull()
	})

	it('forgets the undo when preferences are imported', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		const exported = store.getState().exportPreferences()

		expect(store.getState().importPreferences(exported)).toEqual({
			ok: true,
		})
		expect(store.getState().undoable).toBeNull()
		expect(store.getState().undo()).toEqual({
			ok: false,
			error: 'Nothing to undo',
		})
	})

	// Restore all on the Hidden page used to be one transaction per app, so Ctrl+Z brought back
	// only the last one; restoring a batch is one step and one undo.
	it('restores several hidden apps as one undoable step', async () => {
		const { store } = await ready()
		store.getState().hideApp('code')
		store.getState().hideApp('chrome')

		store.getState().restoreApps(['code', 'chrome'])
		expect(store.getState().hiddenAppIds).toEqual([])
		expect(store.getState().hiddenAppIdentities).toEqual([])
		expect(store.getState().undoable?.label).toBe('Restored 2 apps')

		expect(store.getState().undo()).toEqual({ ok: true })
		expect([...store.getState().hiddenAppIds].sort()).toEqual([
			'chrome',
			'code',
		])
	})

	it('records no undo for favorites, run marks or a change that changed nothing', async () => {
		const { store } = await ready()
		store.getState().toggleFavorite('code')
		expect(store.getState().undoable).toBeNull()

		store.getState().restoreApp('code')
		expect(store.getState().undoable).toBeNull()
	})
})
