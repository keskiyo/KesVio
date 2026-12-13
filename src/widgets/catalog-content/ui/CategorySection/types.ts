import type { ReactNode } from 'react'
import type { AppInfo } from '../../../../entities/app'
import type {
	AppCategory,
	CategoryDefinition,
} from '../../../../entities/category'
import type { AppFileActions } from '../../../../features/app-actions'

export interface CategorySectionProps {
	category: AppCategory
	definition: CategoryDefinition
	categories: CategoryDefinition[]
	categoryOrder: AppCategory[]
	apps: AppInfo[]
	groupPublishers: boolean
	collapsed: boolean
	favoriteIds: ReadonlySet<string>
	onToggle?(): void
	onViewAll?(): void
	onToggleFavorite(id: string): void
	onLaunch(app: AppInfo): Promise<void>
	onMoveApp(id: string, category: AppCategory): void
	onInfo(app: AppInfo): void
	onManageInWindows(): Promise<void>
	fileActions: AppFileActions
	onHide(id: string): void
	onRestore(id: string): void
	onDemote(id: string): void
	onRenameCategory(
		id: string,
		label: string,
	): { ok: true } | { ok: false; error: string }
	onDeleteCategory(id: string): { ok: true } | { ok: false; error: string }
}

export interface PublisherGroupProps {
	publisher: string
	apps: AppInfo[]
	revealAppId?: string
	renderApp(app: AppInfo): ReactNode
}
