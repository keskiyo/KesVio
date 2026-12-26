import { SECONDARY_CONTROL } from './buttonVariants'
import { type LucideIcon, TriangleAlert, Trash2, X } from 'lucide-react'
import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useModalDialog } from '../hooks/useModalDialog'
import type { ReactNode } from 'react'

const CONFIRM_SHAPE =
	'inline-flex min-h-9 min-w-0 items-center gap-2 rounded-lg px-4 py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50'

const CONFIRM_TONES = {
	danger: `danger-button ${CONFIRM_SHAPE} border border-(--category-red) bg-(--surface-inset) text-(--category-red) hover:bg-(--surface-raised) focus-visible:outline-(--category-red)`,
	calm: `utility-accent-button icon-follows-color ${CONFIRM_SHAPE} text-white focus-visible:outline-violet-300`,
}

interface ConfirmDialogProps {
	tone?: keyof typeof CONFIRM_TONES
	label: string
	title: string
	description: string
	confirmLabel: string
	confirmIcon?: LucideIcon
	closeLabel: string
	pending?: boolean
	confirmDisabled?: boolean
	children?: ReactNode
	onConfirm(): void
	onClose(): void
}

export function ConfirmDialog({
	tone = 'danger',
	label,
	title,
	description,
	confirmLabel,
	confirmIcon: ConfirmIcon = Trash2,
	closeLabel,
	pending = false,
	confirmDisabled = false,
	children,
	onConfirm,
	onClose,
}: ConfirmDialogProps) {
	const descriptionId = useId()
	const dialogRef = useRef<HTMLElement>(null)
	const cancelRef = useRef<HTMLButtonElement>(null)
	useModalDialog({ ref: dialogRef, initialFocusRef: cancelRef })

	return createPortal(
		<div className="motion-overlay fixed inset-0 z-500 grid place-items-center bg-slate-700/40 p-4 backdrop-blur-[2px]">
			<section
				ref={dialogRef}
				role="alertdialog"
				aria-modal="true"
				aria-label={label}
				aria-describedby={descriptionId}
				className="motion-panel flex max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] flex-col rounded-2xl border border-(--border-neutral) bg-(--surface-panel) p-5 text-(--text-primary) shadow-(--shadow-dialog)"
			>
				<div className="-m-1 min-h-0 overflow-y-auto overscroll-contain p-1 wrap-anywhere">
					<header className="flex items-start gap-3">
						<span
							className={`grid size-10 shrink-0 place-items-center rounded-xl border bg-(--surface-inset) ${tone === 'calm' ? 'border-(--border-neutral)' : 'border-(--category-orange)'}`}
						>
							{tone === 'calm' ? (
								<ConfirmIcon size={19} aria-hidden="true" />
							) : (
								<TriangleAlert size={19} aria-hidden="true" />
							)}
						</span>
						<div className="min-w-0 flex-1">
							<h2 className="text-base font-semibold">{title}</h2>
							<p
								id={descriptionId}
								className="mt-2 text-sm leading-6 text-(--text-muted)"
							>
								{description}
							</p>
						</div>
						<button
							type="button"
							aria-label={closeLabel}
							disabled={pending}
							onClick={onClose}
							className="grid size-8 shrink-0 place-items-center rounded-lg text-(--text-muted) hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong) disabled:opacity-50"
						>
							<X size={16} aria-hidden="true" />
						</button>
					</header>
					{children && (
						<div className="mt-5 rounded-xl border border-(--border-neutral) bg-(--surface-inset) p-4">
							{children}
						</div>
					)}
				</div>
				<footer className="mt-5 flex shrink-0 flex-wrap justify-end gap-2">
					<button
						ref={cancelRef}
						type="button"
						disabled={pending}
						onClick={onClose}
						className={
							SECONDARY_CONTROL +
							' inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 motion-reduce:transition-none'
						}
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={pending || confirmDisabled}
						onClick={onConfirm}
						className={CONFIRM_TONES[tone]}
					>
						<ConfirmIcon
							size={15}
							aria-hidden="true"
							className="shrink-0"
						/>
						<span className="min-w-0 wrap-anywhere">
							{confirmLabel}
						</span>
					</button>
				</footer>
			</section>
		</div>,
		document.body,
	)
}
