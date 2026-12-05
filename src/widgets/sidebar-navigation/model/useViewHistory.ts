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
) {
	const current = useRef(activeView)
	const entries = useRef<ViewVisit[]>([])
	const restore = useRef<ViewVisit | null>(null)
	const [canGoBack, setCanGoBack] = useState(false)

	useLayoutEffect(() => {
		current.current = activeView
	}, [activeView])

	const visit = useCallback(
		(next: AppView) => {
			const previous = current.current
			restore.current = null
			if (previous && previous !== next) {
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
		[setActiveView],
	)

	const back = useCallback(() => {
		let previous = entries.current.pop()
		while (previous && previous.view === current.current)
			previous = entries.current.pop()
		setCanGoBack(entries.current.length > 0)
		if (!previous) return
		restore.current = previous
		current.current = previous.view
		setActiveView(previous.view)
	}, [setActiveView])

	const returnTo = useCallback(
		(view: AppView) => {
			if (entries.current.at(-1)?.view === view) back()
			else visit(view)
		},
		[back, visit],
	)

	return { visit, back, returnTo, canGoBack, restore }
}
