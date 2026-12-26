import type { StoreApi } from 'zustand/vanilla'
import type { AppInfo, AppsClient, SavedFilterCriteria } from '../entities/app'
import type { CategoryDefinition } from '../entities/category'
import type { Scenario } from '../entities/scenario'
import type { StaleCopyInfo, SystemClient } from '../entities/system'
import type { AppFileActions } from '../features/app-actions'
import type { PaletteIconHydration } from '../features/command-palette'
import type { SaveFilterResult } from '../features/manage-filters'
import type { TrayPinsDialogProps } from '../features/manage-tray-pins'
import type { useScenarioRunner } from '../features/run-scenario'
import type { UpdatePillProps, useUpdater } from '../features/update-app'
import type { useCatalogView } from '../widgets/catalog-content'
import type { useCatalogNavigation } from '../widgets/sidebar-navigation'
import type { useAppDerivations } from './model/useAppDerivations'
import type { useCatalogDialogs } from './model/useCatalogDialogs'
import type { AppState } from './store/appStore'

export interface AppProps {
	store: StoreApi<AppState>
	systemClient: SystemClient
	appsClient: Pick<
		AppsClient,
		| 'getAppDetails'
		| 'openAppFolder'
		| 'launchAppElevated'
		| 'canLaunchElevated'
		| 'measureAppFolder'
		| 'onCloseProgress'
	>
}

export interface AppShellChromeProps {
	activityActive: boolean
	preferencesPersisted: boolean
	preferencesBackupWarning: string | null
	staleCopy: StaleCopyInfo | null
	update?: UpdatePillProps | null
	installedVersion?: string | null
	onGoBack?: () => void
	onGoHome(): void
	systemClient: Pick<SystemClient, 'openInstalledCopy'>
	onDismissStaleCopy: () => void
}

export interface ScenarioLauncherControl {
	scenarios: Scenario[]
	apps: AppInfo[]
	favoriteScenarioIds: string[]
	runningId: string | null
	isScenarioRunning: boolean
	runningStatus?: string
	onRun(id: string): void
	onToggleFavorite(id: string): void
}

export interface SavedFilterEditorControl {
	apps: AppInfo[]
	onCreate(name: string, criteria: SavedFilterCriteria): SaveFilterResult
	onUpdate(
		id: string,
		name: string,
		criteria: SavedFilterCriteria,
	): SaveFilterResult
	onDelete(id: string): void
}

export interface AppDialogsProps {
	appsClient: Pick<AppsClient, 'getAppDetails' | 'measureAppFolder'>
	categories: CategoryDefinition[]
	dialogs: ReturnType<typeof useCatalogDialogs>
	trayPins?: Omit<TrayPinsDialogProps, 'onClose'>
	catalogRecords: AppInfo[]
	paletteApps: AppInfo[]
	paletteSuggestions: AppInfo[]
	appLaunchStats: AppState['appLaunchStats']
	moveApp: AppState['moveApp']
	paletteIconHydration: PaletteIconHydration
	onLaunchElevated(app: AppInfo): void
	scenarioLauncher: ScenarioLauncherControl
	onCreateScenario(): void
	savedFilterEditor: SavedFilterEditorControl
	onError(kind: string, detail: string): void
}

export interface AppViewsProps {
	state: AppState
	bestMatch: AppInfo | null
	catalog: ReturnType<typeof useCatalogView>
	derivations: ReturnType<typeof useAppDerivations>
	navigation: ReturnType<typeof useCatalogNavigation>
	scenarioRunner: ReturnType<typeof useScenarioRunner>
	dialogs: ReturnType<typeof useCatalogDialogs>
	updater: ReturnType<typeof useUpdater>
	systemClient: SystemClient
	onFirstScan(): Promise<void>
	onForceFullScan(): Promise<void>
	onRefreshCatalog(): Promise<void>
	fileActions: AppFileActions
}

export interface GlobalActivityBarProps {
	active: boolean
}
