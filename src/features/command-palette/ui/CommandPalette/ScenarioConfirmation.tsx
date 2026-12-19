import { useEffect, useRef } from 'react'
import type { Scenario } from '../../../../entities/scenario'
import { countLabel } from '../../../../shared/lib/countLabel'
import {
	ACTION_BUTTON_PRIMARY,
	ACTION_BUTTON_NEUTRAL,
} from '../../../../shared/ui/buttonVariants'

interface ScenarioConfirmationProps {
	scenario: Scenario
	disabled: boolean
	onCancel(): void
	onConfirm(): void
}

export function ScenarioConfirmation({
	scenario,
	disabled,
	onCancel,
	onConfirm,
}: ScenarioConfirmationProps) {
	const cancelRef = useRef<HTMLButtonElement>(null)
	useEffect(() => {
		cancelRef.current?.focus()
	}, [])

	return (
		<section
			aria-labelledby="quick-launch-confirmation"
			className="min-h-0 overflow-y-auto p-4 text-slate-800"
		>
			<h2
				id="quick-launch-confirmation"
				className="text-base font-semibold wrap-anywhere"
			>
				Run {scenario.name}?
			</h2>
			<p className="mt-2 text-sm text-slate-600">
				This scenario can close{' '}
				{countLabel(scenario.closeIdentities.length, 'application')}.
				{(scenario.forceClose ?? true) &&
					' Force close may discard unsaved work.'}
			</p>
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button
					type="button"
					ref={cancelRef}
					onClick={onCancel}
					className={ACTION_BUTTON_NEUTRAL}
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={onConfirm}
					disabled={disabled}
					className={ACTION_BUTTON_PRIMARY}
				>
					Run scenario
				</button>
			</div>
		</section>
	)
}
