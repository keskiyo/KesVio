import { Menu, Search } from 'lucide-react'
import { useRef } from 'react'
import type { HeaderProps } from '../types'
import { ScanButton } from './ScanButton'
import { TopButton } from './TopButton'

interface UtilityHeaderProps extends Pick<
	HeaderProps,
	| 'menuButtonRef'
	| 'onOpenNavigation'
	| 'showMenu'
	| 'isRefreshing'
	| 'scanProgress'
	| 'onRefresh'
	| 'onCancelScan'
	| 'onScrollToTop'
> {
	title: string
	onSearch(): void
}

export function UtilityHeader({
	title,
	menuButtonRef,
	onOpenNavigation,
	showMenu,
	isRefreshing,
	scanProgress,
	onRefresh,
	onCancelScan,
	onScrollToTop,
	onSearch,
}: UtilityHeaderProps) {
	const searchButtonRef = useRef<HTMLButtonElement>(null)
	return (
		<header className="app-header-glass sticky top-0 z-300">
			<div className="mx-auto flex min-h-13 w-full max-w-375 items-center gap-2 px-5 sm:px-8">
				{showMenu && (
					<button
						ref={menuButtonRef}
						type="button"
						aria-label="Open navigation"
						className="toolbar-icon-button"
						onClick={onOpenNavigation}
					>
						<Menu size={18} aria-hidden="true" />
					</button>
				)}
				<span className="min-w-0 flex-1 truncate font-semibold">
					{title}
				</span>
				{isRefreshing && (
					<span
						role="status"
						className="min-w-0 truncate text-xs text-(--text-muted)"
						title={scanProgress?.stage}
					>
						{scanProgress?.stage ?? 'Scanning applications…'}
					</span>
				)}
				{onScrollToTop && (
					<TopButton
						focusTarget={searchButtonRef}
						onScrollToTop={onScrollToTop}
					/>
				)}
				<button
					ref={searchButtonRef}
					type="button"
					aria-label="Search catalog"
					title="Search catalog (Ctrl+F)"
					className="toolbar-icon-button"
					onClick={onSearch}
				>
					<Search size={18} aria-hidden="true" />
				</button>
				<ScanButton
					isRefreshing={isRefreshing}
					onRefresh={onRefresh}
					onCancelScan={onCancelScan}
				/>
			</div>
		</header>
	)
}
