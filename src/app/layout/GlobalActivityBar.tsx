import type { GlobalActivityBarProps } from '../types'

export function GlobalActivityBar({ active }: GlobalActivityBarProps) {
	if (!active) return null
	return (
		<div className="pointer-events-none fixed inset-x-0 top-9 z-400 flex flex-col items-center">
			<div
				aria-hidden="true"
				className="activity-bar h-0.5 w-full overflow-hidden bg-violet-500/15"
			>
				<span className="activity-bar-fill block h-full w-1/3 bg-violet-500" />
			</div>
		</div>
	)
}
