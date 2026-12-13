import { useCallback, useRef, useState } from 'react'

const PREVIEW_ROWS = 2
const MINIMUM_WINDOW_COLUMNS = 2

export function useCategoryPreview() {
	const [limit, setLimit] = useState(PREVIEW_ROWS * MINIMUM_WINDOW_COLUMNS)
	const observer = useRef<ResizeObserver | null>(null)
	const gridRef = useCallback((grid: HTMLDivElement | null) => {
		observer.current?.disconnect()
		observer.current = null
		if (!grid) return

		const measure = () => {
			const columns = window
				.getComputedStyle(grid)
				.gridTemplateColumns.split(' ')
				.filter(track => track.endsWith('px')).length
			if (columns) setLimit(columns * PREVIEW_ROWS)
		}
		measure()
		if (typeof ResizeObserver === 'undefined') return
		observer.current = new ResizeObserver(measure)
		observer.current.observe(grid)
	}, [])

	return { gridRef, limit }
}
