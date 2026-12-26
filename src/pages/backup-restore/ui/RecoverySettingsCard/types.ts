import type { ChangeEvent, RefObject } from 'react'
import type { PendingAction, RecoveryFeedback } from '../../types'

export interface RecoverySettingsCardProps {
	inputRef: RefObject<HTMLInputElement>
	pending: PendingAction
	reading: boolean
	feedback: RecoveryFeedback | null
	localBackupAvailable: boolean
	onSelect(event: ChangeEvent<HTMLInputElement>): Promise<void>
	onRequestRestore(): void
	onCancel(): void
	onConfirm(): void
}

export type ImportRecoveryMethodProps = Pick<
	RecoverySettingsCardProps,
	| 'inputRef'
	| 'pending'
	| 'reading'
	| 'feedback'
	| 'onSelect'
	| 'onCancel'
	| 'onConfirm'
>

export type LocalRecoveryMethodProps = Pick<
	RecoverySettingsCardProps,
	| 'pending'
	| 'localBackupAvailable'
	| 'feedback'
	| 'onRequestRestore'
	| 'onCancel'
	| 'onConfirm'
>
