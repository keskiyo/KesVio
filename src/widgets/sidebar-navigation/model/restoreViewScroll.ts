const RESTORE_TIMEOUT_MS = 1500

export function restoreViewScroll(scroller: HTMLElement, top: number) {
	function apply() {
		scroller.scrollTo({ top, behavior: 'auto' })
		return scroller.scrollTop >= top - 1
	}

	const content = scroller.firstElementChild
	if (apply() || !content || typeof ResizeObserver === 'undefined') return

	const input = new AbortController()
	const observer = new ResizeObserver(() => {
		if (!input.signal.aborted && apply()) stop()
	})
	const timeout = window.setTimeout(stop, RESTORE_TIMEOUT_MS)

	function stop() {
		if (input.signal.aborted) return
		input.abort()
		observer.disconnect()
		window.clearTimeout(timeout)
	}

	const options = { capture: true, passive: true, signal: input.signal }
	for (const event of ['pointerdown', 'wheel', 'keydown'])
		window.addEventListener(event, stop, options)
	observer.observe(content)
	return stop
}
