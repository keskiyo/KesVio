import type { ReactNode } from 'react'
import { categoryViewId } from '../../../../entities/app'
import { AuxiliaryGrid } from '../AuxiliaryGrid/AuxiliaryGrid'
import { FavoritesGrid } from '../FavoritesGrid/FavoritesGrid'
import { HiddenGrid } from '../HiddenGrid'
import { InstallersDocsGrid } from '../InstallersDocsGrid/InstallersDocsGrid'
import { CategoryList } from './CategoryList'
import { EmptyState } from './EmptyState'
import type { AppGridProps } from './types'

export function CatalogGrid(props: AppGridProps & { emptySearch?: ReactNode }) {
	const content = {
		apps: props.apps,
		hasQuery: props.hasQuery,
		emptySearch: props.emptySearch,
		favoriteAppIds: props.favoriteAppIds,
		categories: props.categories,
		categoryOrder: props.categoryOrder,
		onLaunch: props.onLaunch,
		onMoveApp: props.onMoveApp,
		onInfo: props.onInfo,
		onManageInWindows: props.onManageInWindows,
		fileActions: props.fileActions,
		onDemote: props.onDemoteAuxiliary,
	}
	if (props.activeView === 'favorites')
		return (
			<FavoritesGrid
				{...content}
				favoriteScenarios={props.favoriteScenarios}
				onToggleFavorite={props.onToggleFavorite}
				onHide={props.onHide}
				onRestore={props.onRestore}
			/>
		)
	if (props.activeView === 'hidden')
		return (
			<HiddenGrid
				{...content}
				hasSavedFilter={props.hasSavedFilter}
				onToggleFavorite={props.onToggleFavorite}
				onHide={props.onHide}
				onRestore={props.onRestore}
				onRestoreAll={props.onRestoreAll}
			/>
		)
	if (props.activeView === 'auxiliary')
		return (
			<AuxiliaryGrid {...content} onPromote={props.onPromoteAuxiliary} />
		)
	if (props.activeView === 'installers_docs')
		return <InstallersDocsGrid {...props} />
	const category = categoryViewId(props.activeView)
	if (
		props.apps.length ||
		(!props.hasQuery && props.categories.some(item => item.id === category))
	)
		return <CategoryList {...props} />
	return props.emptySearch ?? <EmptyState hasQuery={props.hasQuery} />
}
