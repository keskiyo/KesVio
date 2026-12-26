import { Activity, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { SourceHealthSummary } from '../../../entities/app'
import { CollapsiblePanel } from '../../../shared/ui/CollapsiblePanel'
import { PanelHeader } from '../../../shared/ui/PanelHeader'
import { DISCLOSURE_BUTTON, SECTION_SURFACE } from '../data'
import type { CatalogSourcesProps } from '../types'
import { SourceHealthTable } from './SourceHealthTable'
import { SourceStatusList } from './SourceStatusList'

export function CatalogSources({ health, scanning }: CatalogSourcesProps) {
	const { rows, summary } = health
	const attention = summary.attention.length
	const [expandedChoice, setExpandedChoice] = useState<boolean | null>(
		attention > 0 ? true : null,
	)
	if (expandedChoice === null && attention > 0) setExpandedChoice(true)
	const expanded = expandedChoice ?? attention > 0
	const detailsLabel =
		attention > 0
			? `${attention} ${attention === 1 ? 'needs' : 'need'} attention`
			: `${summary.total} ${summary.total === 1 ? 'source' : 'sources'}`
	const contentId = 'catalog-sources'
	return (
		<section
			aria-label="Catalog sources"
			className={`${SECTION_SURFACE} min-w-0`}
		>
			<PanelHeader
				icon={Activity}
				title="Catalog sources"
				description={
					<span role="status">
						{summaryText(
							summary,
							scanning,
							rows.some(
								row =>
									row.status === 'unknown' ||
									row.status === 'not_scanned',
							),
						)}
					</span>
				}
			/>
			{rows.length > 0 && (
				<>
					<div className="@container mt-4">
						<SourceStatusList rows={rows} />
					</div>
					<button
						type="button"
						aria-expanded={expanded}
						aria-controls={contentId}
						onClick={() => setExpandedChoice(!expanded)}
						className={`mt-3 ${DISCLOSURE_BUTTON}`}
					>
						<span className="min-w-0 flex-1 wrap-anywhere">
							Source details ({detailsLabel})
						</span>
						<ChevronDown
							size={16}
							aria-hidden="true"
							className={`transition-transform duration-(--motion-fast) motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
						/>
					</button>
					<CollapsiblePanel open={expanded} id={contentId}>
						<SourceHealthTable rows={rows} />
					</CollapsiblePanel>
				</>
			)}
		</section>
	)
}

function summaryText(
	summary: SourceHealthSummary,
	scanning: boolean,
	unverified: boolean,
): string {
	if (summary.total === 0)
		return scanning
			? 'Scanning the configured sources…'
			: 'No source status available.'
	if (scanning) return `Scanning ${summary.total} sources…`
	if (unverified && summary.attention.length === 0)
		return 'Some source statuses are unavailable.'
	if (summary.attention.length === 0)
		return `${summary.total} sources · all up to date`
	return `${summary.attention.length} of ${summary.total} sources need attention`
}
