import { ArrowUp } from 'lucide-react'
import type { RefObject } from 'react'

interface TopButtonProps {
	focusTarget: RefObject<HTMLElement | null>
	onScrollToTop(): void
}

export function TopButton({ focusTarget, onScrollToTop }: TopButtonProps) {
	return (
		<button
			type="button"
			aria-label="Back to top"
			title="Back to top"
			onClick={event => {
				if (event.detail === 0)
					focusTarget.current?.focus({ preventScroll: true })
				onScrollToTop()
			}}
			className="toolbar-top-button group inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-(--text-secondary) hover:bg-(--surface-raised) hover:text-(--text-primary) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) pointer-coarse:h-11 pointer-coarse:min-w-11"
		>
			<ArrowUp
				size={14}
				aria-hidden="true"
				className="motion-safe:transition-transform motion-safe:duration-(--motion-fast) motion-safe:group-hover:-translate-y-0.5"
			/>
			Top
		</button>
	)
}
