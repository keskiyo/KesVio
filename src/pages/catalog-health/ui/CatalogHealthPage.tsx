import { HeartPulse } from 'lucide-react'
import { assessCatalogHealth } from '../../../entities/app'
import { CatalogViewHeader } from '../../../widgets/catalog-content'
import type { CatalogHealthPageProps } from '../types'
import { CatalogHealthSummary } from './CatalogHealthSummary'
import { CatalogSources } from './CatalogSources'
import { DiagnosticsLog } from './DiagnosticsLog/DiagnosticsLog'
import { ScanChanges } from './ScanChanges'
import { LastScanPanel } from './LastScanPanel'

export function CatalogHealthPage({
	diagnostics,
	lastScanChanges,
	availableChangeIds,
	onOpenChangedApp,
	onRevealChangedApp,
	isRefreshing,
	onRefresh,
	onPreviewDiagnostics,
	onExportDiagnostics,
}: CatalogHealthPageProps) {
	const health = assessCatalogHealth(diagnostics, isRefreshing)
	return (
		<section
			aria-labelledby="catalog-health-title"
			className="@container mx-auto w-full max-w-5xl"
		>
			<CatalogViewHeader
				icon={HeartPulse}
				title="Catalog Health"
				titleId="catalog-health-title"
				description="Whether every source answered, what the last scan found and how long it took."
			/>
			<CatalogHealthSummary
				diagnostics={diagnostics}
				health={health}
				refreshing={isRefreshing}
				onRefresh={onRefresh}
			/>
			<div className="mt-6 grid items-start gap-4 @min-[58rem]:grid-cols-[minmax(39rem,1fr)_minmax(18rem,1fr)]">
				<CatalogSources health={health} scanning={isRefreshing} />
				<LastScanPanel diagnostics={diagnostics} />
			</div>
			<ScanChanges
				changes={lastScanChanges}
				availableIds={availableChangeIds}
				onOpen={onOpenChangedApp}
				onReveal={onRevealChangedApp}
			/>
			<p className="mt-8 mb-2 text-xs font-semibold tracking-[0.14em] text-(--text-muted) uppercase">
				Advanced
			</p>
			<DiagnosticsLog
				onPreview={onPreviewDiagnostics}
				onExport={onExportDiagnostics}
			/>
		</section>
	)
}
