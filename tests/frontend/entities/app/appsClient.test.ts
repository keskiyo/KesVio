import { beforeEach, describe, expect, it, vi } from 'vitest'
import contract from '../../../../src-tauri/tests/fixtures/ipc/contract.json'

const recorded = contract as unknown as { errorCodes: string[] }

const invokeMock = vi.fn()
const listenMock = vi.fn()

vi.mock('@tauri-apps/api/core', () => ({
	invoke: invokeMock,
}))

vi.mock('@tauri-apps/api/event', () => ({
	listen: listenMock,
}))

describe('tauri app client browser fallback', () => {
	it('carries the displayed identity into details and folder operations', async () => {
		;(globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ =
			{}
		const { tauriAppsClient } =
			await import('../../../../src/entities/app/api/appsClient')
		const expectedIdentity = '11111111|volume:editor'
		await tauriAppsClient.getAppDetails('editor', expectedIdentity)
		expect(invokeMock).toHaveBeenLastCalledWith('get_app_details', {
			id: 'editor',
			expectedIdentity,
		})
		await tauriAppsClient.openAppFolder('editor', expectedIdentity)
		expect(invokeMock).toHaveBeenLastCalledWith('open_app_folder', {
			id: 'editor',
			expectedIdentity,
		})
		await tauriAppsClient.measureAppFolder?.('editor', expectedIdentity)
		expect(invokeMock).toHaveBeenLastCalledWith('measure_app_folder', {
			id: 'editor',
			expectedIdentity,
		})
	})

	it('carries the displayed identity into launch, elevated checks and close requests', async () => {
		;(globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ =
			{}
		const { tauriAppsClient } =
			await import('../../../../src/entities/app/api/appsClient')
		const expectedIdentity = '12345678|volume:12345678:editor'
		await tauriAppsClient.launchApp({
			id: 'editor',
			requestId: 7,
			expectedIdentity,
		})
		expect(invokeMock).toHaveBeenLastCalledWith('launch_app', {
			id: 'editor',
			requestId: 7,
			expectedIdentity,
		})
		await tauriAppsClient.launchAppElevated?.({
			id: 'editor',
			requestId: 7,
			expectedIdentity,
		})
		expect(invokeMock).toHaveBeenLastCalledWith('launch_app_elevated', {
			id: 'editor',
			requestId: 7,
			expectedIdentity,
		})
		await tauriAppsClient.canLaunchElevated?.({
			id: 'editor',
			volumeId: '12345678',
			preferenceIdentity: 'volume:12345678:editor',
		})
		expect(invokeMock).toHaveBeenLastCalledWith('can_launch_elevated', {
			id: 'editor',
			expectedIdentity,
		})
		await tauriAppsClient.closeApps(['editor'], false, {
			editor: expectedIdentity,
		})
		expect(invokeMock).toHaveBeenLastCalledWith('close_apps', {
			ids: ['editor'],
			allowForce: false,
			expectedIdentities: { editor: expectedIdentity },
		})
		await tauriAppsClient.closeApps(
			['editor'],
			false,
			{ editor: expectedIdentity },
			{ launched: '|test' },
		)
		expect(invokeMock).toHaveBeenLastCalledWith('close_apps', {
			ids: ['editor'],
			allowForce: false,
			expectedIdentities: { editor: expectedIdentity },
			protectedLaunches: { launched: '|test' },
		})
	})

	it('sends force authorization only as an explicit boolean alongside catalog ids', async () => {
		;(globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ =
			{}
		const { tauriAppsClient } =
			await import('../../../../src/entities/app/api/appsClient')
		await tauriAppsClient.closeApps(['editor'])
		expect(invokeMock).toHaveBeenLastCalledWith('close_apps', {
			ids: ['editor'],
			allowForce: false,
		})
		await tauriAppsClient.closeApps(['editor'], true)
		expect(invokeMock).toHaveBeenLastCalledWith('close_apps', {
			ids: ['editor'],
			allowForce: true,
		})
	})
	it('requests an elevated launch by catalog id only', async () => {
		;(globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ =
			{}
		const { tauriAppsClient } =
			await import('../../../../src/entities/app/api/appsClient')
		await tauriAppsClient.launchAppElevated?.({
			id: 'editor',
			requestId: 7,
		})
		expect(invokeMock).toHaveBeenLastCalledWith('launch_app_elevated', {
			id: 'editor',
			requestId: 7,
		})
	})
	beforeEach(() => {
		vi.resetModules()
		invokeMock.mockReset()
		listenMock.mockReset()
		delete (globalThis as { __TAURI_INTERNALS__?: unknown })
			.__TAURI_INTERNALS__
	})

	it('does not call Tauri IPC when opened in a regular browser', async () => {
		const { tauriAppsClient } =
			await import('../../../../src/entities/app/api/appsClient')

		await expect(tauriAppsClient.getApps()).resolves.toEqual({
			apps: [],
			hasCache: false,
		})
		await expect(
			tauriAppsClient.onCatalogDelta?.(() => undefined),
		).resolves.toEqual(expect.any(Function))
		await expect(
			tauriAppsClient.getAppDetails('app-id'),
		).rejects.toMatchObject({
			code: 'DESKTOP_RUNTIME_UNAVAILABLE',
		})
		await expect(
			tauriAppsClient.openAppFolder('app-id'),
		).rejects.toMatchObject({
			code: 'DESKTOP_RUNTIME_UNAVAILABLE',
		})
		// A browser preview used to answer every scan with an empty result, which the store
		// announced as "Application list refreshed" over an empty catalog.
		for (const scan of [
			() => tauriAppsClient.refreshApps(),
			() => tauriAppsClient.forceFullScan?.(),
			() => tauriAppsClient.resetCatalogCache?.(),
		])
			await expect(scan()).rejects.toMatchObject({
				code: 'DESKTOP_RUNTIME_UNAVAILABLE',
			})
		const { tauriSystemClient } =
			await import('../../../../src/entities/system/api/systemClient')
		await expect(tauriSystemClient.getSettings()).rejects.toMatchObject({
			code: 'DESKTOP_RUNTIME_UNAVAILABLE',
		})

		expect(invokeMock).not.toHaveBeenCalled()
		expect(listenMock).not.toHaveBeenCalled()
	})

	it('preserves structured backend error codes and hides unknown transport details', async () => {
		const { toAppClientError } =
			await import('../../../../src/shared/api/tauri/errors')
		expect(
			toAppClientError({
				code: 'LAUNCH_UNAVAILABLE',
				message: 'This application is not available for launch.',
			}),
		).toMatchObject({
			code: 'LAUNCH_UNAVAILABLE',
			message: 'This application is not available for launch.',
		})
		expect(
			toAppClientError(new Error('C:\\Users\\Example\\private-detail')),
		).toMatchObject({
			code: 'INTERNAL',
			message: 'The operation could not be completed. Try again.',
		})
	})

	// The error-code set is a cross-language contract, and it used to be pinned against a copy of
	// itself: the backend half below was a hand-maintained literal, so a code added in Rust and
	// never mirrored here left both lists agreeing with each other and disagreeing with the
	// application. `EXPORT_DIAGNOSTICS_FAILED` and `SAVE_WINDOW_SETTINGS_FAILED` sat in exactly
	// that state. The list now comes from the recorded contract, which is serialized from
	// `AppError` itself, so Rust is the only source of truth.
	it('mirrors the backend AppError code contract exactly', async () => {
		const { APP_ERROR_CODES } =
			await import('../../../../src/shared/api/tauri/errors')
		const frontendOnly = ['DESKTOP_RUNTIME_UNAVAILABLE', 'INTERNAL']

		expect(Object.keys(APP_ERROR_CODES).sort()).toEqual(
			[...recorded.errorCodes, ...frontendOnly].sort(),
		)
	})
})
