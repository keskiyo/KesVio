import { ChevronRight } from 'lucide-react'
import { useSpotlight } from '../../../../shared/hooks/useSpotlight'
import { SpotlightLayer } from '../../../../shared/ui/SpotlightLayer'
import { MorePreviewRow } from './MorePreviewRow'
import { MoreScenarioRow } from './MoreScenarioRow'
import type { MoreCardProps } from './types'

export function MoreCard({ destination, onSelect }: MoreCardProps) {
	const Icon = destination.icon
	const spotlight = useSpotlight()
	const preview = destination.recent
	const showViewAll =
		preview?.kind === 'scenarios' &&
		destination.count !== undefined &&
		destination.count > preview.items.length

	return (
		<section className="flex flex-col @min-[40rem]:overflow-hidden @min-[40rem]:rounded-2xl @min-[40rem]:border @min-[40rem]:border-(--border-neutral) @min-[40rem]:bg-(--surface-panel)">
			<button
				type="button"
				aria-label={
					destination.count === undefined
						? destination.label
						: `${destination.label} ${destination.count}`
				}
				onClick={() => onSelect(destination.view)}
				{...spotlight}
				className="relative flex min-w-0 items-center gap-3 px-3.5 py-1.5 text-left transition-colors hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) motion-reduce:transition-none @min-[40rem]:px-5 @min-[40rem]:py-4"
			>
				<SpotlightLayer size={140} />
				<span className="grid size-7 shrink-0 place-items-center @min-[40rem]:size-11 @min-[40rem]:rounded-xl @min-[40rem]:bg-(--surface-raised)">
					<Icon size={18} aria-hidden="true" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block text-sm font-semibold wrap-anywhere text-(--text-primary)">
						{destination.label}
					</span>
					<span className="block text-xs leading-4 text-(--text-muted)">
						{destination.description}
					</span>
				</span>
				{destination.count !== undefined && (
					<span className="shrink-0 text-xs text-(--text-muted) tabular-nums">
						{destination.count}
					</span>
				)}
				<ChevronRight
					size={18}
					aria-hidden="true"
					className="shrink-0"
				/>
			</button>
			{preview && preview.items.length > 0 && (
				<ul
					aria-label={`Recently added to ${destination.label}`}
					className="hidden flex-col border-t border-(--border-neutral) pb-1 @min-[40rem]:flex"
				>
					{preview.kind === 'apps'
						? preview.items.map(entry => (
								<MorePreviewRow
									key={entry.app.id}
									entry={entry}
								/>
							))
						: preview.items.map(scenario => (
								<MoreScenarioRow
									key={scenario.id}
									scenario={scenario}
									running={preview.runningId === scenario.id}
									isScenarioRunning={
										preview.isScenarioRunning
									}
									onRun={preview.onRun}
									onSetup={preview.onSetup}
								/>
							))}
				</ul>
			)}
			{showViewAll && (
				<button
					type="button"
					onClick={preview.onViewAll}
					className="mt-auto hidden items-center justify-center gap-1.5 border-t border-(--border-neutral) px-5 py-2.5 text-sm font-medium text-(--text-muted) transition-colors hover:bg-(--surface-raised) hover:text-(--text-primary) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) motion-reduce:transition-none @min-[40rem]:flex"
				>
					View all
					<ChevronRight size={15} aria-hidden="true" />
				</button>
			)}
		</section>
	)
}
