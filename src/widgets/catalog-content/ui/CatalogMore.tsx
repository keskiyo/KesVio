import { useCallback, useRef } from 'react'
import { ACTION_BUTTON_NEUTRAL } from '../../../shared/ui/buttonVariants'

interface CatalogMoreProps {
	list: {
		remaining: number
		nextBatchCount: number
		revealMore(): void
		sentinelRef(node: HTMLElement | null): void
	}
}

export function CatalogMore({ list }: CatalogMoreProps) {
	const button = useRef<HTMLButtonElement | null>(null)
	const { remaining, nextBatchCount, revealMore, sentinelRef } = list
	const attach = useCallback(
		(node: HTMLButtonElement | null) => {
			button.current = node
			sentinelRef(node === document.activeElement ? null : node)
		},
		[sentinelRef],
	)
	if (!remaining) return null

	function showMore() {
		const trigger = button.current
		const grid = trigger?.parentElement
		if (!trigger || !grid) return
		const previous = new Set(grid.children)
		revealMore()
		requestAnimationFrame(() => {
			if (
				!grid.isConnected ||
				(document.activeElement !== trigger &&
					document.activeElement !== document.body)
			)
				return
			for (const item of grid.children) {
				if (item === trigger || previous.has(item)) continue
				const target = item.matches('button:not([disabled])')
					? (item as HTMLButtonElement)
					: item.querySelector<HTMLButtonElement>(
							'button:not([disabled])',
						)
				if (target) {
					target.focus()
					return
				}
			}
		})
	}

	return (
		<button
			type="button"
			ref={attach}
			onFocus={() => sentinelRef(null)}
			onBlur={() => sentinelRef(button.current)}
			onClick={showMore}
			className={`${ACTION_BUTTON_NEUTRAL} col-span-full justify-self-center`}
		>
			Show {nextBatchCount} more
		</button>
	)
}
