import { ChevronDown, ChevronRight } from 'lucide-react'
import { useSpotlight } from '../../../../shared/hooks/useSpotlight'
import { INSTALLERS_DOCS_CATEGORY } from '../../../../entities/app'
import { categoryLabel } from '../../../../entities/category'
import { CollapsiblePanel } from '../../../../shared/ui/CollapsiblePanel'
import { SpotlightLayer } from '../../../../shared/ui/SpotlightLayer'
import { ArtifactBranch } from './ArtifactBranch'
import { MENU_PANEL } from './data'
import type { CategorySubmenuProps } from './types'

export function CategorySubmenu({
	categories,
	categoryOrder,
	activeCategory,
	onSelect,
	onSelectArtifact,
	onExpand,
	expandedCategory,
	menuRef,
	position,
	onKeyDown,
	label,
}: CategorySubmenuProps) {
	const spotlight = useSpotlight()

	return (
		<div
			ref={menuRef}
			onKeyDown={onKeyDown}
			style={position}
			role="menu"
			aria-label={label}
			className={MENU_PANEL}
		>
			{categoryOrder.map(category => {
				const expandable = category === INSTALLERS_DOCS_CATEGORY
				const expanded = expandable && category === expandedCategory
				const disconnected =
					categories.find(item => item.id === category)
						?.disconnected === true
				const Chevron = expanded ? ChevronDown : ChevronRight
				return (
					<div key={category} className="flex flex-col gap-0.5">
						<button
							type="button"
							role="menuitem"
							disabled={disconnected}
							title={
								disconnected ? 'Drive not connected' : undefined
							}
							aria-current={
								category === activeCategory ? 'true' : undefined
							}
							aria-haspopup={expandable ? 'menu' : undefined}
							aria-expanded={expandable ? expanded : undefined}
							onClick={() =>
								expandable
									? onExpand(category)
									: onSelect(category)
							}
							{...spotlight}
							className={`relative flex w-full items-center rounded-lg px-2.5 py-1.5 text-[13px] focus-visible:outline-2 focus-visible:outline-violet-500 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3 sm:py-2 sm:text-sm ${category === activeCategory ? 'bg-violet-500/18 font-medium text-violet-300' : 'text-slate-600 enabled:hover:bg-slate-500/15'}`}
						>
							<SpotlightLayer size={60} />
							<span className="min-w-0 flex-1 text-left wrap-anywhere">
								{categoryLabel(categories, category)}
							</span>
							{expandable && (
								<Chevron
									size={15}
									className="shrink-0"
									aria-hidden="true"
								/>
							)}
						</button>
						{expandable && (
							<CollapsiblePanel open={expanded}>
								<ArtifactBranch
									label={categoryLabel(categories, category)}
									onSelect={onSelectArtifact}
								/>
							</CollapsiblePanel>
						)}
					</div>
				)
			})}
		</div>
	)
}
