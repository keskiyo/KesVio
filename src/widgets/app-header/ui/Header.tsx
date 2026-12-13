import { Menu } from 'lucide-react'
import { useRef } from 'react'
import { FilterChip } from './FilterChip'
import { ScanButton } from './ScanButton'
import { SearchField } from './SearchField'
import { TopButton } from './TopButton'
import { countLabel } from '../../../shared/lib/countLabel'
import type { HeaderProps } from '../types'

function catalogCountText(primaryAppCount: number, auxiliaryToolCount: number) {
	return `${countLabel(primaryAppCount, 'app')} · ${countLabel(auxiliaryToolCount, 'tool')}`
}

function statusText({
	primaryAppCount,
	auxiliaryToolCount,
	visibleCount,
	query,
	isRefreshing,
	scanProgress,
	bestMatch,
}: Pick<
	HeaderProps,
	| 'primaryAppCount'
	| 'auxiliaryToolCount'
	| 'visibleCount'
	| 'query'
	| 'isRefreshing'
	| 'scanProgress'
> & { bestMatch: string | null }) {
	if (isRefreshing) {
		if (!scanProgress) return 'Scanning applications…'
		return `${scanProgress.stage}${scanProgress.location ? ` · ${scanProgress.location}` : ''}${scanProgress.totalRoots > 0 ? ` · ${scanProgress.completedRoots}/${scanProgress.totalRoots}` : ''}`
	}
	if (query.trim() && bestMatch) {
		return countLabel(visibleCount, 'match')
	}
	if (query.trim()) {
		return `${countLabel(visibleCount, 'match')} in ${catalogCountText(primaryAppCount, auxiliaryToolCount)}`
	}
	return `${catalogCountText(primaryAppCount, auxiliaryToolCount)} found`
}

export function Header({
	primaryAppCount,
	auxiliaryToolCount,
	visibleCount,
	query,
	isRefreshing,
	scanProgress,
	activeFilter,
	filterControl,
	menuButtonRef,
	searchInputRef,
	onOpenNavigation,
	onQueryChange,
	onRefresh,
	onCancelScan,
	showMenu,
	searchLaunch,
	onScrollToTop,
}: HeaderProps) {
	const fallbackRef = useRef<HTMLInputElement>(null)
	const searchRef = searchInputRef ?? fallbackRef
	const enterTarget =
		query.trim() && !(isRefreshing && scanProgress)
			? searchLaunch?.bestMatch
			: null
	const status = statusText({
		primaryAppCount,
		auxiliaryToolCount,
		visibleCount,
		query,
		isRefreshing,
		scanProgress,
		bestMatch: searchLaunch?.bestMatch ?? null,
	})
	return (
		<header className="app-header-glass sticky top-0 z-300">
			<div className="catalog-toolbar mx-auto grid w-full max-w-375 items-center gap-x-3 gap-y-1 px-5 py-2 sm:px-8">
				{showMenu && (
					<button
						ref={menuButtonRef}
						type="button"
						aria-label="Open navigation"
						onClick={onOpenNavigation}
						className="toolbar-icon-button"
					>
						<Menu size={19} aria-hidden="true" />
					</button>
				)}
				<div className="catalog-toolbar-search min-w-0">
					<SearchField
						query={query}
						searchRef={searchRef}
						onQueryChange={onQueryChange}
						searchLaunch={searchLaunch}
					/>
				</div>
				<div className="catalog-toolbar-scan">
					<ScanButton
						isRefreshing={isRefreshing}
						onRefresh={onRefresh}
						onCancelScan={onCancelScan}
					/>
				</div>
				<div className="app-header-status flex min-w-0 items-center gap-2 px-1">
					<p
						role="status"
						aria-live="polite"
						aria-atomic="true"
						className={`max-w-[70%] min-w-0 truncate text-xs ${isRefreshing ? 'text-violet-700' : 'text-(--text-muted)'}`}
					>
						{status}
						{enterTarget && (
							<span className="sr-only">{` · Enter opens ${enterTarget}`}</span>
						)}
					</p>
					{filterControl}
					{activeFilter && <FilterChip filter={activeFilter} />}
					{onScrollToTop && (
						<TopButton
							focusTarget={searchRef}
							onScrollToTop={onScrollToTop}
						/>
					)}
				</div>
			</div>
		</header>
	)
}
