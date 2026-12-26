import { topmostModal } from './modalLayering'

const MODAL_FOCUSABLE =
	'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'

function isReachable(element: HTMLElement): boolean {
	if (
		element.tabIndex < 0 ||
		element.matches(':disabled') ||
		element.closest('[hidden], [inert], [aria-hidden="true"]') ||
		getComputedStyle(element).visibility === 'hidden'
	)
		return false
	for (
		let ancestor: HTMLElement | null = element;
		ancestor;
		ancestor = ancestor.parentElement
	) {
		if (getComputedStyle(ancestor).display === 'none') return false
	}
	return true
}

export function reachableFocusTargets(container: HTMLElement) {
	return Array.from(
		container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE),
	).filter(isReachable)
}
const FOCUSABLE =
	'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

export function keepFocusNearRemovedItem(
	item: Element | null | undefined,
	group?: Element | null,
	fallback?: HTMLElement | null,
) {
	if (!item) return
	const neighbours = [
		item.nextElementSibling,
		item.previousElementSibling,
		group,
		group?.nextElementSibling,
		group?.previousElementSibling,
	]
	setTimeout(() => {
		if (item.isConnected) return
		const active = document.activeElement
		if (active && active !== document.body) return
		for (const neighbour of neighbours) {
			const target = neighbour?.isConnected
				? Array.from(
						neighbour.querySelectorAll<HTMLElement>(FOCUSABLE),
					).find(isReachable)
				: undefined
			if (target) {
				target.focus({ preventScroll: true })
				return
			}
		}
		if (fallback?.isConnected && isRendered(fallback))
			restoreFocus(fallback)
	}, 0)
}

function isRendered(element: HTMLElement) {
	return !element.closest('[hidden], [inert], [aria-hidden="true"]')
}

function counterpartOf(
	element: HTMLElement,
	root: ParentNode = document,
): HTMLElement | null {
	const label = element.getAttribute('aria-label')
	if (!label) return null
	return (
		Array.from(root.querySelectorAll<HTMLElement>('[aria-label]')).find(
			candidate =>
				candidate.getAttribute('aria-label') === label &&
				candidate.matches(FOCUSABLE) &&
				isRendered(candidate),
		) ?? null
	)
}

export function restoreFocus(target: Element | null) {
	const modal = topmostModal()
	if (modal) {
		if (
			target instanceof HTMLElement &&
			modal.contains(target) &&
			isReachable(target)
		) {
			target.focus({ preventScroll: true })
			return
		}
		const active = document.activeElement
		if (
			active === modal ||
			(active instanceof HTMLElement &&
				modal.contains(active) &&
				isReachable(active))
		)
			return
		const counterpart =
			target instanceof HTMLElement ? counterpartOf(target, modal) : null
		const fallback =
			(counterpart && isReachable(counterpart)
				? counterpart
				: reachableFocusTargets(modal)[0]) ?? modal
		if (fallback === modal && !modal.hasAttribute('tabindex'))
			modal.tabIndex = -1
		fallback.focus({ preventScroll: true })
		return
	}
	if (!(target instanceof HTMLElement) || target === document.body) return
	if (target.isConnected) {
		target.focus({ preventScroll: true })
		return
	}
	const active = document.activeElement
	if (active && active !== document.body && active.isConnected) return
	const fallback =
		counterpartOf(target) ??
		document.querySelector<HTMLElement>(`main :is(${FOCUSABLE})`)
	fallback?.focus({ preventScroll: true })
}
