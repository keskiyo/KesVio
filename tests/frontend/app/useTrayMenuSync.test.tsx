import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useTrayMenuSync } from '../../../src/app/model/useTrayMenuSync'

it('sends one newest menu after the previous invocation resolves and retries a failure once', async () => {
	let complete = () => {}
	const previous = new Promise<void>(resolve => {
		complete = resolve
	})
	const send = vi
		.fn<(entries: string[]) => Promise<void>>()
		.mockReturnValueOnce(previous)
		.mockRejectedValueOnce(new Error('menu unavailable'))
		.mockResolvedValue(undefined)
	const { rerender } = renderHook(
		({ entries }) => useTrayMenuSync(entries, send),
		{ initialProps: { entries: ['available'] } },
	)
	rerender({ entries: ['disconnected'] })
	rerender({ entries: ['reconnected'] })
	expect(send.mock.calls).toEqual([[['available']]])
	await act(async () => complete())
	await waitFor(() =>
		expect(send.mock.calls).toEqual([
			[['available']],
			[['reconnected']],
			[['reconnected']],
		]),
	)
})
