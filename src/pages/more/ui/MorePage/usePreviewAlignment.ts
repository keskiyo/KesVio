import { useLayoutEffect, useRef } from 'react'

export function usePreviewAlignment() {
	const ref = useRef<HTMLDivElement>(null)

	useLayoutEffect(() => {
		const grid = ref.current
		const left = grid?.children[0]
		const right = grid?.children[1]
		if (!grid || !left || !right || typeof ResizeObserver === 'undefined')
			return

		const observer = new ResizeObserver(() => {
			const difference =
				left.getBoundingClientRect().height -
				right.getBoundingClientRect().height
			grid.style.setProperty(
				'--preview-height-difference',
				`${difference}px`,
			)
		})
		observer.observe(left, { box: 'border-box' })
		observer.observe(right, { box: 'border-box' })
		return () => observer.disconnect()
	}, [])

	return ref
}
