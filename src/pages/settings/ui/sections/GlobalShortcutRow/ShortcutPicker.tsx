import { useState } from 'react'
import { ACTION_BUTTON_NEUTRAL } from '../../../../../shared/ui/buttonVariants'
import { SHORTCUT_MODIFIERS } from './data'
import { validateBinding } from './binding'
import type { CaptureResult } from './types'

const keys = [
	...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', key => 'Key' + key),
	...Array.from('0123456789', key => 'Digit' + key),
	...Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)),
]

export function ShortcutPicker({
	onReview,
}: {
	onReview: (result: CaptureResult) => void
}) {
	const [binding, setBinding] = useState({
		ctrl: false,
		shift: false,
		win: false,
		alt: false,
		key: '',
	})
	return (
		<div className="flex flex-wrap items-center gap-2">
			<div className="grid grow grid-cols-4 gap-1">
				{SHORTCUT_MODIFIERS.map(({ key, label }) => (
					<button
						type="button"
						className={
							ACTION_BUTTON_NEUTRAL +
							' px-2.5! aria-pressed:border-(--accent-strong) aria-pressed:bg-(--utility-accent)'
						}
						key={key}
						aria-pressed={binding[key]}
						onClick={() =>
							setBinding({ ...binding, [key]: !binding[key] })
						}
					>
						{label}
					</button>
				))}
			</div>
			<div className="flex grow items-stretch gap-2">
				<select
					aria-label="Shortcut key"
					className="min-h-11 flex-1 rounded-lg border border-(--border-neutral) bg-(--surface-inset) px-2 text-sm focus-visible:outline-(--accent-strong)"
					value={binding.key}
					onChange={event =>
						setBinding({ ...binding, key: event.target.value })
					}
				>
					<option value="" disabled>
						Key
					</option>
					{keys.map(key => (
						<option key={key} value={key}>
							{key.replace(/^(Key|Digit)/, '')}
						</option>
					))}
				</select>
				<button
					type="button"
					disabled={!binding.key}
					className={ACTION_BUTTON_NEUTRAL + ' flex-1'}
					onClick={() => onReview(validateBinding(binding))}
				>
					Review
				</button>
			</div>
		</div>
	)
}
