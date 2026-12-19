import { useLayoutEffect, useMemo, useRef } from 'react'
import {
	categoryView,
	categoryViewId,
	groupAppsByCategory,
	sortFavoritesFirst,
} from '../../../../entities/app'
import { staysVisibleWhenEmpty } from '../../../../entities/category'
import { CategorySection } from '../CategorySection/CategorySection'
import type { AppGridProps } from './types'

export function CategoryList(props: AppGridProps) {
	const selectedCategory = categoryViewId(props.activeView)
	const overview = props.activeView === 'all' && !props.hasQuery
	const list = useRef<HTMLDivElement>(null)
	const categoryFromPreview = useRef<string | null>(null)
	useLayoutEffect(() => {
		if (
			selectedCategory === null ||
			categoryFromPreview.current !== selectedCategory
		)
			return
		categoryFromPreview.current = null
		list.current
			?.querySelector<HTMLElement>('h2')
			?.focus({ preventScroll: true })
	}, [selectedCategory])
	const groups = useMemo(() => groupAppsByCategory(props.apps), [props.apps])
	const favoriteIds = useMemo(
		() => new Set(props.favoriteAppIds),
		[props.favoriteAppIds],
	)
	const visibleCategories = useMemo(
		() =>
			selectedCategory !== null
				? [selectedCategory]
				: props.categoryOrder.filter(category => {
						if (groups.has(category)) return true
						if (props.hasQuery) return false
						const definition = props.categories.find(
							item => item.id === category,
						)
						return (
							definition !== undefined &&
							staysVisibleWhenEmpty(definition)
						)
					}),
		[
			groups,
			props.categoryOrder,
			props.categories,
			props.hasQuery,
			selectedCategory,
		],
	)
	return (
		<div
			ref={list}
			aria-label="Applications by category"
			className="space-y-4"
		>
			{visibleCategories.map(category => {
				const definition = props.categories.find(
					item => item.id === category,
				)
				if (!definition) return null
				return (
					<CategorySection
						key={category}
						category={category}
						definition={definition}
						groupPublishers={
							props.activeView === 'all' ||
							selectedCategory !== null
						}
						categories={props.categories}
						categoryOrder={props.categoryOrder}
						apps={sortFavoritesFirst(
							groups.get(category) ?? [],
							props.favoriteAppIds,
						)}
						favoriteIds={favoriteIds}
						collapsed={
							overview &&
							props.collapsedCategories.includes(category)
						}
						onToggle={
							selectedCategory === null
								? () => props.onToggleCategory(category)
								: undefined
						}
						onViewAll={
							overview
								? () => {
										categoryFromPreview.current = category
										props.onSelectView(
											categoryView(category),
										)
									}
								: undefined
						}
						onToggleFavorite={props.onToggleFavorite}
						onLaunch={props.onLaunch}
						onMoveApp={props.onMoveApp}
						onInfo={props.onInfo}
						onManageInWindows={props.onManageInWindows}
						fileActions={props.fileActions}
						onHide={props.onHide}
						onRestore={props.onRestore}
						onDemote={props.onDemoteAuxiliary}
						onRenameCategory={props.onRenameCategory}
						onDeleteCategory={props.onDeleteCategory}
					/>
				)
			})}
		</div>
	)
}
