import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { ICON_BUTTON } from '../../../shared/ui/buttonVariants'

interface PinnedActionProps {
	label: string
	onMoveUp?: () => void
	onMoveDown?: () => void
	onRemove(): void
}

export function PinnedAction({
	label,
	onMoveUp,
	onMoveDown,
	onRemove,
}: PinnedActionProps) {
	return (
		<li className="flex items-center gap-1 rounded-xl border border-(--border-neutral) p-2">
			<span className="min-w-0 flex-1 text-sm wrap-anywhere">
				{label}
			</span>
			<button
				type="button"
				className={ICON_BUTTON}
				aria-label={`Move ${label} up`}
				disabled={!onMoveUp}
				onClick={onMoveUp}
			>
				<ArrowUp size={15} aria-hidden="true" />
			</button>
			<button
				type="button"
				className={ICON_BUTTON}
				aria-label={`Move ${label} down`}
				disabled={!onMoveDown}
				onClick={onMoveDown}
			>
				<ArrowDown size={15} aria-hidden="true" />
			</button>
			<button
				type="button"
				className={ICON_BUTTON}
				aria-label={`Remove ${label}`}
				onClick={onRemove}
			>
				<X size={15} aria-hidden="true" />
			</button>
		</li>
	)
}
