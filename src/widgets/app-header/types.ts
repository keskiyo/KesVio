import type { ReactNode, RefObject } from 'react'
import type { ScanProgress } from '../../entities/app'

export interface ActiveFilterChip {
	name: string
	onEdit(): void
	onClear(): void
}

export interface HeaderProps {
	showCatalogTotal?: boolean
	primaryAppCount: number
	auxiliaryToolCount: number
	visibleCount: number
	query: string
	isRefreshing: boolean
	scanProgress: ScanProgress | null
	activeFilter?: ActiveFilterChip | null
	filterControl?: ReactNode
	menuButtonRef: RefObject<HTMLButtonElement>
	searchInputRef?: RefObject<HTMLInputElement>
	onOpenNavigation(): void
	onQueryChange(query: string): void
	onRefresh(): Promise<void>
	onCancelScan(): Promise<void>
	showMenu: boolean
	searchLaunch?: SearchLaunch
	onScrollToTop?: () => void
}

export interface SearchLaunch {
	bestMatch: string | null
	onSubmit(elevated: boolean): void
	onLeave(): void
}

export interface FilterChipProps {
	filter: ActiveFilterChip
}

export interface SearchFieldProps {
	query: string
	searchRef: RefObject<HTMLInputElement>
	onQueryChange(query: string): void
	searchLaunch?: SearchLaunch
}

export interface ScanButtonProps {
	isRefreshing: boolean
	onRefresh(): Promise<void>
	onCancelScan(): Promise<void>
}
