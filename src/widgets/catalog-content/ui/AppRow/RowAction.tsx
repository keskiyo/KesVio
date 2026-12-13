import { ChevronDown } from 'lucide-react'
import { keepFocusNearRemovedItem } from '../../../../shared/lib/focus'
import type { RowActionProps, VersionToggleProps } from './types'

const ROW_ACTION =
	'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong) motion-reduce:transition-none'

export function RowAction({
	icon: Icon,
	label,
	accessibleLabel,
	onClick,
}: RowActionProps) {
	return (
		<button
			type="button"
			aria-label={accessibleLabel}
			onClick={event => {
				const row = event.currentTarget.closest('article')
				keepFocusNearRemovedItem(
					row,
					row?.closest('.app-version-group'),
				)
				onClick()
			}}
			className={`${ROW_ACTION} border-(--accent)/55 bg-(--utility-accent) text-(--text-primary) hover:bg-(--utility-accent-hover)`}
		>
			<Icon size={14} aria-hidden="true" />
			{label}
		</button>
	)
}

export function VersionToggle({
	appName,
	olderCount,
	expanded,
	panelId,
	onToggle,
}: VersionToggleProps) {
	const noun = olderCount === 1 ? 'version' : 'versions'
	return (
		<button
			type="button"
			aria-controls={panelId}
			aria-expanded={expanded}
			aria-label={`${expanded ? 'Hide' : 'Show'} ${olderCount} older ${noun} of ${appName}`}
			onClick={event => onToggle(event.currentTarget)}
			className={`${ROW_ACTION} border-(--border-neutral) bg-(--surface-inset) text-(--text-muted) hover:text-(--text-primary)`}
		>
			+{olderCount}
			<ChevronDown
				size={14}
				aria-hidden="true"
				className={`transition-transform duration-(--version-disclosure-duration) ease-(--motion-ease-out) motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
			/>
		</button>
	)
}
