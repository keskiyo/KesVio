import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { groupRecentEntries } from './groupRecentEntries'
import { MorePreviewRow } from './MorePreviewRow'
import type { MorePreviewItem } from './types'

interface Props {
	entries: MorePreviewItem[]
}

const PREVIEW_SIZE = 5

export function MoreRecentList({ entries }: Props) {
	const [expanded, setExpanded] = useState(false)
	const visible = expanded ? entries : entries.slice(0, PREVIEW_SIZE)
	return (
		<section aria-labelledby="more-recent-title" className="mt-4">
			<header className="mb-2 flex flex-wrap items-start justify-between gap-2">
				<div className="min-w-0">
					<h2
						id="more-recent-title"
						className="text-sm font-semibold"
					>
						Recently added
					</h2>
					<p className="mt-1 text-xs leading-5 text-(--text-muted)">
						First seen in your catalog, not the installation date.
					</p>
				</div>
				{entries.length > PREVIEW_SIZE && (
					<button
						type="button"
						aria-expanded={expanded}
						aria-controls="more-recent-entries"
						onClick={() => setExpanded(value => !value)}
						className="inline-flex items-center gap-1.5 rounded-lg border border-(--border-neutral) px-2.5 py-1.5 text-xs font-medium text-(--text-primary) transition-colors hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:outline-(--accent-strong) motion-reduce:transition-none"
					>
						{expanded ? 'Show fewer' : `Show all ${entries.length}`}
						<ChevronDown
							size={14}
							aria-hidden="true"
							className={expanded ? 'rotate-180' : undefined}
						/>
					</button>
				)}
			</header>
			<div
				id="more-recent-entries"
				className="overflow-hidden rounded-xl border border-(--border-neutral) bg-(--surface-panel)"
			>
				{groupRecentEntries(visible).map(group => (
					<div key={group.runs[0].items[0].app.id} className="pb-3">
						<h3 className="px-5 pt-3 pb-1 text-sm font-medium text-(--text-muted)">
							{group.label}
						</h3>
						{group.runs.map(run => {
							const grouped =
								run.publisher !== null && run.items.length > 1
							return (
								<div
									key={run.items[0].app.id}
									role={grouped ? 'group' : undefined}
									aria-label={
										grouped ? run.publisher! : undefined
									}
									className={
										grouped
											? 'mx-5 my-2 rounded-xl border border-(--border-neutral) bg-(--surface-inset)'
											: undefined
									}
								>
									{grouped && (
										<p className="px-3 pt-2 pb-1 text-xs font-semibold wrap-anywhere text-(--text-muted)">
											{run.publisher}
										</p>
									)}
									<ul aria-label={group.label}>
										{run.items.map(entry => (
											<MorePreviewRow
												key={entry.app.id}
												entry={entry}
												context={
													grouped
														? 'publisher-group'
														: 'timeline'
												}
											/>
										))}
									</ul>
								</div>
							)
						})}
					</div>
				))}
			</div>
		</section>
	)
}
