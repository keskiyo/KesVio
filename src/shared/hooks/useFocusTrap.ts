import { useEffect, type RefObject } from 'react'
import { isTopmostModal } from '../lib/modalLayering'

import { reachableFocusTargets } from '../lib/focus'

export function useFocusTrap(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const container = ref.current
		if (!container) return
		function onKeyDown(event: KeyboardEvent) {
			if (
				event.key !== 'Tab' ||
				event.defaultPrevented ||
				!container ||
				!isTopmostModal(container)
			)
				return
			const items = reachableFocusTargets(container)
			if (items.length === 0) {
				event.preventDefault()
				if (!container.hasAttribute('tabindex')) container.tabIndex = -1
				container.focus({ preventScroll: true })
				return
			}
			const first = items[0]
			const last = items[items.length - 1]
			const active = document.activeElement
			if (event.shiftKey) {
				if (
					active === first ||
					!items.includes(active as HTMLElement)
				) {
					event.preventDefault()
					last.focus()
				}
			} else if (
				active === last ||
				!items.includes(active as HTMLElement)
			) {
				event.preventDefault()
				first.focus()
			}
		}
		document.addEventListener('keydown', onKeyDown)
		return () => document.removeEventListener('keydown', onKeyDown)
	}, [ref])
}
