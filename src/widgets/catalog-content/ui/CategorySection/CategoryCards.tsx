import { ChevronRight } from 'lucide-react'
import { useContext, useMemo, type ReactNode } from 'react'
import type { AppInfo } from '../../../../entities/app'
import { useProgressiveList } from '../../../../shared/hooks/useProgressiveList'
import { CatalogRevealContext } from '../../model/catalogRevealContext'
import { groupByPublisher } from './publisherGroups'
import { PublisherGroup } from './PublisherGroup'
import { useCategoryPreview } from './useCategoryPreview'

interface CategoryCardsProps {
	apps: AppInfo[]
	label: string
	groupPublishers: boolean
	onViewAll?(): void
	renderApp(app: AppInfo): ReactNode
}

export function CategoryCards({
	apps,
	label,
	groupPublishers,
	onViewAll,
	renderApp,
}: CategoryCardsProps) {
	const items = useMemo(
		() =>
			groupPublishers
				? groupByPublisher(apps)
				: apps.map(app => ({ kind: 'app' as const, app })),
		[apps, groupPublishers],
	)
	const revealId = useContext(CatalogRevealContext)
	const revealIndex = revealId
		? items.findIndex(item =>
				item.kind === 'app'
					? item.app.id === revealId
					: item.apps.some(app => app.id === revealId),
			)
		: -1
	const cards = useProgressiveList(items, revealIndex)
	const { gridRef, limit } = useCategoryPreview()
	const visible = onViewAll ? items.slice(0, limit) : cards.visible
	return (
		<div>
			<div
				className="app-card-grid"
				ref={onViewAll ? gridRef : undefined}
			>
				{visible.map(item =>
					item.kind === 'app' ? (
						renderApp(item.app)
					) : (
						<PublisherGroup
							key={item.key}
							publisher={item.publisher}
							apps={item.apps}
							revealAppId={revealId}
							renderApp={renderApp}
						/>
					),
				)}
			</div>
			{onViewAll && items.length > limit && (
				<button
					type="button"
					aria-label={`View all ${label} apps`}
					onClick={onViewAll}
					className="mt-2 ml-auto flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-(--accent-strong) underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--accent-strong)"
				>
					View all
					<ChevronRight size={15} aria-hidden="true" />
				</button>
			)}
			{!onViewAll && cards.hasMore && (
				<div
					ref={cards.sentinelRef}
					aria-hidden="true"
					className="h-1"
				/>
			)}
		</div>
	)
}
