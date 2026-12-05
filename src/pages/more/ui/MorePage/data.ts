import {
	Box,
	DatabaseBackup,
	EyeOff,
	HeartPulse,
	ListChecks,
	Wrench,
} from 'lucide-react'
import {
	assessCatalogHealth,
	type CatalogDiagnostics,
} from '../../../../entities/app'
import { countLabel } from '../../../../shared/lib/countLabel'
import type {
	MoreAreaPreview,
	MoreDestination,
	ScenarioRunControl,
} from './types'

export function formatPreviewDate(
	timestamp: number | null,
): { display: string; iso: string } | null {
	if (timestamp === null || !Number.isFinite(timestamp) || timestamp <= 0)
		return null
	const date = new Date(timestamp)
	if (Number.isNaN(date.getTime())) return null
	return {
		display: [date.getDate(), date.getMonth() + 1, date.getFullYear()]
			.map(value => String(value).padStart(2, '0'))
			.join('.'),
		iso: date.toISOString(),
	}
}

export function previewDayLabel(display: string, now = new Date()): string {
	if (display === formatPreviewDate(now.getTime())?.display) return 'Today'
	const yesterday = new Date(now)
	yesterday.setDate(yesterday.getDate() - 1)
	return display === formatPreviewDate(yesterday.getTime())?.display
		? 'Yesterday'
		: display
}

export function catalogHealthLine(
	diagnostics: CatalogDiagnostics | null,
	refreshing: boolean,
): string {
	const health = assessCatalogHealth(diagnostics, refreshing)
	switch (health.state) {
		case 'scanning':
			return 'Refreshing catalog…'
		case 'no_diagnostics':
			return 'No scan data yet.'
		case 'unverified':
			return 'Source status unavailable.'
		case 'attention': {
			const attention = health.summary.attention.length
			if (!attention && diagnostics?.unreachableFolders)
				return `${countLabel(diagnostics.unreachableFolders, 'scan folder')} could not be reached.`
			return `${countLabel(attention, 'catalog source')} ${attention === 1 ? 'needs' : 'need'} attention.`
		}
		case 'healthy':
			return health.summary.total > 0
				? 'All catalog sources are up to date.'
				: `${countLabel(diagnostics?.totalApps ?? 0, 'application')} in the catalog.`
	}
}

interface MoreCounts {
	auxiliaryCount: number
	hiddenCount: number
	installersDocsCount: number
	scenarioCount: number
	catalogHealthStatus: string
	preview: MoreAreaPreview
	scenarioPreview: ScenarioRunControl
}

export function buildMoreDestinations({
	auxiliaryCount,
	hiddenCount,
	installersDocsCount,
	scenarioCount,
	catalogHealthStatus,
	preview,
	scenarioPreview,
}: MoreCounts): MoreDestination[] {
	return [
		{
			view: 'auxiliary',
			label: 'Auxiliary tools',
			description: 'Updaters, uninstallers and other helper executables.',
			count: auxiliaryCount,
			icon: Wrench,
			recent: { kind: 'apps', items: preview.auxiliary },
		},
		{
			view: 'scenarios',
			label: 'Scenarios',
			description: 'Start and close a set of apps in one click.',
			count: scenarioCount,
			icon: ListChecks,
			recent: {
				kind: 'scenarios',
				items: preview.scenarios,
				...scenarioPreview,
			},
		},
		{
			view: 'hidden',
			label: 'Hidden',
			description: 'Applications you removed from the catalog.',
			count: hiddenCount,
			icon: EyeOff,
			recent: { kind: 'apps', items: preview.hidden },
		},
		{
			view: 'installers_docs',
			label: 'Installers & Docs',
			description:
				'Setup packages and documentation found while scanning.',
			count: installersDocsCount,
			icon: Box,
			recent: { kind: 'apps', items: preview.installersDocs },
		},
		{
			view: 'catalog_health',
			label: 'Catalog Health',
			description: 'Catalog status, sources and diagnostics.',
			status: catalogHealthStatus,
			icon: HeartPulse,
		},
		{
			view: 'backup_restore',
			label: 'Backup & Restore',
			description: 'Export, import or recover your KesVio preferences.',
			status: 'Export · Import · Local recovery',
			icon: DatabaseBackup,
		},
	]
}
