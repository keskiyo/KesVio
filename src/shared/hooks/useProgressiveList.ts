import { useCallback, useEffect, useRef, useState } from 'react'

const INITIAL_ITEMS = 48
const ITEM_BATCH = 48

interface ProgressiveList<T> {
	visible: T[]
	sentinelRef: (node: HTMLElement | null) => void
	revealMore: () => void
	remaining: number
	nextBatchCount: number
	hasMore: boolean
}

export function useProgressiveList<T>(
	items: T[],
	requiredIndex = -1,
	scopeKey?: string,
): ProgressiveList<T> {
	const [count, setCount] = useState(INITIAL_ITEMS)
	const [knownLength, setKnownLength] = useState(items.length)
	const [knownScope, setKnownScope] = useState(scopeKey)
	const observerRef = useRef<IntersectionObserver | null>(null)
	if (items.length !== knownLength || scopeKey !== knownScope) {
		setKnownLength(items.length)
		setKnownScope(scopeKey)
		if (scopeKey !== knownScope || knownLength - items.length >= ITEM_BATCH)
			setCount(INITIAL_ITEMS)
	}
	const hasMore = count < items.length

	const revealMore = useCallback(
		() => setCount(current => current + ITEM_BATCH),
		[],
	)

	useEffect(
		() => () => {
			observerRef.current?.disconnect()
			observerRef.current = null
		},
		[],
	)

	const sentinelRef = useCallback(
		(node: HTMLElement | null) => {
			observerRef.current?.disconnect()
			observerRef.current = null
			if (!node || typeof IntersectionObserver === 'undefined') return
			const observer = new IntersectionObserver(entries => {
				if (
					observerRef.current === observer &&
					entries.some(entry => entry.isIntersecting)
				)
					revealMore()
			})
			observer.observe(node)
			observerRef.current = observer
		},
		[revealMore],
	)

	const required = requiredIndex >= count && requiredIndex < items.length
	return {
		visible: hasMore
			? required
				? [...items.slice(0, count), items[requiredIndex]]
				: items.slice(0, count)
			: items,
		sentinelRef,
		revealMore,
		remaining: Math.max(items.length - count - Number(required), 0),
		nextBatchCount:
			Math.max(0, Math.min(ITEM_BATCH, items.length - count)) -
			Number(required && requiredIndex < count + ITEM_BATCH),
		hasMore,
	}
}
