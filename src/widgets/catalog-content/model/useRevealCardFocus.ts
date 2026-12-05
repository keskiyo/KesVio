import { useEffect } from 'react'

const REVEAL_TIMEOUT_MS = 1000

export function useRevealCardFocus(id: string | undefined) {
	useEffect(() => {
		if (!id) return
		const root = document.querySelector('.app-shell') ?? document.body
		let frame = 0
		const observer = new MutationObserver(schedule)
		const timeout = window.setTimeout(stop, REVEAL_TIMEOUT_MS)
		function stop() {
			observer.disconnect()
			window.clearTimeout(timeout)
			if (frame) cancelAnimationFrame(frame)
		}
		function focus() {
			frame = 0
			const card = [
				...root.querySelectorAll<HTMLButtonElement>('[data-app-id]'),
			].find(
				node => node.dataset.appId === id && !node.closest('[inert]'),
			)
			if (!card) return
			const target = card.disabled
				? card
						.closest('article')
						?.querySelector<HTMLButtonElement>(
							'button[aria-haspopup="menu"]',
						)
				: card
			if (!target) return
			target.focus({ preventScroll: true })
			target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
			stop()
		}
		function schedule() {
			if (!frame) frame = requestAnimationFrame(focus)
		}
		observer.observe(root, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['inert'],
		})
		schedule()
		return stop
	}, [id])
}
