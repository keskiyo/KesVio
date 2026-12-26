import { Pencil, Play, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
	DANGER_ICON_BUTTON,
	ICON_BUTTON,
} from '../../../../shared/ui/buttonVariants'
import { FavoriteStar } from '../../../../shared/ui/FavoriteStar'
import { ScenarioNameEditor } from '../ScenarioNameEditor'
import type { ScenarioCardHeaderProps } from './types'

export function ScenarioCardHeader({
	scenario,
	running,
	isScenarioRunning,
	runningStatus,
	isFavorite,
	onToggleFavorite,
	onRename,
	onDelete,
	onRun,
}: ScenarioCardHeaderProps) {
	const [renaming, setRenaming] = useState(false)
	const renameTrigger = useRef<HTMLButtonElement>(null)
	const restoreRename = useRef(false)
	useEffect(() => {
		if (renaming || !restoreRename.current) return
		restoreRename.current = false
		renameTrigger.current?.focus()
	}, [renaming])
	function finishRename() {
		restoreRename.current = true
		setRenaming(false)
	}
	const blocked = isScenarioRunning && !running

	if (renaming)
		return (
			<div className="flex min-w-0 items-center gap-2">
				<ScenarioNameEditor
					initialValue={scenario.name}
					label={`Rename ${scenario.name}`}
					onCancel={finishRename}
					onSave={value => {
						const result = onRename(scenario.id, value)
						if (result.ok) finishRename()
						return result.ok ? null : result.error
					}}
				/>
			</div>
		)

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-2">
			<h2 className="min-w-0 flex-[1_1_12rem] text-base font-semibold wrap-anywhere text-(--text-primary)">
				{scenario.name}
			</h2>
			<div className="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2">
				<FavoriteStar
					label={`${isFavorite ? 'Remove' : 'Add'} ${scenario.name} ${isFavorite ? 'from' : 'to'} favorites`}
					pressed={isFavorite}
					onToggle={() => onToggleFavorite(scenario.id)}
					className="shrink-0"
				/>
				<button
					type="button"
					aria-label={
						blocked
							? `Run ${scenario.name} unavailable while another scenario is running`
							: `Run ${scenario.name}`
					}
					disabled={isScenarioRunning}
					onClick={() => onRun(scenario)}
					className={`inline-flex min-h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong) ${blocked ? 'cursor-not-allowed border-(--border-neutral) bg-(--surface-inset) text-(--text-muted)' : 'border-(--accent)/40 bg-(--utility-accent) text-(--text-primary) hover:bg-(--utility-accent-hover) disabled:cursor-progress disabled:opacity-60'}`}
				>
					<Play
						className="text-current"
						size={14}
						aria-hidden="true"
					/>
					{runningStatus && (
						<span className="min-w-0 wrap-anywhere">
							{runningStatus}
						</span>
					)}
					{running ? 'Running…' : 'Run'}
				</button>
				<button
					type="button"
					ref={renameTrigger}
					aria-label={`Rename ${scenario.name}`}
					disabled={running}
					onClick={() => setRenaming(true)}
					className={ICON_BUTTON}
				>
					<Pencil size={15} aria-hidden="true" />
				</button>
				<button
					type="button"
					aria-label={`Delete ${scenario.name}`}
					disabled={running}
					onClick={() => onDelete(scenario.id)}
					className={DANGER_ICON_BUTTON}
				>
					<Trash2 size={15} aria-hidden="true" />
				</button>
			</div>
		</div>
	)
}
