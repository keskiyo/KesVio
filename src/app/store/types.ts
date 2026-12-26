import type { StoreApi } from 'zustand/vanilla'
import type { AppCategory, CategoryDefinition } from '../../entities/category'
import type { Scenario, ScenarioList } from '../../entities/scenario'
import type { TrayPin } from '../../entities/system'
import type { LegacyCanonicalPreferences } from './preferences'
import type { PreferenceTransferResult } from './preferences'
import type { UndoEntry } from './undo'
import type {
	AppHydrationPatch,
	AppInfo,
	AppLaunchStats,
	AppView,
	CatalogArtifactKind,
	CatalogDelta,
	CatalogScanChanges,
	CatalogDensity,
	CatalogDiagnostics,
	CloseAppsResult,
	SavedFilter,
	SavedFilterCriteria,
	ScanProgress,
} from '../../entities/app'

export interface AppState {
	apps: AppInfo[]
	query: string
	isLoading: boolean
	isRefreshing: boolean
	scanProgress: ScanProgress | null
	hasCache: boolean
	catalogGeneration: number
	lastScanChanges: CatalogScanChanges | null
	scanChangesBaseline: {
		generation: number
		apps: Pick<AppInfo, 'id' | 'name'>[]
	} | null
	catalogDiagnostics: CatalogDiagnostics | null
	error: string | null
	activeView: AppView
	catalogDensity: CatalogDensity
	favoriteAppIds: string[]
	favoriteAppIdentities: string[]
	categoryOrder: AppCategory[]
	collapsedCategories: AppCategory[]
	categoryOverrides: Record<string, AppCategory>
	categoryOverrideIdentities: Record<string, AppCategory>
	hiddenAppIds: string[]
	hiddenAppIdentities: string[]
	promotedAppIds: string[]
	promotedAppIdentities: string[]
	installerAppIds: string[]
	installerAppIdentities: string[]
	documentAppIds: string[]
	documentAppIdentities: string[]
	scenarios: Scenario[]
	favoriteScenarioIds: string[]
	trayPins: TrayPin[]
	setTrayPins(pins: TrayPin[]): void
	firstSeenAt: Record<string, number>
	firstSeenVolumes: Record<string, string>
	savedFilters: SavedFilter[]
	appLaunchStats: AppLaunchStats
	launchHistorySince: number
	activeSavedFilterId: string | null
	legacyCanonicalPreferences: LegacyCanonicalPreferences
	unknownPreferenceFields: Record<string, unknown>
	preferencesPersisted: boolean
	preferencesBackupWarning: string | null
	preferencesRevision: number
	undoable: UndoEntry | null
	categories: CategoryDefinition[]
	launchingIds: string[]
	undo(): { ok: true } | { ok: false; error: string }
	markLaunching(id: string): void
	clearLaunching(id: string, requestId?: number | null): void
	createCategory(
		label: string,
	): { ok: true; id: string } | { ok: false; error: string }
	renameCategory(
		id: string,
		label: string,
	): { ok: true } | { ok: false; error: string }
	deleteCategory(id: string): { ok: true } | { ok: false; error: string }
	load(): Promise<void>
	initialize(): Promise<() => void>
	refresh(): Promise<CatalogDiagnostics | null>
	forceFullScan(): Promise<CatalogDiagnostics | null>
	resetCatalogCache(): Promise<void>
	clearIconCache(): Promise<void>
	repairMissingIcons(): Promise<void>
	hydrateVisibleIcons(ids: string[]): Promise<void>
	cancelScan(): Promise<void>
	launch(app: AppInfo): Promise<void>
	launchElevated(app: AppInfo): Promise<void>
	closeApps(
		ids: string[],
		allowForce?: boolean,
		expectedIdentities?: Record<string, string>,
		protectedLaunches?: Record<string, string>,
	): Promise<CloseAppsResult>
	createScenario(
		name: string,
	): { ok: true; id: string } | { ok: false; error: string }
	setScenarioForceClose(id: string, forceClose: boolean): boolean
	setScenarioDriveTrigger(id: string, volumeId: string | null): boolean
	renameScenario(
		id: string,
		name: string,
	): { ok: true } | { ok: false; error: string }
	deleteScenario(id: string): void
	addScenarioApp(
		id: string,
		list: ScenarioList,
		identity: string,
	): { ok: true } | { ok: false; error: string }
	removeScenarioApp(id: string, list: ScenarioList, identity: string): void
	toggleFavoriteScenario(id: string): void
	markScenarioRun(id: string): void
	setQuery(query: string): void
	setActiveView(view: AppView): void
	setCatalogDensity(density: CatalogDensity): void
	exportPreferences(): string
	validatePreferencesImport(source: string): PreferenceTransferResult
	importPreferences(source: string): PreferenceTransferResult
	hasPreferencesBackup(): boolean
	restorePreferencesBackup(): PreferenceTransferResult
	toggleFavorite(id: string): void
	hideApp(id: string): void
	restoreApp(id: string): void
	restoreApps(ids: string[]): void
	promoteAuxiliary(id: string): void
	demoteAuxiliary(id: string): void
	reorderCategory(active: AppCategory, over: AppCategory): void
	moveApp(
		id: string,
		category: AppCategory,
		artifact?: CatalogArtifactKind,
	): void
	toggleCategory(category: AppCategory): void
	createSavedFilter(
		name: string,
		criteria: SavedFilterCriteria,
	): { ok: true; id: string } | { ok: false; error: string }
	updateSavedFilter(
		id: string,
		name: string,
		criteria: SavedFilterCriteria,
	): { ok: true } | { ok: false; error: string }
	deleteSavedFilter(id: string): void
	selectSavedFilter(id: string | null): void
	flushCatalogEvents(authoritative?: boolean): void
	clearCatalogEvents(): void
	applyDelta(delta: CatalogDelta): void
	applyPatches(patches: AppHydrationPatch[]): void
}

export type SetAppState = StoreApi<AppState>['setState']
export type GetAppState = StoreApi<AppState>['getState']

export type PersistPreferences = () => void

export type RekeyPendingLaunches = (
	rekeys: ReadonlyMap<string, string>,
	apps: AppInfo[],
) => ReadonlySet<string>

export type RunTransaction = (label: string, change: () => void) => void
