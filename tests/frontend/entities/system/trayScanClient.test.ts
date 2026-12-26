import { describe, expect, it, vi } from 'vitest'

const { invoke, listen } = vi.hoisted(() => ({
	invoke: vi.fn(),
	listen: vi.fn(),
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen, emit: vi.fn() }))
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }))

import { tauriSystemClient } from '../../../../src/entities/system/api/systemClient'

describe('tray scan transport', () => {
	it('forwards only witnessed app-launch events from the clicked tray row', async () => {
		vi.stubGlobal('__TAURI_INTERNALS__', {})
		listen.mockClear()
		const stop = vi.fn()
		listen.mockResolvedValue(stop)
		try {
			const launch = vi.fn()
			const unlisten = await tauriSystemClient.onTrayLaunchApp?.(launch)
			expect(listen).toHaveBeenCalledWith(
				'tray://launch-app',
				expect.any(Function),
			)
			const receive = listen.mock.calls[0]?.[1] as (event: {
				payload: unknown
			}) => void
			receive({ payload: { id: 'editor' } })
			receive({ payload: { id: 'editor', expectedIdentity: 9 } })
			receive({ payload: null })
			expect(launch).not.toHaveBeenCalled()
			receive({
				payload: {
					id: 'editor',
					expectedIdentity: '11111111|editor-a',
				},
			})
			expect(launch).toHaveBeenCalledExactlyOnceWith(
				'editor',
				'11111111|editor-a',
			)
			unlisten?.()
			expect(stop).toHaveBeenCalledOnce()
		} finally {
			listen.mockClear()
			vi.unstubAllGlobals()
		}
	})

	it('sends busy state and connects the unit full-scan event with teardown', async () => {
		vi.stubGlobal('__TAURI_INTERNALS__', {})
		const stop = vi.fn()
		listen.mockResolvedValue(stop)
		invoke.mockResolvedValue(undefined)
		try {
			await tauriSystemClient.setTrayScanState?.(true)
			expect(invoke).toHaveBeenCalledWith('set_tray_scan_state', {
				busy: true,
			})
			const run = vi.fn()
			const unlisten = await tauriSystemClient.onTrayForceFullScan?.(run)
			expect(listen).toHaveBeenCalledWith(
				'tray://force-full-scan',
				expect.any(Function),
			)
			const receive = listen.mock.calls[0]?.[1] as (event: {
				payload: null
			}) => void
			receive({ payload: null })
			expect(run).toHaveBeenCalledOnce()
			unlisten?.()
			expect(stop).toHaveBeenCalledOnce()
		} finally {
			vi.unstubAllGlobals()
		}
	})
})
