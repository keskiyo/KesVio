import type { AppView } from '../../../entities/app'

const moreDestinations = new Set<AppView>([
	'auxiliary',
	'scenarios',
	'hidden',
	'installers_docs',
	'catalog_health',
	'backup_restore',
])

export function isMoreDestination(view: AppView) {
	return moreDestinations.has(view)
}
