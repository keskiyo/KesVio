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

export function Header({
	showCatalogTotal = true,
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
	const filteredCount = activeFilter && !isRefreshing
	const hasQuery = Boolean(query.trim())
	const enterTarget =
		hasQuery && !(isRefreshing && scanProgress)
			? searchLaunch?.bestMatch
			: null

	function statusText() {
		if (isRefreshing) {
			if (!scanProgress) return 'Scanning applications…'
			return `${scanProgress.stage}${scanProgress.location ? ` · ${scanProgress.location}` : ''}${scanProgress.totalRoots > 0 ? ` · ${scanProgress.completedRoots}/${scanProgress.totalRoots}` : ''}`
		}
		if (activeFilter || enterTarget) {
			return countLabel(visibleCount, 'match')
		}
		if (hasQuery) {
			return `${countLabel(visibleCount, 'match')} in ${catalogCountText(primaryAppCount, auxiliaryToolCount)}`
		}
		if (!showCatalogTotal) return ''
		return `${catalogCountText(primaryAppCount, auxiliaryToolCount)} found`
	}

	const status = statusText()
	return (
		<header className="app-header-glass sticky top-0 z-300">
			<div
				data-center-search={!showCatalogTotal || undefined}
				className="catalog-toolbar mx-auto grid w-full max-w-375 items-center gap-x-3 gap-y-1 px-5 py-2 sm:px-8"
			>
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
				<div className="catalog-toolbar-search flex min-w-0 items-center rounded-xl lg:pointer-fine:rounded-lg">
					<SearchField
						query={query}
						searchRef={searchRef}
						onQueryChange={onQueryChange}
						searchLaunch={searchLaunch}
					/>
					{filterControl}
				</div>
				<div className="catalog-toolbar-scan">
					<ScanButton
						isRefreshing={isRefreshing}
						onRefresh={onRefresh}
						onCancelScan={onCancelScan}
					/>
				</div>
				<div className="catalog-toolbar-top">
					{onScrollToTop && (
						<TopButton
							focusTarget={searchRef}
							onScrollToTop={onScrollToTop}
						/>
					)}
				</div>
				<div className="app-header-status @container flex min-w-0 items-center gap-2 px-1">
					<p
						role="status"
						aria-live="polite"
						aria-atomic="true"
						title={status || undefined}
						className={`max-w-[70%] min-w-0 truncate text-xs empty:hidden ${filteredCount ? 'shrink-0' : ''} ${isRefreshing ? 'text-violet-700' : 'text-(--text-muted)'}`}
					>
						{filteredCount ? (
							<>
								{visibleCount}
								<span className="sr-only @min-[22rem]:not-sr-only">
									{status.slice(String(visibleCount).length)}
								</span>
							</>
						) : (
							status
						)}
						{enterTarget && (
							<span className="sr-only">{` · Enter opens ${enterTarget}`}</span>
						)}
					</p>
					{activeFilter && <FilterChip filter={activeFilter} />}
				</div>
			</div>
		</header>
	)
}
