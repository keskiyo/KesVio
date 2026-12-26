import type { ReactNode, RefObject } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { AppInfo, AppView, SearchScopeCounts } from '../../entities/app'
import type { AppCategory, CategoryDefinition } from '../../entities/category'
import type { Scenario } from '../../entities/scenario'
import type { AppFileActions } from '../../features/app-actions'

export interface SearchScopeArea {
	key: keyof SearchScopeCounts
	view: AppView
	label: string
}

export interface SearchScopeHintProps {
	counts: SearchScopeCounts
	activeView: AppView
	onSelectView(view: AppView): void
	inline?: boolean
	fallback?: ReactNode
}

export interface CatalogViewHeaderProps {
	filteredTotal?: number
	announceCount?: boolean
	focusableTitle?: boolean
	icon: LucideIcon
	title: string
	titleId: string
	count?: number
	noun?: string
	secondaryCount?: { count: number; noun: string }
	description?: string
	action?: ReactNode
	actionLayout?: 'inline'
}

export interface ViewEmptyStateProps {
	icon: LucideIcon
	title: string
	description: string
}

interface GridContentProps {
	apps: AppInfo[]
	hasQuery: boolean
	emptySearch?: ReactNode
	favoriteAppIds: string[]
	categories: CategoryDefinition[]
	categoryOrder: AppCategory[]
	onLaunch(app: AppInfo): Promise<void>
	onMoveApp(id: string, category: AppCategory): void
	onInfo(app: AppInfo): void
	onManageInWindows(): Promise<void>
	fileActions: AppFileActions
	onDemote(id: string): void
}

export interface AuxiliaryGridProps extends GridContentProps {
	onPromote(id: string): void
}

interface CatalogGridProps extends GridContentProps {
	onToggleFavorite(id: string): void
	onHide(id: string): void
	onRestore(id: string): void
}

export interface FavoriteScenariosPanel {
	scenarios: Scenario[]
	apps: AppInfo[]
	runningId: string | null
	isScenarioRunning: boolean
	onRun(id: string): void
	onSetup(id: string): void
	onToggleFavorite(id: string): void
}

export interface FavoritesGridProps extends CatalogGridProps {
	favoriteScenarios: FavoriteScenariosPanel
}

export interface HiddenGridProps extends CatalogGridProps {
	hasSavedFilter?: boolean
	onRestoreAll(ids: string[]): void
}

export interface CategoryHeaderProps {
	editButtonRef: RefObject<HTMLButtonElement>
	category: AppCategory
	label: string
	appCount: number
	driveOffline?: boolean
	collapsed: boolean
	onToggle?(): void
	onEdit(): void
}
