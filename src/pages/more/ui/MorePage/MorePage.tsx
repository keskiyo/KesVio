import { buildMoreDestinations, catalogHealthLine } from './data'
import { MoreCard } from './MoreCard'
import { MoreMaintenance } from './MoreMaintenance'
import { MoreRecentList } from './MoreRecentList'
import { usePreviewAlignment } from './usePreviewAlignment'
import type { MorePageProps } from './types'

export function MorePage({
	auxiliaryCount,
	hiddenCount,
	installersDocsCount,
	scenarioCount,
	catalogDiagnostics,
	isRefreshing,
	recentApps = [],
	preview,
	scenarioRun,
	onSelectView,
}: MorePageProps) {
	const destinations = buildMoreDestinations({
		auxiliaryCount,
		hiddenCount,
		installersDocsCount,
		scenarioCount,
		catalogHealthStatus: catalogHealthLine(
			catalogDiagnostics,
			isRefreshing,
		),
		preview,
		scenarioPreview: scenarioRun,
	})
	const previewGrid = usePreviewAlignment()
	const primary = destinations.filter(
		destination =>
			!['catalog_health', 'backup_restore'].includes(destination.view),
	)
	const maintenance = destinations.filter(destination =>
		['catalog_health', 'backup_restore'].includes(destination.view),
	)

	return (
		<section
			aria-labelledby="more-title"
			className="@container mx-auto max-w-5xl"
		>
			<h1
				id="more-title"
				className="sr-only text-xl font-semibold min-[1024px]:not-sr-only min-[1024px]:mb-4"
			>
				More
			</h1>
			<MoreMaintenance
				destinations={maintenance}
				onSelect={onSelectView}
			/>
			<section aria-labelledby="more-catalog-title">
				<h2
					id="more-catalog-title"
					className="mb-2 text-sm font-semibold"
				>
					Catalog
				</h2>
				<div
					ref={previewGrid}
					className="more-preview-grid grid divide-y divide-(--shell-divider) overflow-hidden rounded-xl border border-(--border-neutral) bg-(--surface-panel) @min-[40rem]:grid-cols-2 @min-[40rem]:items-start @min-[40rem]:gap-3 @min-[40rem]:divide-y-0 @min-[40rem]:overflow-visible @min-[40rem]:rounded-none @min-[40rem]:border-0 @min-[40rem]:bg-transparent"
				>
					{primary.map(destination => (
						<MoreCard
							key={destination.view}
							destination={destination}
							onSelect={onSelectView}
						/>
					))}
				</div>
			</section>
			{recentApps.length > 0 && <MoreRecentList entries={recentApps} />}
		</section>
	)
}
