import type { AppCategory } from '../../category'
import type { AppView } from '../model/app.types'

const NON_CATALOG_VIEWS: ReadonlySet<AppView> = new Set<AppView>([
	'settings',
	'more',
	'scenarios',
	'catalog_health',
	'backup_restore',
])

export function isCatalogView(view: AppView): boolean {
	return !NON_CATALOG_VIEWS.has(view)
}

const CATEGORY_VIEW_PREFIX = 'category:'

export function categoryView(category: AppCategory): AppView {
	return `${CATEGORY_VIEW_PREFIX}${category}`
}

export function categoryViewId(view: AppView): AppCategory | null {
	return view.startsWith(CATEGORY_VIEW_PREFIX)
		? view.slice(CATEGORY_VIEW_PREFIX.length)
		: null
}
