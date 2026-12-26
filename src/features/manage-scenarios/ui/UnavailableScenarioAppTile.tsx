import type { UnavailableScenarioAppTileProps } from '../types'
import { ScenarioTileContent } from './ScenarioTileContent'

export function UnavailableScenarioAppTile({
	entry,
	remove,
}: UnavailableScenarioAppTileProps) {
	return (
		<li
			title={`${entry.name} — ${entry.reason === 'conflict' ? 'Already in launch list' : 'Unavailable'}`}
			className="group/tile relative flex w-16 shrink-0 flex-col items-center gap-1 rounded-lg border border-dashed border-(--border-neutral) bg-(--surface-inset) px-1 pt-2 pb-1 opacity-75"
		>
			<ScenarioTileContent
				app={entry}
				status={
					entry.reason === 'conflict' ? 'Conflict' : 'Unavailable'
				}
				remove={remove}
			/>
		</li>
	)
}
