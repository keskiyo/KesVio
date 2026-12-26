import { Check, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'

export interface NameEditorProps {
	initialValue?: string
	label: string
	onSave(value: string): string | null
	onCancel(): void
}

interface InlineNameEditorProps extends NameEditorProps {
	saveLabel: string
	cancelLabel: string
	appearance: 'light' | 'inset'
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-(--accent-strong)'
const BUTTON = 'grid size-9 place-items-center rounded-lg'
const INSET_BUTTON = `${BUTTON} hover:bg-(--surface-raised) ${FOCUS}`

export function InlineNameEditor({
	saveLabel,
	cancelLabel,
	appearance,
	initialValue = '',
	label,
	onSave,
	onCancel,
}: InlineNameEditorProps) {
	const light = appearance === 'light'
	const inputColors = light
		? 'border-violet-400/45 bg-white/80 px-3 text-sm text-slate-800'
		: 'border-(--accent) bg-(--surface-inset) px-3 text-sm text-(--text-primary)'
	const [value, setValue] = useState(initialValue)
	const [error, setError] = useState<string | null>(null)
	const errorId = useId()
	const inputRef = useRef<HTMLInputElement>(null)

	function save() {
		const failure = onSave(value)
		setError(failure)
		if (failure) inputRef.current?.focus()
	}

	return (
		<div className="w-full min-w-0">
			<div className="flex items-center gap-2">
				<input
					autoFocus
					ref={inputRef}
					aria-label={label}
					aria-invalid={Boolean(error)}
					aria-describedby={error ? errorId : undefined}
					value={value}
					onChange={event => setValue(event.target.value)}
					onKeyDown={event => {
						if (event.nativeEvent.isComposing) return
						if (event.key !== 'Enter' && event.key !== 'Escape')
							return
						event.preventDefault()
						if (event.key === 'Enter') save()
						else onCancel()
					}}
					className={`h-9 min-w-0 flex-1 rounded-lg border ${inputColors} outline-none ${FOCUS}`}
				/>
				<button
					type="button"
					aria-label={saveLabel}
					onClick={save}
					className={
						light
							? `${BUTTON} text-violet-700 hover:bg-violet-100 ${FOCUS}`
							: INSET_BUTTON
					}
				>
					<Check size={16} aria-hidden="true" />
				</button>
				<button
					type="button"
					aria-label={cancelLabel}
					onClick={onCancel}
					className={
						light
							? `-mr-2 ${BUTTON} text-slate-500 hover:bg-violet-100/75 ${FOCUS}`
							: INSET_BUTTON
					}
				>
					<X size={16} aria-hidden="true" />
				</button>
			</div>
			{error && (
				<p
					id={errorId}
					className={
						light
							? 'mt-1 text-xs text-(--text-danger)'
							: 'mt-1 text-xs text-(--category-red)'
					}
					role="alert"
				>
					{error}
				</p>
			)}
		</div>
	)
}
