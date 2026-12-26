import {
	appIdentity,
	appTargetIdentity,
	type AppInfo,
} from '../../../entities/app'
import {
	hasPreferenceBackup,
	parsePreferenceImport,
	readPreferenceBackup,
	serializePreferences,
	type AppPreferencesV25,
	type PreferenceTransferResult,
} from '../preferences'
import { adoptCatalog } from '../catalogAdoption'
import { createPersistedChange } from '../transaction'
import { preferenceState, preferencesFromState } from '../preferenceState'
import type {
	AppState,
	GetAppState,
	RekeyPendingLaunches,
	SetAppState,
} from '../types'

interface PreferenceTransferOptions {
	set: SetAppState
	get: GetAppState
	storage: Storage
	rekeyPendingLaunches: RekeyPendingLaunches
}

type PreferenceTransferActions = Pick<
	AppState,
	| 'exportPreferences'
	| 'validatePreferencesImport'
	| 'importPreferences'
	| 'restorePreferencesBackup'
	| 'hasPreferencesBackup'
>

function uniqueIdentities(apps: AppInfo[]): Map<string, AppInfo | null> {
	const unique = new Map<string, AppInfo | null>()
	for (const app of apps) {
		const identity = appIdentity(app)
		unique.set(identity, unique.has(identity) ? null : app)
	}
	return unique
}

function liveIdentityRekeys(
	before: AppInfo[],
	after: AppInfo[],
): Map<string, string> {
	const original = uniqueIdentities(before)
	const current = uniqueIdentities(after)
	const rekeys = new Map<string, string>()
	for (const [index, app] of after.entries()) {
		const previous = before[index]
		if (
			!previous ||
			previous.id !== app.id ||
			appTargetIdentity(previous) !== appTargetIdentity(app)
		)
			continue
		const old = appIdentity(previous)
		const next = appIdentity(app)
		if (
			old !== next &&
			original.get(old) === previous &&
			current.get(next) === app
		)
			rekeys.set(old, next)
	}
	return rekeys
}
export function createPreferenceTransferActions({
	set,
	get,
	storage,
	rekeyPendingLaunches,
}: PreferenceTransferOptions): PreferenceTransferActions {
	const persistChange = createPersistedChange({
		set,
		get,
		storage,
		beforePublish: (before, candidate) => {
			const rekeys = liveIdentityRekeys(before.apps, candidate.apps)
			if (rekeys.size) rekeyPendingLaunches(rekeys, candidate.apps)
		},
	})
	function applyPreferences(
		preferences: AppPreferencesV25,
	): PreferenceTransferResult {
		const state = get()
		const candidate = { ...state, ...preferenceState(preferences) }
		const adopted = adoptCatalog(candidate, candidate.apps, false)
		const document = preferencesFromState({
			...candidate,
			...adopted.patch,
		})
		return persistChange({
			apps: adopted.patch.apps,
			...preferenceState(document),
			undoable: null,
			preferencesRevision: state.preferencesRevision + 1,
		})
	}

	return {
		exportPreferences() {
			return serializePreferences(preferencesFromState(get()))
		},
		validatePreferencesImport(source) {
			const result = parsePreferenceImport(source)
			return result.ok ? { ok: true } : result
		},
		importPreferences(source) {
			const result = parsePreferenceImport(source)
			return result.ok ? applyPreferences(result.preferences) : result
		},
		hasPreferencesBackup() {
			return hasPreferenceBackup(storage)
		},
		restorePreferencesBackup() {
			const result = readPreferenceBackup(storage)
			if (!result.ok) return result
			const applied = applyPreferences(result.preferences)
			if (!applied.ok || !result.warning) return applied
			return {
				ok: true,
				warning: [result.warning, applied.warning]
					.filter(Boolean)
					.join(' '),
			}
		},
	}
}
