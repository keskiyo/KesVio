import { savePreferences } from './preferences'
import { preferencesFromState } from './preferenceState'
import type { GetAppState, PersistPreferences, SetAppState } from './types'

interface PersistOptions {
	set: SetAppState
	get: GetAppState
	storage: Storage
}

export function createPersist({
	set,
	get,
	storage,
}: PersistOptions): PersistPreferences {
	return () => {
		const state = get()
		const result = savePreferences(storage, preferencesFromState(state))
		const warning = result.ok
			? (result.warning ??
				(result.backupUpdated ? null : state.preferencesBackupWarning))
			: state.preferencesBackupWarning
		if (
			result.ok !== state.preferencesPersisted ||
			warning !== state.preferencesBackupWarning
		) {
			set({
				preferencesPersisted: result.ok,
				preferencesBackupWarning: warning,
			})
		}
	}
}
