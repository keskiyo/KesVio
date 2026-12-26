import { savePreferences, type PreferenceTransferResult } from './preferences'
import { preferencesFromState } from './preferenceState'
import { snapshotForUndo, undoPatch } from './undo'
import type {
	AppState,
	GetAppState,
	PersistPreferences,
	RunTransaction,
	SetAppState,
} from './types'

interface TransactionOptions {
	set: SetAppState
	get: GetAppState
	persist: PersistPreferences
}

export function createTransaction({
	set,
	get,
	persist,
}: TransactionOptions): RunTransaction {
	return (label, change) => {
		const before = snapshotForUndo(get())
		change()
		const patch = undoPatch(before, snapshotForUndo(get()))
		if (!patch) return
		set(state => {
			const revision = state.preferencesRevision + 1
			return {
				preferencesRevision: revision,
				undoable: { label, revision, patch },
			}
		})
		persist()
	}
}

export type PersistedChange = (
	change: Partial<AppState>,
	label?: string,
) => PreferenceTransferResult

export function createPersistedChange({
	set,
	get,
	storage,
	beforePublish,
}: Pick<TransactionOptions, 'set' | 'get'> & {
	storage: Storage
	beforePublish?: (before: AppState, candidate: AppState) => void
}): PersistedChange {
	return (change, label) => {
		const before = get()
		const candidate = { ...before, ...change }
		const patch =
			label &&
			undoPatch(snapshotForUndo(before), snapshotForUndo(candidate))
		const result = savePreferences(storage, preferencesFromState(candidate))
		if (!result.ok) return result
		beforePublish?.(before, candidate)
		const revision = before.preferencesRevision + 1
		set({
			...change,
			...(patch && label
				? {
						preferencesRevision: revision,
						undoable: { label, revision, patch },
					}
				: {}),
			preferencesPersisted: true,
			preferencesBackupWarning:
				result.warning ??
				(result.backupUpdated ? null : before.preferencesBackupWarning),
		})
		return result.warning
			? { ok: true, warning: result.warning }
			: { ok: true }
	}
}
