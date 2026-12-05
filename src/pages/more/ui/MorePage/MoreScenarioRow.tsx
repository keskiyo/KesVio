import { ListChecks, Play, Settings } from 'lucide-react'
import { relativeTimeLabel } from '../../../../shared/lib/relativeTime'
import type { MoreScenarioRowProps } from './types'

export function MoreScenarioRow({
	scenario,
	running,
	isScenarioRunning,
	onRun,
	onSetup,
}: MoreScenarioRowProps) {
	const needsSetup =
		!running && scenario.launchCount === 0 && scenario.closeCount === 0
	const disabled = !needsSetup && isScenarioRunning
	const blocked = disabled && !running
	const actionLabel = needsSetup
		? `Set up ${scenario.name}`
		: blocked
			? `Run ${scenario.name} unavailable while another scenario is running`
			: `Run ${scenario.name}`
	const ActionIcon = needsSetup ? Settings : Play
	const lastRun = relativeTimeLabel(scenario.lastRunAt)
	const summary = needsSetup
		? 'No apps configured'
		: `${scenario.launchCount} launch · ${scenario.closeCount} close${lastRun ? ` · ran ${lastRun}` : ''}`

	return (
		<li className="flex min-w-0 items-center gap-3 border-t border-(--border-neutral) px-5 py-2.5 first:border-t-0">
			<span className="grid size-8 shrink-0 place-items-center rounded-lg bg-(--surface-inset)">
				<ListChecks size={16} aria-hidden="true" />
			</span>
			<span className="min-w-0 flex-1">
				<span
					title={scenario.name}
					className="line-clamp-2 text-sm font-medium wrap-anywhere text-(--text-primary)"
				>
					{scenario.name}
				</span>
				<span className="block truncate text-xs text-(--text-muted)">
					{summary}
				</span>
			</span>
			<button
				type="button"
				aria-label={actionLabel}
				disabled={disabled}
				onClick={() => (needsSetup ? onSetup : onRun)(scenario.id)}
				className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong) ${blocked ? 'cursor-not-allowed border-(--border-neutral) bg-(--surface-inset) text-(--text-muted)' : 'border-(--accent) bg-(--utility-accent) text-(--text-primary) hover:bg-(--utility-accent-hover) disabled:cursor-progress disabled:opacity-60'}`}
			>
				<ActionIcon size={14} aria-hidden="true" />
				{needsSetup ? 'Set up' : running ? 'Running…' : 'Run'}
			</button>
		</li>
	)
}
