import { EyeOff, RotateCcw, SearchX } from 'lucide-react'
import { useContext, useMemo } from 'react'
import { useProgressiveList } from '../../../shared/hooks/useProgressiveList'
import { CatalogRevealContext } from '../model/catalogRevealContext'
import { CatalogMore } from './CatalogMore'
import { sortFavoritesFirst } from '../../../entities/app'
import type { HiddenGridProps } from '../types'
import { AppRow } from './AppRow/AppRow'
import { APP_ROW_GRID, APP_ROW_PAGE } from './AppRow/data'
import { RowAction } from './AppRow/RowAction'
import { CatalogViewHeader } from './CatalogViewHeader'
import { ViewEmptyState } from './ViewEmptyState'
import { HiddenBulkRestore } from './HiddenBulkRestore'

export function HiddenGrid(props: HiddenGridProps) {
	const apps = useMemo(
		() => sortFavoritesFirst(props.apps, new Set(props.favoriteAppIds)),
		[props.apps, props.favoriteAppIds],
	)
	const revealId = useContext(CatalogRevealContext)
	const matches = props.hasQuery || Boolean(props.hasSavedFilter)
	const page = useProgressiveList(
		apps,
		revealId ? apps.findIndex(app => app.id === revealId) : -1,
	)
	return (
		<section aria-labelledby="hidden-title" className={APP_ROW_PAGE}>
			<CatalogViewHeader
				icon={EyeOff}
				title="Hidden"
				titleId="hidden-title"
				count={apps.length}
				focusableTitle
				description="Applications removed from your main catalog."
				actionLayout="inline"
				action={
					<HiddenBulkRestore
						apps={apps}
						matches={matches}
						onRestore={props.onRestoreAll}
					/>
				}
			/>
			{apps.length ? (
				<div className={APP_ROW_GRID}>
					{page.visible.map(app => (
						<AppRow
							key={app.id}
							app={app}
							categories={props.categories}
							categoryOrder={props.categoryOrder}
							isHidden
							onLaunch={props.onLaunch}
							onMove={props.onMoveApp}
							onInfo={props.onInfo}
							onManageInWindows={props.onManageInWindows}
							fileActions={props.fileActions}
							onDemote={props.onDemote}
							actions={
								<RowAction
									icon={RotateCcw}
									label="Restore"
									accessibleLabel={`Restore ${app.name} to catalog`}
									onClick={() => props.onRestore(app.id)}
								/>
							}
						/>
					))}
					<CatalogMore list={page} />
				</div>
			) : (
				(props.emptySearch ??
				(matches ? (
					<ViewEmptyState
						icon={SearchX}
						title="No matching hidden apps"
						description={
							props.hasSavedFilter
								? 'Try a different search or filter.'
								: 'Try a different search.'
						}
					/>
				) : (
					<ViewEmptyState
						icon={EyeOff}
						title="Nothing is hidden"
						description="All applications are currently visible in your catalog."
					/>
				)))
			)}
		</section>
	)
}
