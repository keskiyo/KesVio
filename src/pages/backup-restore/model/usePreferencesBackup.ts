import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type {
	BackupFeedback,
	PendingAction,
	PreferencesBackupActions,
	RecoveryFeedback,
} from '../types'

const MAX_PREFERENCES_BACKUP_BYTES = 8_388_608

export function usePreferencesBackup({
	onExport,
	onSaveExport,
	onValidateImport,
	onImport,
	hasLocalBackup,
	onRestore,
}: PreferencesBackupActions) {
	const inputRef = useRef<HTMLInputElement>(null)
	const importIntent = useRef(0)
	const exportIntent = useRef(0)
	useEffect(
		() => () => {
			importIntent.current += 1
			exportIntent.current += 1
		},
		[],
	)
	const [pending, setPending] = useState<PendingAction>(null)
	const [exporting, setExporting] = useState(false)
	const [reading, setReading] = useState(false)
	const [exportFeedback, setExportFeedback] = useState<BackupFeedback>({})
	const [recoveryFeedback, setRecoveryFeedback] =
		useState<RecoveryFeedback | null>(null)
	const localBackupAvailable = hasLocalBackup()

	async function exportSettings() {
		if (exporting) return
		const intent = ++exportIntent.current
		setExportFeedback({})
		setExporting(true)
		try {
			const source = onExport()
			if (
				new TextEncoder().encode(source).length >
				MAX_PREFERENCES_BACKUP_BYTES
			) {
				setExportFeedback({
					error: 'Settings are too large to export (8 MiB limit).',
				})
				return
			}
			const saved = await onSaveExport(source)
			if (intent === exportIntent.current && saved)
				setExportFeedback({ message: 'Settings exported.' })
		} catch {
			if (intent === exportIntent.current)
				setExportFeedback({ error: 'Settings could not be exported.' })
		} finally {
			if (intent === exportIntent.current) setExporting(false)
		}
	}

	async function selectImport(event: ChangeEvent<HTMLInputElement>) {
		const intent = ++importIntent.current
		setPending(null)
		setReading(false)
		const file = event.target.files?.[0]
		event.target.value = ''
		if (!file) return
		setRecoveryFeedback(null)
		if (file.size > MAX_PREFERENCES_BACKUP_BYTES) {
			setRecoveryFeedback({
				kind: 'import',
				error: 'The selected file is too large.',
			})
			return
		}
		setReading(true)
		try {
			const source = await file.text()
			if (intent !== importIntent.current) return
			const result = onValidateImport(source)
			if (!result.ok) {
				setRecoveryFeedback({ kind: 'import', error: result.error })
				return
			}
			setPending({ kind: 'import', source, name: file.name })
		} catch {
			if (intent === importIntent.current)
				setRecoveryFeedback({
					kind: 'import',
					error: 'The selected file could not be read.',
				})
		} finally {
			if (intent === importIntent.current) setReading(false)
		}
	}

	function requestRestore() {
		importIntent.current += 1
		setReading(false)
		setRecoveryFeedback(null)
		setPending({ kind: 'restore' })
	}

	function cancelPending() {
		importIntent.current += 1
		setReading(false)
		setPending(null)
	}

	function confirmPending() {
		if (!pending) return
		importIntent.current += 1
		const result =
			pending.kind === 'import' ? onImport(pending.source) : onRestore()
		setPending(null)
		if (result.ok) {
			setRecoveryFeedback({
				kind: pending.kind,
				message:
					pending.kind === 'import'
						? 'Settings imported.'
						: 'Local backup restored.',
				warning: result.warning,
			})
		} else setRecoveryFeedback({ kind: pending.kind, error: result.error })
	}

	return {
		inputRef,
		pending,
		exporting,
		reading,
		exportFeedback,
		recoveryFeedback,
		localBackupAvailable,
		exportSettings,
		selectImport,
		requestRestore,
		cancelPending,
		confirmPending,
	}
}
