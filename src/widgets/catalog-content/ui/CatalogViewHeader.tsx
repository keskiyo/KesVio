import { countLabel } from '../../../shared/lib/countLabel'
import type { CatalogViewHeaderProps } from '../types'

export function CatalogViewHeader({
	icon: Icon,
	title,
	titleId,
	count,
	noun = 'app',
	secondaryCount,
	filteredTotal,
	announceCount,
	focusableTitle,
	description,
	action,
	actionLayout,
}: CatalogViewHeaderProps) {
	return (
		<header className="mb-7">
			<div className="flex flex-wrap items-center gap-3">
				<Icon size={26} aria-hidden="true" className="shrink-0" />
				<div className="flex min-w-0 items-baseline gap-3">
					<h1
						id={titleId}
						tabIndex={focusableTitle ? -1 : undefined}
						className="truncate text-2xl font-semibold tracking-tight text-(--text-primary)"
					>
						{title}
					</h1>
					{count !== undefined && (
						<span
							role={announceCount ? 'status' : undefined}
							className="shrink-0 text-sm text-(--text-muted)"
						>
							{filteredTotal === undefined
								? countLabel(count, noun)
								: `${count} of ${countLabel(filteredTotal, noun)}`}
							{secondaryCount &&
								` · ${countLabel(secondaryCount.count, secondaryCount.noun)}`}
						</span>
					)}
				</div>
				{action && (
					<div
						className={
							actionLayout === 'inline'
								? 'ml-auto flex shrink-0'
								: 'grid w-full sm:ml-auto sm:flex sm:w-auto sm:shrink-0'
						}
					>
						{action}
					</div>
				)}
			</div>
			{description && (
				<p
					className={`${actionLayout === 'inline' ? 'mt-0' : 'mt-2'} text-sm leading-6 text-(--text-muted)`}
				>
					{description}
				</p>
			)}
		</header>
	)
}
