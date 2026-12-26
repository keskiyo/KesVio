export type PreferenceTransferResult =
	{ ok: true; warning?: string } | { ok: false; error: string }

export interface PreferencesBackupActions {
	onExport(): string
	onSaveExport(contents: string): Promise<boolean>
	onValidateImport(source: string): PreferenceTransferResult
	onImport(source: string): PreferenceTransferResult
	hasLocalBackup(): boolean
	onRestore(): PreferenceTransferResult
}

export type PendingAction =
	| { kind: 'import'; source: string; name: string }
	| { kind: 'restore' }
	| null

export interface BackupFeedback {
	message?: string
	error?: string
	warning?: string | undefined
}

export type RecoveryFeedback = BackupFeedback & { kind: 'import' | 'restore' }

export interface BackupConfirmationProps {
	question: string
	confirmLabel: string
	onCancel(): void
	onConfirm(): void
}

export interface ExportSettingsCardProps {
	exporting: boolean
	feedback: BackupFeedback
	onExport(): Promise<void>
}
