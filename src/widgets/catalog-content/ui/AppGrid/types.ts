import type {
	AppInfo,
	AppView,
	CatalogDiagnostics,
	SearchScopeCounts,
} from '../../../../entities/app'
import type {
	AppCategory,
	CategoryDefinition,
} from '../../../../entities/category'
import type { AppFileActions } from '../../../../features/app-actions'
import type { FavoriteScenariosPanel } from '../../types'

export interface AppGridProps {
	apps: AppInfo[]
	installedApps: AppInfo[]
	isLoading: boolean
	hasQuery: boolean
	searchQuery?: string
	bestMatch?: AppInfo | null
	diagnostics?: CatalogDiagnostics | null
	isRefreshing?: boolean
	activeView: AppView
	categoryOrder: AppCategory[]
	categories: CategoryDefinition[]
	collapsedCategories: AppCategory[]
	favoriteAppIds: string[]
	favoriteScenarios: FavoriteScenariosPanel
	searchScopeCounts: SearchScopeCounts
	revealAppId?: string
	onSelectView(view: AppView): void
	onCheckMissingApp?(): Promise<CatalogDiagnostics | null>
	onClearFilter?(): void
	onConfigureFolders?(): void
	onBack(): void
	onToggleCategory(category: AppCategory): void
	onToggleFavorite(id: string): void
	onMoveApp(id: string, category: AppCategory): void
	onRenameCategory(
		id: string,
		label: string,
	): { ok: true } | { ok: false; error: string }
	onDeleteCategory(id: string): { ok: true } | { ok: false; error: string }
	onLaunch(app: AppInfo): Promise<void>
	onInfo(app: AppInfo): void
	onOpenFolder(app: AppInfo): Promise<void>
	onManageInWindows(): Promise<void>
	fileActions: AppFileActions
	onHide(id: string): void
	onRestore(id: string): void
	onRestoreAll(ids: string[]): void
	onPromoteAuxiliary(id: string): void
	onDemoteAuxiliary(id: string): void
}
