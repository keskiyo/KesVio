import { formatBinding } from './format'
import type { CaptureProblem, ShortcutDescriptionProps } from './types'

const PROMPT =
	'Press a shortcut or pick keys if Windows intercepts it. Esc cancels. Backspace offers a reset.'

function problemText(problem: CaptureProblem) {
	if (problem.kind === 'active')
		return problem.label + ' is already active. Try another or press Esc.'
	if (problem.kind === 'invalid')
		return 'Add Win, Ctrl or Alt, then press a letter, digit or F1-F12.'
	if (problem.kind === 'reserved')
		return `${problem.label} already works inside KesVio. Choose another shortcut.`
	const next = problem.suggestion
		? `Try ${problem.suggestion}.`
		: 'Choose another shortcut.'
	return problem.owner === 'windows'
		? `Windows keeps ${problem.label} for ${problem.action}. ${next}`
		: `${problem.label} is used for ${problem.action} in every app. ${next}`
}

export function ShortcutDescription({
	recording,
	picking,
	interrupted,
	problem,
	error,
	attempt,
}: ShortcutDescriptionProps) {
	if (interrupted)
		return (
			<span role="status">
				Recording stopped when KesVio lost focus. Shortcut unchanged.
				Try Pick keys.
			</span>
		)
	if (recording)
		return (
			<span
				aria-live="polite"
				className={problem ? 'text-(--category-amber)' : undefined}
			>
				{problem
					? problemText(problem)
					: picking
						? 'Choose Win, Ctrl or Alt and a key, then Review.'
						: PROMPT}
			</span>
		)
	if (error)
		return (
			<span role="alert" className="text-(--text-danger)">
				{attempt
					? `${formatBinding(attempt, attempt.key)}: ${error}`
					: error}
			</span>
		)
	return 'Reopens the current view from anywhere in Windows.'
}
