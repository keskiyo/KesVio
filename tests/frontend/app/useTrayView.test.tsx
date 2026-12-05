import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useTrayView } from '../../../src/app/model/useTrayView'
import type { TrayView } from '../../../src/entities/system'

describe('useTrayView', () => {
	it('waits for the active dialog before opening the latest requested surface', async () => {
		let pending: TrayView | null = 'quickLaunch'
		let wake = () => {}
		const open = vi.fn()
		const client = {
			onTrayView: vi.fn(async (handler: () => void) => {
				wake = handler
				return () => {}
			}),
			takeTrayViewIntent: vi.fn(async () => {
				const value = pending
				pending = null
				return value
			}),
		}
		const { rerender } = renderHook(
			({ blocked }) => useTrayView(client, open, () => !blocked),
			{ initialProps: { blocked: true } },
		)
		await waitFor(() =>
			expect(client.takeTrayViewIntent).toHaveBeenCalled(),
		)
		await act(async () => {
			pending = 'scenarios'
			wake()
		})
		expect(open).not.toHaveBeenCalled()
		rerender({ blocked: false })
		expect(open.mock.calls).toEqual([['scenarios']])
	})

	it('consumes an early action and processes later clicks exactly once', async () => {
		let pending: TrayView | null = 'quickLaunch'
		let wake = () => {}
		const stop = vi.fn()
		const onView = vi.fn()
		const systemClient = {
			onTrayView: vi.fn(async (handler: () => void) => {
				wake = handler
				return stop
			}),
			takeTrayViewIntent: vi.fn(async () => {
				const value = pending
				pending = null
				return value
			}),
		}
		const { unmount } = renderHook(() => useTrayView(systemClient, onView))

		await waitFor(() => expect(onView).toHaveBeenCalledWith('quickLaunch'))
		await act(async () => {
			pending = 'scenarios'
			wake()
			wake()
		})
		expect(onView.mock.calls).toEqual([['quickLaunch'], ['scenarios']])
		unmount()
		expect(stop).toHaveBeenCalledOnce()
	})
})
