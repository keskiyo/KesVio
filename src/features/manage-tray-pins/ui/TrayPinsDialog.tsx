import { X } from 'lucide-react'
import { useRef, useState } from 'react'
import type { AppInfo } from '../../../entities/app'
import type { Scenario } from '../../../entities/scenario'
import {
	MAX_TRAY_PINS,
	trayPinKey,
	type TrayPin,
} from '../../../entities/system'
import { useModalDialog } from '../../../shared/hooks/useModalDialog'
import {
	ACTION_BUTTON_PRIMARY,
	ACTION_BUTTON_NEUTRAL,
	ICON_BUTTON,
} from '../../../shared/ui/buttonVariants'

import { PinnedAction } from './PinnedAction'
import { TrayPinPicker } from './TrayPinPicker'

export interface TrayPinsDialogProps {
	pins: TrayPin[]
	apps: AppInfo[]
	scenarios: Scenario[]
	onSave(pins: TrayPin[]): void
	onClose(): void
}

export function TrayPinsDialog({
	pins,
	apps,
	scenarios,
	onSave,
	onClose,
}: TrayPinsDialogProps) {
	const root = useRef<HTMLElement>(null)
	const input = useRef<HTMLInputElement>(null)
	const [draft, setDraft] = useState(pins)
	useModalDialog({ ref: root, initialFocusRef: input, onDismiss: onClose })

	function move(index: number, step: number) {
		setDraft(current => {
			const next = [...current]
			const pin = next[index]
			if (!pin || index + step < 0 || index + step >= next.length)
				return current
			next.splice(index, 1)
			next.splice(index + step, 0, pin)
			return next
		})
	}

	return (
		<div
			className="motion-overlay fixed inset-0 z-500 grid place-items-center bg-slate-700/40 p-3 backdrop-blur-[2px]"
			onMouseDown={event => {
				if (event.target === event.currentTarget) onClose()
			}}
		>
			<section
				ref={root}
				role="dialog"
				aria-modal="true"
				aria-labelledby="tray-pins-title"
				className="motion-panel flex max-h-[calc(100dvh-1.5rem)] w-full max-w-xl flex-col rounded-2xl border border-(--border-neutral) bg-(--surface-panel) p-4 text-(--text-primary) shadow-(--shadow-dialog)"
			>
				<header className="flex items-start gap-2">
					<div className="min-w-0 flex-1">
						<h2
							id="tray-pins-title"
							className="text-base font-semibold"
						>
							Tray pins
						</h2>
						<p className="mt-1 text-sm text-(--text-muted)">
							Pin up to three apps or scenarios to the top of the
							tray menu.
						</p>
					</div>
					<button
						type="button"
						className={ICON_BUTTON}
						aria-label="Close tray pins"
						onClick={onClose}
					>
						<X size={15} aria-hidden="true" />
					</button>
				</header>
				<div className="mt-3 min-h-0 overflow-y-auto overscroll-contain">
					<ol aria-label="Pinned actions" className="space-y-2">
						{draft.map((pin, index) => (
							<PinnedAction
								key={trayPinKey(pin)}
								label={pin.label}
								onMoveUp={
									index > 0
										? () => move(index, -1)
										: undefined
								}
								onMoveDown={
									index + 1 < draft.length
										? () => move(index, 1)
										: undefined
								}
								onRemove={() => {
									setDraft(current =>
										current.filter(
											item =>
												trayPinKey(item) !==
												trayPinKey(pin),
										),
									)
									input.current?.focus()
								}}
							/>
						))}
					</ol>
					<TrayPinPicker
						inputRef={input}
						apps={apps}
						scenarios={scenarios}
						draft={draft}
						onAdd={pin =>
							setDraft(current =>
								current.length < MAX_TRAY_PINS &&
								!current.some(
									entry =>
										trayPinKey(entry) === trayPinKey(pin),
								)
									? [...current, pin]
									: current,
							)
						}
					/>
				</div>
				<div className="mt-3 flex justify-end gap-2">
					<button
						type="button"
						className={ACTION_BUTTON_NEUTRAL}
						onClick={onClose}
					>
						Cancel
					</button>
					<button
						type="button"
						className={ACTION_BUTTON_PRIMARY}
						onClick={() => {
							onSave(draft)
							onClose()
						}}
					>
						Save pins
					</button>
				</div>
			</section>
		</div>
	)
}
