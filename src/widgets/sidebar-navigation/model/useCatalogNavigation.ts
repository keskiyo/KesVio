import { useCallback, useLayoutEffect, useRef } from 'react'
import type { AppView } from '../../../entities/app'
import type { AppCategory } from '../../../entities/category'
import {
	categoryView,
	categoryViewId,
	INSTALLERS_DOCS_CATEGORY,
} from '../../../entities/app'
import {
	scrollBehavior,
	useCategoryScrollAlignment,
} from './useCategoryScrollAlignment'
import { restoreViewScroll } from './restoreViewScroll'
import { useViewHistory } from './useViewHistory'
import { isMoreDestination } from './isMoreDestination'

interface CatalogNavigationOptions {
	collapsedCategories: AppCategory[]
	categoryOrder?: readonly AppCategory[]
	activeView?: AppView
	setActiveView(view: AppView): void
	toggleCategory(category: AppCategory): void
	closeDrawer(): void
	isCatalogReady?: boolean
}

export function useCatalogNavigation({
	collapsedCategories,
	categoryOrder,
	activeView,
	setActiveView,
	toggleCategory,
	closeDrawer,
	isCatalogReady = true,
}: CatalogNavigationOptions) {
	const alignment = useCategoryScrollAlignment(isCatalogReady)
	const shownView = useRef(activeView)
	const { alignTo, cancel, isPending } = alignment
	const isViewAvailable = useCallback(
		(view: AppView) => {
			const category = categoryViewId(view)
			return (
				category === null ||
				!categoryOrder ||
				categoryOrder.includes(category)
			)
		},
		[categoryOrder],
	)
	const history = useViewHistory(activeView, setActiveView, isViewAvailable)
	const { visit, back, returnTo, canGoBack, restore } = history
	const backFallback =
		activeView && isMoreDestination(activeView) ? 'more' : undefined

	useLayoutEffect(() => {
		if (activeView && !isViewAvailable(activeView)) {
			cancel()
			returnTo('all')
		}
	}, [activeView, cancel, isViewAvailable, returnTo])

	useLayoutEffect(() => {
		if (shownView.current === activeView) return
		shownView.current = activeView
		const previous = restore.current
		restore.current = null
		if (isPending) return
		const scroller = document.getElementById('catalog-scroll')
		if (scroller)
			return restoreViewScroll(
				scroller,
				previous && previous.view === activeView ? previous.top : 0,
			)
	}, [activeView, isPending, restore])

	const selectView = useCallback(
		(view: AppView) => {
			cancel()
			visit(view)
			closeDrawer()
		},
		[cancel, closeDrawer, visit],
	)

	const goBack = useCallback(() => {
		cancel()
		back(backFallback)
		closeDrawer()
	}, [back, backFallback, cancel, closeDrawer])

	const goHome = useCallback(() => {
		cancel()
		visit('all')
		closeDrawer()
		const scroller = document.getElementById('catalog-scroll')
		;(scroller ?? window).scrollTo({ top: 0, behavior: scrollBehavior() })
	}, [cancel, closeDrawer, visit])

	const selectCategory = useCallback(
		(category: AppCategory) => {
			cancel()
			if (category === INSTALLERS_DOCS_CATEGORY) {
				visit('installers_docs')
				closeDrawer()
				return
			}
			visit(categoryView(category))
			if (collapsedCategories.includes(category)) toggleCategory(category)
			closeDrawer()
			alignTo(category, activeView === 'all')
		},
		[
			alignTo,
			cancel,
			closeDrawer,
			activeView,
			collapsedCategories,
			visit,
			toggleCategory,
		],
	)

	return {
		selectView,
		goHome,
		selectCategory,
		canGoBack: canGoBack || backFallback !== undefined,
		goBack,
	}
}
