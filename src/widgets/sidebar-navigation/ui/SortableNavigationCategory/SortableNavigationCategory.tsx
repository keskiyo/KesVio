import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useSpotlight } from '../../../../shared/hooks/useSpotlight'
import { SpotlightLayer } from '../../../../shared/ui/SpotlightLayer'
import {
	categoryAccent,
	navigationCategoryCountClass,
	navigationCategoryRowClass,
} from './data'
import type { SortableNavigationCategoryProps } from '../../types'

export function SortableNavigationCategory({
	category,
	count,
	label,
	active = false,
	accent: customAccent,
	disconnected = false,
	isDragPreviewActive = false,
	onSelect,
}: SortableNavigationCategoryProps) {
	const {
		attributes,
		listeners,
		setActivatorNodeRef,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: `navigation-category:${category}`,
		data: { type: 'category-sort', category },
	})
	const style = {
		transform: isDragging ? undefined : CSS.Transform.toString(transform),
		transition: isDragging ? undefined : transition,
	}
	const spotlight = useSpotlight()
	const accent = disconnected
		? 'slate'
		: categoryAccent(category, customAccent)

	return (
		<button
			type="button"
			aria-label={disconnected ? `${label}, drive not connected` : label}
			aria-current={active ? 'page' : undefined}
			title={`${disconnected ? 'Drive not connected. ' : ''}Click or press Enter to open, drag or press Space to reorder`}
			onClick={() => onSelect(category)}
			onPointerMove={spotlight.onPointerMove}
			onPointerEnter={spotlight.onPointerEnter}
			onPointerLeave={spotlight.onPointerLeave}
			style={style}
			data-category-accent={accent}
			className={`${navigationCategoryRowClass} cursor-grab touch-none transition-[background-color,border-color,box-shadow,transform] hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong) active:cursor-grabbing aria-[current=page]:bg-(--color-palette-selected) motion-reduce:transition-none ${isDragPreviewActive ? 'opacity-0' : ''}`}
			{...attributes}
			{...listeners}
			ref={node => {
				setNodeRef(node)
				setActivatorNodeRef(node)
			}}
		>
			<SpotlightLayer size={90} />
			<span
				className={`block min-w-0 flex-1 truncate ${disconnected ? 'text-(--text-muted)' : ''}`}
			>
				{label}
			</span>
			{disconnected && (
				<span className="mx-2 shrink-0 text-[11px] text-(--text-muted)">
					Disconnected
				</span>
			)}
			<span className={navigationCategoryCountClass}>{count}</span>
		</button>
	)
}
