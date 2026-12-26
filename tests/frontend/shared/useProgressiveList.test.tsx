import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useProgressiveList } from '../../../src/shared/hooks/useProgressiveList'

function list(size: number) {
	return Array.from({ length: size }, (_, index) => `app-${index}`)
}

let reveal: (() => void) | null = null

beforeEach(() => {
	reveal = null
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			constructor(
				callback: (entries: { isIntersecting: boolean }[]) => void,
			) {
				reveal = () => callback([{ isIntersecting: true }])
			}
			observe() {}
			disconnect() {}
		},
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('useProgressiveList', () => {
	it('reports the actual new rows if a requested row is already shown in the next batch', () => {
		const view = renderHook(() => useProgressiveList(list(96), 70))
		expect(view.result.current.visible).toHaveLength(49)
		expect(view.result.current.nextBatchCount).toBe(47)
		act(() => view.result.current.revealMore())
		expect(view.result.current.visible).toHaveLength(96)
		expect(view.result.current.nextBatchCount).toBe(0)
	})
	it('reports one final batch and changes the count on a new filter scope', () => {
		const view = renderHook(
			({ count, scope }) => useProgressiveList(list(count), -1, scope),
			{ initialProps: { count: 96, scope: 'all' } },
		)
		expect(view.result.current.nextBatchCount).toBe(48)
		act(() => view.result.current.revealMore())
		expect(view.result.current.hasMore).toBe(false)
		view.rerender({ count: 56, scope: 'filtered' })
		expect(view.result.current.nextBatchCount).toBe(8)
	})
	it('preserves the exposed rows after a small removal and resets for an actual scope change', () => {
		const view = renderHook(
			({ items, scope }) => useProgressiveList(items, -1, scope),
			{
				initialProps: { items: list(100), scope: '' },
			},
		)
		act(() => view.result.current.revealMore())
		expect(view.result.current.visible).toHaveLength(96)
		view.rerender({
			items: list(100).filter(id => id !== 'app-70'),
			scope: '',
		})
		expect(view.result.current.visible).toHaveLength(96)
		view.rerender({ items: list(99), scope: 'different query' })
		expect(view.result.current.visible).toHaveLength(48)
	})

	it('ignores a queued intersection after the observer is detached', () => {
		const view = renderHook(() => useProgressiveList(list(200)))
		act(() =>
			view.result.current.sentinelRef(document.createElement('div')),
		)
		const oldCallback = reveal
		act(() => view.result.current.sentinelRef(null))
		act(() => oldCallback?.())
		expect(view.result.current.visible).toHaveLength(48)
	})

	it('starts with one batch and reveals more on demand', () => {
		const view = renderHook(({ items }) => useProgressiveList(items), {
			initialProps: { items: list(200) },
		})

		expect(view.result.current.visible).toHaveLength(48)
		expect(view.result.current.hasMore).toBe(true)
	})

	it('returns everything once the list fits the revealed count', () => {
		const view = renderHook(({ items }) => useProgressiveList(items), {
			initialProps: { items: list(10) },
		})

		expect(view.result.current.visible).toHaveLength(10)
		expect(view.result.current.hasMore).toBe(false)
	})

	it('includes a requested app outside the first batch without mounting its predecessors', () => {
		const { result } = renderHook(() => useProgressiveList(list(200), 170))

		expect(result.current.visible).toHaveLength(49)
		expect(result.current.visible).toContain('app-170')
		expect(result.current.visible).not.toContain('app-169')
		expect(result.current.remaining).toBe(151)
	})

	// A narrowed search used to leave the revealed count where scrolling had pushed it, so
	// clearing the query mounted hundreds of cards at once instead of the first batch.
	it('drops back to one batch when the list shrinks', () => {
		const view = renderHook(({ items }) => useProgressiveList(items), {
			initialProps: { items: list(500) },
		})
		act(() =>
			view.result.current.sentinelRef(document.createElement('div')),
		)
		act(() => reveal?.())
		act(() => reveal?.())
		expect(view.result.current.visible).toHaveLength(144)

		view.rerender({ items: list(3) })
		expect(view.result.current.visible).toHaveLength(3)

		view.rerender({ items: list(500) })
		expect(view.result.current.visible).toHaveLength(48)
	})

	it('keeps the revealed count when the catalog only grows', () => {
		const view = renderHook(({ items }) => useProgressiveList(items), {
			initialProps: { items: list(100) },
		})

		view.rerender({ items: list(140) })

		expect(view.result.current.visible).toHaveLength(48)
		expect(view.result.current.hasMore).toBe(true)
	})
})
