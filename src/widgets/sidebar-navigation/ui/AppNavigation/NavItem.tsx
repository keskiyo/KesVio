import { countLabel } from '../../../../shared/lib/countLabel'
import { navigationItemClass } from './data'
import type { NavItemProps } from './types'

export function NavItem({
	icon: Icon,
	label,
	active,
	count,
	secondaryCount,
	className,
	onClick,
}: NavItemProps) {
	const total =
		secondaryCount === undefined ? count : (count ?? 0) + secondaryCount
	const description =
		secondaryCount === undefined
			? count === undefined
				? label
				: `${label} ${count}`
			: `${label} ${countLabel(count ?? 0, 'app')}, ${countLabel(secondaryCount, 'scenario')}`
	return (
		<button
			type="button"
			onClick={onClick}
			aria-current={active ? 'page' : undefined}
			aria-label={description}
			title={description}
			className={`${navigationItemClass(active)}${className ? ` ${className}` : ''}`}
		>
			<Icon className="shrink-0" size={17} aria-hidden="true" />{' '}
			<span className="min-w-0 truncate">{label}</span>
			{total !== undefined &&
				(secondaryCount === undefined || total > 0) && (
					<span className="ml-auto shrink-0 text-xs text-(--text-muted) tabular-nums">
						{total}
					</span>
				)}
		</button>
	)
}
