import {
	ACTION_BUTTON_PRIMARY,
	ACTION_BUTTON_NEUTRAL,
} from '../../../shared/ui/buttonVariants'
import { useEffect, useId, useRef } from 'react'
import type { BackupConfirmationProps } from '../types'

export function BackupConfirmation({
	question,
	confirmLabel,
	returnFocusRef,
	onCancel,
	onConfirm,
}: BackupConfirmationProps) {
	const confirmationRef = useRef<HTMLDivElement>(null)
	const questionId = useId()

	useEffect(() => {
		confirmationRef.current?.focus()
	}, [])

	function cancel() {
		onCancel()
		returnFocusRef.current?.focus()
	}

	return (
		<div
			ref={confirmationRef}
			role="group"
			tabIndex={-1}
			aria-labelledby={questionId}
			className="mt-4 grid min-w-0 gap-3 rounded-xl border border-(--border-neutral) bg-(--surface-panel) p-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong)"
		>
			<p
				id={questionId}
				className="min-w-0 text-sm leading-5 wrap-anywhere text-(--text-primary)"
			>
				{question}
			</p>
			<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
				<button
					type="button"
					onClick={cancel}
					className={ACTION_BUTTON_NEUTRAL}
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={onConfirm}
					className={ACTION_BUTTON_PRIMARY}
				>
					{confirmLabel}
				</button>
			</div>
		</div>
	)
}
