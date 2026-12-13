import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { AppView } from '../../../entities/app'

const HISTORY_LIMIT = 32

interface ViewVisit {
	view: AppView
	top: number
}

export function useViewHistory(
	activeView: AppView | undefined,
	setActiveView: (view: AppView) => void,
	isViewAvailable: (view: AppView) => boolean,
) {
	const current = useRef(activeView)
	const entries = useRef<ViewVisit[]>([])
	const restore = useRef<ViewVisit | null>(null)
	const [canGoBack, setCanGoBack] = useState(false)

	useLayoutEffect(() => {
		current.current = activeView
	}, [activeView])
	useLayoutEffect(() => {
		entries.current = entries.current.filter(entry =>
			isViewAvailable(entry.view),
		)
		setCanGoBack(entries.current.length > 0)
	}, [isViewAvailable])

	const visit = useCallback(
		(next: AppView) => {
			if (!isViewAvailable(next)) return
			const previous = current.current
			restore.current = null
			if (previous && previous !== next && isViewAvailable(previous)) {
				entries.current.push({
					view: previous,
					top:
						document.getElementById('catalog-scroll')?.scrollTop ??
						0,
				})
				if (entries.current.length > HISTORY_LIMIT)
					entries.current.shift()
				setCanGoBack(true)
			}
			current.current = next
			setActiveView(next)
		},
		[isViewAvailable, setActiveView],
	)

	const back = useCallback(
		(fallback?: AppView) => {
			let previous = entries.current.pop()
			while (previous && previous.view === current.current)
				previous = entries.current.pop()
			setCanGoBack(entries.current.length > 0)
			if (!previous && fallback) previous = { view: fallback, top: 0 }
			if (!previous) return
			restore.current = previous
			current.current = previous.view
			setActiveView(previous.view)
		},
		[setActiveView],
	)

	const returnTo = useCallback(
		(view: AppView) => {
			if (entries.current.at(-1)?.view === view) back()
			else visit(view)
		},
		[back, visit],
	)

	return { visit, back, returnTo, canGoBack, restore }
}
