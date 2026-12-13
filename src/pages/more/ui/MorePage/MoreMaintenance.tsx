import { ChevronRight } from 'lucide-react'
import type { MoreDestination } from './types'

interface MoreMaintenanceProps {
	destinations: MoreDestination[]
	onSelect(view: MoreDestination['view']): void
}

export function MoreMaintenance({
	destinations,
	onSelect,
}: MoreMaintenanceProps) {
	return (
		<section aria-labelledby="more-maintenance-title" className="mb-4">
			<h2
				id="more-maintenance-title"
				className="mb-2 text-sm font-semibold"
			>
				Maintenance
			</h2>
			<div className="grid divide-y divide-(--border-neutral) overflow-hidden rounded-xl border border-(--border-neutral) bg-(--surface-panel) sm:grid-cols-2 sm:divide-x sm:divide-y-0">
				{destinations.map(
					({ view, label, description, status, icon: Icon }) => (
						<button
							key={view}
							type="button"
							aria-label={label}
							aria-describedby={`more-${view}-detail`}
							onClick={() => onSelect(view)}
							className="flex min-w-0 items-center gap-3 px-3.5 py-1.5 text-left transition-colors hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) motion-reduce:transition-none"
						>
							<span className="grid size-7 shrink-0 place-items-center">
								<Icon size={18} aria-hidden="true" />
							</span>
							<span className="min-w-0 flex-1 wrap-anywhere">
								<span className="block text-sm font-semibold">
									{label}
								</span>
								<span
									id={`more-${view}-detail`}
									className="block text-xs leading-4 text-(--text-muted)"
								>
									{status ?? description}
								</span>
							</span>
							<ChevronRight
								size={16}
								aria-hidden="true"
								className="shrink-0"
							/>
						</button>
					),
				)}
			</div>
		</section>
	)
}
