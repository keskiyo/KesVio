export { normalizePreferences } from './preferences/preferencesNormalize'
export {
	type AppPreferencesV25,
	CURRENT_PREFERENCES_VERSION,
	DEFAULT_PREFERENCES,
	type LegacyCanonicalPreferences,
	PREFERENCES_BACKUP_KEY,
	PREFERENCES_KEY,
	type PreferenceImportResult,
	type PreferenceTransferResult,
} from './preferences/preferencesSchema'
export {
	hasPreferenceBackup,
	parsePreferenceImport,
	readPreferenceBackup,
	readPreferences,
	readPreferenceBackupWarning,
	savePreferences,
	serializePreferences,
} from './preferences/preferencesStorage'
