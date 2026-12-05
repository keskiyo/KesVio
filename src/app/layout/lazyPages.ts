import { lazy } from 'react'
import { preloadAppInfoDialog } from '../../features/view-app-details'

const loadBackupRestore = () => import('../../pages/backup-restore')
const loadCatalogHealth = () => import('../../pages/catalog-health')
const loadMore = () => import('../../pages/more')
const loadScenarios = () => import('../../pages/scenarios')
const loadSettings = () => import('../../pages/settings')

export const BackupRestorePage = lazy(() =>
	loadBackupRestore().then(module => ({ default: module.BackupRestorePage })),
)
export const CatalogHealthPage = lazy(() =>
	loadCatalogHealth().then(module => ({ default: module.CatalogHealthPage })),
)
export const MorePage = lazy(() =>
	loadMore().then(module => ({ default: module.MorePage })),
)
export const ScenariosPage = lazy(() =>
	loadScenarios().then(module => ({ default: module.ScenariosPage })),
)
export const SettingsPage = lazy(() =>
	loadSettings().then(module => ({ default: module.SettingsPage })),
)

export function preloadSecondaryPages(): Promise<void> {
	return Promise.all([
		loadBackupRestore(),
		loadCatalogHealth(),
		loadMore(),
		loadScenarios(),
		loadSettings(),
		preloadAppInfoDialog(),
	]).then(
		() => undefined,
		() => undefined,
	)
}
