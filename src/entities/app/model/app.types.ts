import type { AppCategory } from '../../category'

export type AppLaunchKind = 'executable' | 'shortcut' | 'app_user_model_id'
export type AppSourceKind =
	'registry' | 'start_menu' | 'start_apps' | 'msix' | 'steam' | 'portable'
export type AppPlatformKind =
	'steam' | 'battle_net' | 'microsoft_store' | 'portable'
export type AppVisibilityClass = 'primary' | 'auxiliary' | 'rejected'
export type AppArtifactKind = 'application' | 'installer' | 'documentation'

export type CatalogArtifactKind = Exclude<AppArtifactKind, 'application'>
export type AppArchitecture =
	'x86' | 'x64' | 'arm64' | 'notApplicable' | 'unknown'
export type AppSignatureStatus = 'verified' | 'unsigned' | 'unavailable'
export type AppVisibilityReason =
	| 'start_menu_registration'
	| 'windows_app_registration'
	| 'steam_registration'
	| 'portable_candidate'
	| 'product_metadata'
	| 'registered_product'
	| 'executable_product_match'
	| 'runtime_directory'
	| 'product_component'
	| 'documentation_shortcut'
	| 'installer'
	| 'maintenance_executable'
	| 'framework_package'
	| 'shell_location_shortcut'
	| 'sdk_sample'
	| 'command_environment'
	| 'console_application'
	| 'insufficient_launch_evidence'
	| 'unknown'

export interface AppInfo {
	id: string
	name: string
	path: string
	iconBase64: string | null
	artifactKind?: AppArtifactKind
	category: AppCategory
	launchKind: AppLaunchKind
	sourceKind: AppSourceKind
	platformKind: AppPlatformKind | null
	description: string | null
	version: string | null
	publisher: string | null
	productName?: string | null
	originalFilename?: string | null
	installLocation: string | null
	canUninstall: boolean
	canonicalIdentity?: string | null
	preferenceIdentity?: string | null
	legacyPreferenceIdentities?: string[]
	isolatedPreferenceIdentity?: string
	userPromoted?: boolean
	userPlacedArtifact?: boolean
	visibilityClass?: AppVisibilityClass
	visibilityScore?: number
	visibilityReasons?: AppVisibilityReason[]
	targetAvailability?: string | null
	categoryReasons?: string[]
	closeRisk?: string | null
	scanFolder?: string | null
	volumeId?: string | null
}

export interface AppDetails {
	fileSizeBytes: number | null
	fileCreatedAt: number | null
	fileModifiedAt: number | null
	architecture: AppArchitecture
	signature: AppSignatureStatus
	executableExists: boolean | null
	installLocationExists: boolean | null
	canOpenFolder?: boolean
}

export interface FolderSize {
	bytes: number
	files: number
	complete: boolean
}

export type AppView =
	| 'all'
	| `category:${AppCategory}`
	| 'favorites'
	| 'more'
	| 'scenarios'
	| 'settings'
	| 'catalog_health'
	| 'backup_restore'
	| 'hidden'
	| 'auxiliary'
	| 'installers_docs'

export interface CatalogSnapshot {
	apps: AppInfo[]
	hasCache: boolean
	generation?: number
	diagnostics?: CatalogDiagnostics | null
}

export interface CatalogScanResult {
	apps: AppInfo[]
	generation: number
	diagnostics?: CatalogDiagnostics | null
}

export type SourceHealthState =
	| 'never_run'
	| 'fresh'
	| 'stale'
	| 'incomplete'
	| 'failed_without_snapshot'
	| 'unknown'

export type SourceErrorKind =
	'cancelled' | 'timed_out' | 'entry_limit' | 'provider_failed' | 'unknown'

export interface SourceHealth {
	key: string
	state: SourceHealthState
	lastAttemptAt: number | null
	lastSuccessAt: number | null
	consecutiveFailures: number
	lastDurationMs: number | null
	lastError: SourceErrorKind | null
	recordCount: number
}

export interface TargetAvailabilityDiff {
	byReason: Record<string, number>
	keptByNewRule: number
}

export interface CatalogDiagnostics {
	completedAt: number
	durationMs: number
	mode: 'watch' | 'startup' | 'refresh' | 'force'
	totalApps: number
	sourceCounts: Record<string, number>
	visibilityCounts?: Record<string, number>
	added: number
	removed: number
	updated: number
	sources?: SourceHealth[]
	targetAvailability?: TargetAvailabilityDiff
	unreachableFolders?: number
}

export interface CatalogChangeSummary {
	added: number
	removed: number
	updated: number
}

export interface CatalogDelta {
	generation: number
	upserted: AppInfo[]
	removedIds: string[]
	summary: CatalogChangeSummary
}

export interface AppHydrationPatch {
	id: string
	generation: number
	platformKind?: AppPlatformKind
	iconBase64?: string
	description?: string
	version?: string
	publisher?: string
	productName?: string
	originalFilename?: string
	installLocation?: string
	canUninstall?: boolean
}

export interface ScanProgress {
	stage: string
	location: string | null
	completedRoots: number
	totalRoots: number
}

export interface LaunchStatus {
	id: string
	requestId: number | null
	state: 'ready' | 'submitted' | 'failed'
}

export interface CloseAppsResult {
	closed: number
	notRunning: number
	unavailable: number
	blocked?: number
	failed: number
}

export interface CloseProgress {
	stage: 'asking' | 'waiting' | 'terminating'
	running: number
	secondsLeft: number
}

export interface AppsClient {
	getApps(): Promise<CatalogSnapshot>
	refreshApps(): Promise<CatalogScanResult>
	forceFullScan?(): Promise<CatalogScanResult>
	resetCatalogCache?(): Promise<CatalogScanResult>
	clearIconCache?(): Promise<void>
	hydrateVisibleIcons?(ids: string[]): Promise<void>
	startBackgroundSync?(): Promise<void>
	cancelScan(): Promise<void>
	launchApp(app: {
		id: string
		requestId: number
		expectedIdentity?: string
	}): Promise<void>
	launchAppElevated?(app: {
		id: string
		requestId: number
		expectedIdentity?: string
	}): Promise<void>
	canLaunchElevated?(
		app: Pick<
			AppInfo,
			'id' | 'volumeId' | 'preferenceIdentity' | 'canonicalIdentity'
		>,
	): Promise<boolean>
	closeApps(
		ids: string[],
		allowForce?: boolean,
		expectedIdentities?: Record<string, string>,
		protectedLaunches?: Record<string, string>,
	): Promise<CloseAppsResult>
	getAppDetails(id: string, expectedIdentity?: string): Promise<AppDetails>
	openAppFolder(id: string, expectedIdentity?: string): Promise<void>
	measureAppFolder?(
		id: string,
		expectedIdentity?: string,
	): Promise<FolderSize>
	onCatalogDelta?(handler: (delta: CatalogDelta) => void): Promise<() => void>
	onCatalogPatches?(
		handler: (patches: AppHydrationPatch[]) => void,
	): Promise<() => void>
	onCatalogDiagnostics?(
		handler: (diagnostics: CatalogDiagnostics) => void,
	): Promise<() => void>
	onScanProgress(
		handler: (progress: ScanProgress) => void,
	): Promise<() => void>
	onLaunchStatus?(
		handler: (status: LaunchStatus) => void,
	): Promise<() => void>
	onCloseProgress?(
		handler: (progress: CloseProgress) => void,
	): Promise<() => void>
}
