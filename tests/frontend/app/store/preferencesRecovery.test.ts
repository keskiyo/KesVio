import { createAppStore } from '../../../../src/app/store/appStore'
import type { AppsClient } from '../../../../src/entities/app'
import { describe, expect, it } from 'vitest'
import {
	CURRENT_PREFERENCES_VERSION,
	DEFAULT_PREFERENCES,
	parsePreferenceImport,
	hasPreferenceBackup,
	readPreferenceBackup,
	PREFERENCES_BACKUP_KEY,
	PREFERENCES_KEY,
	readPreferences,
	serializePreferences,
	savePreferences,
} from '../../../../src/app/store/preferences'

function storageWith(primary: string, backup: string) {
	const values = new Map([
		[PREFERENCES_KEY, primary],
		[PREFERENCES_BACKUP_KEY, backup],
	])
	let rejectedKey: string | null = null
	const storage: Storage = {
		get length() {
			return values.size
		},
		clear: () => values.clear(),
		key: index => [...values.keys()][index] ?? null,
		removeItem: key => {
			values.delete(key)
		},
		getItem: key => values.get(key) ?? null,
		setItem: (key, value) => {
			if (key === rejectedKey) throw new Error('Storage write denied')
			values.set(key, value)
		},
	}
	return {
		storage,
		values,
		reject: (key: string | null) => {
			rejectedKey = key
		},
	}
}

const saved = serializePreferences({
	...DEFAULT_PREFERENCES,
	favoriteAppIds: ['keep'],
	hiddenAppIds: ['hidden'],
	categories: [
		...DEFAULT_PREFERENCES.categories,
		{ id: 'custom:work', label: 'Work', builtIn: false },
	],
	scenarios: [
		{
			id: 'scenario-work',
			name: 'Work',
			launchIdentities: ['identity:editor'],
			closeIdentities: [],
			createdAt: null,
		},
	],
	unknownFields: { futureOption: 'preserve' },
})

const expectedSaved = {
	favoriteAppIds: ['keep'],
	hiddenAppIds: ['hidden'],
	categories: expect.arrayContaining([
		expect.objectContaining({ id: 'custom:work', label: 'Work' }),
	]),
	scenarios: [
		expect.objectContaining({
			id: 'scenario-work',
			name: 'Work',
			launchIdentities: ['identity:editor'],
		}),
	],
	unknownFields: { futureOption: 'preserve' },
}

const mixedMalformed = [
	{ catalogDensity: 'compact', favoriteAppIds: false, scenarios: {} },
	{ favoriteAppIds: [false] },
	{ categoryOverrides: { app: false } },
	{
		scenarios: [
			{ id: 'scenario-work', name: 'Work', launchIdentities: [false] },
		],
	},
	{ firstSeenAt: { app: 'yesterday' } },
	{ categories: [false] },
	{ trayPins: [{ kind: 'app', identity: false, label: 'Editor' }] },
	{
		savedFilters: [
			{ id: 'filter:test', name: 'Test', criteria: { sources: [false] } },
		],
	},
	{ legacyCanonicalPreferences: { favorite: false } },
]
describe('preference recovery lifecycle', () => {
	it.each(mixedMalformed)(
		'does not trust mixed malformed v25 fields: %j',
		document => {
			const malformed = JSON.stringify({
				version: CURRENT_PREFERENCES_VERSION,
				...document,
			})
			const { storage, values } = storageWith(malformed, saved)
			expect(readPreferences(storage)).toMatchObject(expectedSaved)
			expect(savePreferences(storage, readPreferences(storage)).ok).toBe(
				true,
			)
			expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(saved)
			const explicit = storageWith(saved, malformed)
			expect(hasPreferenceBackup(explicit.storage)).toBe(false)
			expect(readPreferenceBackup(explicit.storage).ok).toBe(false)
			expect(explicit.values.get(PREFERENCES_KEY)).toBe(saved)
			expect(parsePreferenceImport(malformed).ok).toBe(true)
		},
	)

	it('still accepts current sparse preferences and previous-schema normalization', () => {
		const current = JSON.stringify({
			version: CURRENT_PREFERENCES_VERSION,
			catalogDensity: 'compact',
			favoriteAppIds: ['current'],
		})
		const previous = JSON.stringify({
			version: CURRENT_PREFERENCES_VERSION - 1,
			favoriteAppIds: ['previous', false],
		})
		expect(
			readPreferences(storageWith(current, saved).storage).favoriteAppIds,
		).toEqual(['current'])
		expect(
			readPreferences(storageWith(previous, saved).storage)
				.favoriteAppIds,
		).toEqual(['previous'])
	})
	it.each([
		{ version: CURRENT_PREFERENCES_VERSION },
		{
			version: CURRENT_PREFERENCES_VERSION,
			favoriteAppIds: false,
			categoryOverrides: 'broken',
			scenarios: {},
			launchHistorySince: {},
		},
	])(
		'does not rotate malformed supported primary into a valid backup: %j',
		document => {
			const { storage, values } = storageWith(
				JSON.stringify(document),
				saved,
			)
			expect(readPreferences(storage)).toMatchObject(expectedSaved)
			expect(savePreferences(storage, readPreferences(storage)).ok).toBe(
				true,
			)
			expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(saved)
			values.set(PREFERENCES_KEY, '{broken-again')
			expect(readPreferences(storage)).toMatchObject(expectedSaved)
		},
	)

	it.each([
		{ version: CURRENT_PREFERENCES_VERSION },
		{ version: CURRENT_PREFERENCES_VERSION, favoriteAppIds: false },
	])('does not offer an unusable supported local backup: %j', document => {
		const backup = JSON.stringify(document)
		const { storage, values } = storageWith(saved, backup)
		expect(hasPreferenceBackup(storage)).toBe(false)
		expect(readPreferenceBackup(storage)).toEqual({
			ok: false,
			error: 'The local backup is not a valid preferences document.',
		})
		expect(values.get(PREFERENCES_KEY)).toBe(saved)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
		expect(parsePreferenceImport(backup).ok).toBe(true)
	})

	it('rejects a future local backup with the version-specific message', () => {
		const backup = JSON.stringify({
			version: CURRENT_PREFERENCES_VERSION + 1,
		})
		const { storage } = storageWith(saved, backup)
		expect(hasPreferenceBackup(storage)).toBe(false)
		expect(readPreferenceBackup(storage)).toEqual({
			ok: false,
			error: 'This backup was created by a newer version of KesVio.',
		})
	})

	it('accepts sparse supported historical storage and explicit sparse imports', () => {
		const sparse = JSON.stringify({
			version: 1,
			favoriteAppIds: ['legacy'],
		})
		const { storage } = storageWith(sparse, saved)
		expect(readPreferences(storage).favoriteAppIds).toEqual(['legacy'])
		expect(parsePreferenceImport(JSON.stringify({ version: 1 })).ok).toBe(
			true,
		)
	})

	it('protects version-only future documents in either slot', () => {
		const future = JSON.stringify({
			version: CURRENT_PREFERENCES_VERSION + 1,
		})
		for (const [primary, backup] of [
			[future, saved],
			[saved, future],
			['{broken', future],
		]) {
			const { storage, values } = storageWith(primary, backup)
			expect(savePreferences(storage, readPreferences(storage)).ok).toBe(
				false,
			)
			expect(values.get(PREFERENCES_KEY)).toBe(primary)
			expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(backup)
		}
	})
	it.each(['null', '[]', '42', '{}', '{broken', '{"version":"19"}'])(
		'recovers a valid backup behind invalid primary %s',
		primary => {
			const { storage } = storageWith(primary, saved)
			expect(readPreferences(storage)).toMatchObject(expectedSaved)
		},
	)

	it('keeps the recovered backup when the next primary write fails', () => {
		const { storage, values, reject } = storageWith('{broken', saved)
		const recovered = readPreferences(storage)
		reject(PREFERENCES_KEY)
		expect(savePreferences(storage, recovered).ok).toBe(false)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(saved)
		expect(readPreferences(storage)).toEqual(recovered)
	})

	it('keeps the recovered backup after a successful write and later corruption', () => {
		const { storage, values } = storageWith('{broken', saved)
		expect(savePreferences(storage, readPreferences(storage)).ok).toBe(true)
		values.set(PREFERENCES_KEY, '{broken-again')
		expect(readPreferences(storage)).toMatchObject(expectedSaved)
	})

	it('retains the previous backup when reading the primary is denied', () => {
		const { storage, values } = storageWith(saved, saved)
		storage.getItem = key => {
			if (key === PREFERENCES_KEY) throw new Error('Storage read denied')
			return values.get(key) ?? null
		}
		expect(readPreferences(storage)).toMatchObject(expectedSaved)
		expect(savePreferences(storage, DEFAULT_PREFERENCES).ok).toBe(false)
		expect(values.get(PREFERENCES_KEY)).toBe(saved)
	})

	it('preserves legacy unversioned marks through load and rotation', () => {
		const legacy = JSON.stringify({ favoriteAppIds: ['legacy'] })
		const { storage, values } = storageWith(legacy, saved)
		expect(readPreferences(storage).favoriteAppIds).toEqual(['legacy'])
		expect(savePreferences(storage, readPreferences(storage)).ok).toBe(true)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(legacy)
	})

	it('reports failed backup rotation after reload until a subsequent rotation succeeds', () => {
		const { storage, values, reject } = storageWith(saved, saved)
		const first = createAppStore({} as AppsClient, storage)
		reject(PREFERENCES_BACKUP_KEY)
		first.getState().setCatalogDensity('comfortable')
		expect(first.getState().preferencesBackupWarning).toBeTruthy()
		expect(first.getState().preferencesPersisted).toBe(true)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(saved)
		const reloaded = createAppStore({} as AppsClient, storage)
		expect(reloaded.getState().catalogDensity).toBe('comfortable')
		expect(reloaded.getState().preferencesBackupWarning).toBeTruthy()
		reject(null)
		reloaded.getState().setCatalogDensity('dense')
		expect(JSON.parse(values.get(PREFERENCES_BACKUP_KEY)!)).toMatchObject({
			catalogDensity: 'comfortable',
		})
		expect(reloaded.getState().preferencesBackupWarning).toBeNull()
		expect(
			createAppStore({} as AppsClient, storage).getState()
				.preferencesBackupWarning,
		).toBeNull()
	})

	it('does not claim persistence across reload when marker storage is also denied', () => {
		const { storage, values } = storageWith(saved, saved)
		const write = storage.setItem
		storage.setItem = (key, value) => {
			if (key !== PREFERENCES_KEY) throw new Error('storage denied')
			write(key, value)
		}
		const store = createAppStore({} as AppsClient, storage)
		store.getState().setCatalogDensity('comfortable')
		expect(store.getState().preferencesBackupWarning).toBeTruthy()
		expect(store.getState().preferencesPersisted).toBe(true)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(saved)
		expect(
			createAppStore({} as AppsClient, storage).getState()
				.preferencesBackupWarning,
		).toBeNull()
	})

	it('does not leave a new pending marker when primary replacement itself fails', () => {
		const { storage, values, reject } = storageWith(saved, saved)
		const store = createAppStore({} as AppsClient, storage)
		reject(PREFERENCES_KEY)
		store.getState().setCatalogDensity('comfortable')
		expect(store.getState().preferencesPersisted).toBe(false)
		expect(values.get(PREFERENCES_KEY)).toBe(saved)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(saved)
		expect(
			createAppStore({} as AppsClient, storage).getState()
				.preferencesBackupWarning,
		).toBeNull()
	})

	it('keeps primary readable when backup rotation is denied', () => {
		const { storage, reject } = storageWith(saved, saved)
		reject(PREFERENCES_BACKUP_KEY)
		savePreferences(storage, {
			...DEFAULT_PREFERENCES,
			favoriteAppIds: ['new'],
		})
		expect(readPreferences(storage).favoriteAppIds).toEqual(['new'])
	})
	it('restores a rotated unversioned local backup explicitly and preserves external version validation', () => {
		const legacy = JSON.stringify({ favoriteAppIds: ['legacy'] })
		const { storage, values, reject } = storageWith(legacy, saved)
		const store = createAppStore({} as AppsClient, storage)
		store.getState().setCatalogDensity('dense')
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(legacy)
		expect(parsePreferenceImport(legacy).ok).toBe(false)
		expect(store.getState().hasPreferencesBackup()).toBe(true)
		const before = store.getState()
		const current = values.get(PREFERENCES_KEY)
		reject(PREFERENCES_KEY)
		expect(store.getState().restorePreferencesBackup().ok).toBe(false)
		expect(store.getState()).toBe(before)
		expect(values.get(PREFERENCES_KEY)).toBe(current)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(legacy)
		reject(null)
		expect(store.getState().restorePreferencesBackup().ok).toBe(true)
		expect(store.getState().catalogDensity).toBe(
			readPreferences(storageWith('{broken', legacy).storage)
				.catalogDensity,
		)
		expect(values.get(PREFERENCES_BACKUP_KEY)).toBe(current)
		expect(
			createAppStore({} as AppsClient, storage).getState().favoriteAppIds,
		).toEqual(['legacy'])
	})
})
