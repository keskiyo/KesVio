import { Upload } from 'lucide-react'
import { ACTION_BUTTON_NEUTRAL } from '../../../../shared/ui/buttonVariants'
import { BackupConfirmation } from '../BackupConfirmation'
import { BackupFeedback } from '../BackupFeedback'
import { useRecoveryFocus } from './useRecoveryFocus'
import type { ImportRecoveryMethodProps } from './types'

export function ImportRecoveryMethod({
	inputRef,
	pending,
	reading,
	feedback,
	onSelect,
	onCancel,
	onConfirm,
}: ImportRecoveryMethodProps) {
	const { triggerRef, headingRef, finish } = useRecoveryFocus()
	return (
		<section aria-labelledby="file-recovery-title" className="pb-5">
			<div className="flex items-start gap-3">
				<Upload
					size={18}
					aria-hidden="true"
					className="mt-0.5 shrink-0 text-(--accent-strong)"
				/>
				<div className="min-w-0">
					<h3
						id="file-recovery-title"
						ref={headingRef}
						tabIndex={-1}
						className="rounded text-sm font-semibold text-(--text-primary) focus-visible:outline-2 focus-visible:outline-(--accent-strong)"
					>
						From a backup file
					</h3>
					<p className="mt-1 text-xs leading-5 text-(--text-muted)">
						KesVio checks the file before import.
					</p>
				</div>
			</div>
			<div className="mt-4 grid sm:flex sm:justify-end">
				<button
					ref={triggerRef}
					type="button"
					onClick={() => inputRef.current?.click()}
					aria-busy={reading}
					className={ACTION_BUTTON_NEUTRAL}
				>
					<Upload size={16} aria-hidden="true" />
					Choose backup
				</button>
			</div>
			<input
				ref={inputRef}
				type="file"
				tabIndex={-1}
				accept="application/json,.json"
				aria-label="Choose settings backup"
				onChange={event => void onSelect(event)}
				className="sr-only"
			/>
			{reading && (
				<p role="status" className="mt-3 text-sm text-(--text-muted)">
					Reading backup...
				</p>
			)}
			<BackupFeedback
				feedback={feedback?.kind === 'import' ? feedback : undefined}
			/>
			{pending?.kind === 'import' && (
				<BackupConfirmation
					question={`Replace current settings with “${pending.name}”?`}
					confirmLabel="Import backup"
					onCancel={() => finish(onCancel)}
					onConfirm={() => finish(onConfirm)}
				/>
			)}
		</section>
	)
}
