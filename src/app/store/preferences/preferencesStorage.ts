import { normalizePreferences } from './preferencesNormalize'
import { parseStoredPreferences } from './preferencesDocument'
import { hasDuplicateCategoryIds } from './preferencesFields'
import {
	type AppPreferencesV25,
	CURRENT_PREFERENCES_VERSION,
	PREFERENCES_BACKUP_KEY,
	PREFERENCES_KEY,
	type PreferenceImportResult,
	type PreferenceTransferResult,
} from './preferencesSchema'

export function serializePreferences(preferences: AppPreferencesV25): string {
	const { unknownFields = {}, ...knownFields } = preferences
	return JSON.stringify({ ...unknownFields, ...knownFields })
}

export function parsePreferenceImport(
	source: string,
	recoverDuplicates = false,
): PreferenceImportResult {
	try {
		const value: unknown = JSON.parse(source)
		if (!value || typeof value !== 'object' || Array.isArray(value)) {
			return {
				ok: false,
				error: 'The selected file is not a KesVio backup.',
			}
		}
		const version = (value as { version?: unknown }).version
		if (
			typeof version !== 'number' ||
			!Number.isSafeInteger(version) ||
			version < 1
		) {
			return {
				ok: false,
				error: 'The selected file is not a KesVio backup.',
			}
		}
		if (version > CURRENT_PREFERENCES_VERSION) {
			return {
				ok: false,
				error: 'This backup was created by a newer version of KesVio.',
			}
		}
		return normalizeImportedDocument(
			value as Record<string, unknown>,
			recoverDuplicates,
		)
	} catch {
		return {
			ok: false,
			error: 'The selected file is not a KesVio backup.',
		}
	}
}

function normalizeImportedDocument(
	value: Record<string, unknown>,
	recoverDuplicates: boolean,
): PreferenceImportResult {
	const duplicates = hasDuplicateCategoryIds(value.categories)
	if (duplicates && !recoverDuplicates)
		return {
			ok: false,
			error: 'The selected file contains duplicate category IDs.',
		}
	return {
		ok: true,
		preferences: normalizePreferences(value),
		...(duplicates
			? {
					warning:
						'Duplicate category IDs were repaired by keeping their first definition.',
				}
			: {}),
	}
}

export function readPreferenceBackup(storage: Storage): PreferenceImportResult {
	try {
		const source = storage.getItem(PREFERENCES_BACKUP_KEY)
		if (!source)
			return { ok: false, error: 'No local backup is available yet.' }
		const document = parseStoredPreferences(source)
		if (!document)
			return {
				ok: false,
				error: 'The local backup is not a valid preferences document.',
			}
		if (isNewer(document)) return parsePreferenceImport(source, true)
		return normalizeImportedDocument(document, true)
	} catch {
		return { ok: false, error: 'The local backup could not be read.' }
	}
}

export function hasPreferenceBackup(storage: Storage): boolean {
	return readPreferenceBackup(storage).ok
}

export function readPreferences(storage: Storage): AppPreferencesV25 {
	return (
		readSlot(storage, PREFERENCES_KEY) ??
		readSlot(storage, PREFERENCES_BACKUP_KEY) ??
		normalizePreferences(null)
	)
}

function readSlot(storage: Storage, key: string): AppPreferencesV25 | null {
	try {
		const value = storage.getItem(key)
		const document = value ? parseStoredPreferences(value) : null
		return document ? normalizePreferences(document) : null
	} catch {
		return null
	}
}

function isNewer(document: Record<string, unknown> | null): boolean {
	return (
		typeof document?.version === 'number' &&
		document.version > CURRENT_PREFERENCES_VERSION
	)
}

const BACKUP_PENDING_KEY = 'kesvio.preferences.v1.backup-pending'
const BACKUP_WARNING =
	'Settings saved, but the previous settings could not be kept as a local backup.'

export function readPreferenceBackupWarning(storage: Storage): string | null {
	try {
		return storage.getItem(BACKUP_PENDING_KEY) === 'pending'
			? 'Local backup rotation could not be confirmed. Settings may be newer than the local backup.'
			: null
	} catch {
		return null
	}
}

function setBackupPending(storage: Storage, pending: boolean): boolean {
	try {
		storage.setItem(BACKUP_PENDING_KEY, pending ? 'pending' : '')
		return true
	} catch {
		return false
	}
}

export function savePreferences(
	storage: Storage,
	preferences: AppPreferencesV25,
): PreferenceTransferResult & { backupUpdated?: true } {
	try {
		const current = storage.getItem(PREFERENCES_KEY)
		const backup = storage.getItem(PREFERENCES_BACKUP_KEY)
		const document = current ? parseStoredPreferences(current) : null
		if (
			isNewer(document) ||
			isNewer(backup ? parseStoredPreferences(backup) : null)
		) {
			return {
				ok: false,
				error: 'Settings cannot be replaced by this version of KesVio.',
			}
		}
		const serialized = serializePreferences(preferences)
		if (current === serialized) return { ok: true }
		const rotate = !!(current && document)
		const pendingBefore =
			rotate && readPreferenceBackupWarning(storage) !== null
		const marked = rotate && setBackupPending(storage, true)
		try {
			storage.setItem(PREFERENCES_KEY, serialized)
		} catch (error) {
			if (marked && !pendingBefore) setBackupPending(storage, false)
			throw error
		}
		if (current && rotate) {
			try {
				storage.setItem(PREFERENCES_BACKUP_KEY, current)
			} catch {
				return { ok: true, warning: BACKUP_WARNING }
			}
			if ((marked || pendingBefore) && !setBackupPending(storage, false))
				return {
					ok: true,
					backupUpdated: true,
					warning:
						'Settings and local backup were saved, but backup status could not be updated.',
				}
			return { ok: true, backupUpdated: true }
		}
		return { ok: true }
	} catch {
		return {
			ok: false,
			error: 'Settings could not be saved. Existing settings were not replaced.',
		}
	}
}
