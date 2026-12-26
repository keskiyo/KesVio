import { act, render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import {
	pickTrayFavorites,
	useTrayFavorites,
} from '../../../src/app/model/useTrayFavorites'
import type { AppInfo } from '../../../src/entities/app'

vi.mock('sonner', () => ({
	toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

function app(id: string, name = id): AppInfo {
	return {
		id,
		name,
		path: `C:\\${id}.exe`,
		iconBase64: null,
		category: 'utilities',
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
	}
}

function client() {
	let launch: ((id: string, expectedIdentity: string) => void) | undefined
	let show: (() => void) | undefined
	const stops = { launch: vi.fn(), show: vi.fn() }
	return {
		stops,
		launchFromTray: (id: string, expectedIdentity: string) =>
			launch?.(id, expectedIdentity),
		showFromTray: () => show?.(),
		setTrayFavorites: vi.fn().mockResolvedValue(undefined),
		onTrayLaunchApp: vi.fn(
			async (handler: (id: string, expectedIdentity: string) => void) => {
				launch = handler
				return stops.launch
			},
		),
		onTrayShowFavorites: vi.fn(async (handler: () => void) => {
			show = handler
			return stops.show
		}),
	}
}

function Harness(props: Parameters<typeof useTrayFavorites>[0]) {
	useTrayFavorites(props)
	return null
}

describe('pickTrayFavorites', () => {
	it('keeps the favorites order, drops ids that left the catalog and caps at five', () => {
		const apps = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => app(id))

		const picked = pickTrayFavorites(apps, [
			'g',
			'missing',
			'a',
			'b',
			'c',
			'd',
			'e',
		])

		expect(picked.entries.map(entry => entry.id)).toEqual([
			'g',
			'a',
			'b',
			'c',
			'd',
		])
		expect(picked.more).toBe(true)
		expect(pickTrayFavorites(apps, ['a']).more).toBe(false)
		expect(pickTrayFavorites(apps, ['missing']).entries).toEqual([])
	})
	it('excludes offline, missing, auxiliary, and installer records from the tray list', () => {
		const catalog: AppInfo[] = [
			{
				...app('offline'),
				targetAvailability: 'target.unverifiable.unmounted_volume',
			},
			{ ...app('missing'), targetAvailability: 'target.missing' },
			{ ...app('aux'), visibilityClass: 'auxiliary' },
			{ ...app('installer'), artifactKind: 'installer' },
			app('valid'),
		]
		expect(
			pickTrayFavorites(
				catalog,
				catalog.map(item => item.id),
			),
		).toEqual({
			entries: [
				{ id: 'valid', label: 'valid', expectedIdentity: '|valid' },
			],
			more: false,
		})
	})
})

describe('useTrayFavorites', () => {
	it.each([
		{ targetAvailability: 'target.unverifiable.unmounted_volume' },
		{ targetAvailability: 'target.missing' },
		{ artifactKind: 'installer' as const },
		{ artifactKind: 'documentation' as const },
		{ visibilityClass: 'auxiliary' as const },
	])(
		'does not launch a previously eligible row after it becomes ineligible: %j',
		async patch => {
			const systemClient = client()
			const onLaunch = vi.fn().mockResolvedValue(undefined)
			const base = {
				systemClient,
				onLaunch,
				selectView: vi.fn(),
				favoriteAppIds: ['a'],
			}
			const first = app('a')
			const { rerender } = render(<Harness {...base} apps={[first]} />)
			await waitFor(() =>
				expect(systemClient.onTrayLaunchApp).toHaveBeenCalledOnce(),
			)
			rerender(<Harness {...base} apps={[{ ...first, ...patch }]} />)
			act(() => systemClient.launchFromTray('a', '|a'))
			expect(onLaunch).not.toHaveBeenCalled()
		},
	)
	it('coalesces A → B → A and retries the newest favorites after a failed send', async () => {
		const systemClient = client()
		let complete!: () => void
		systemClient.setTrayFavorites
			.mockReturnValueOnce(
				new Promise<void>(resolve => {
					complete = resolve
				}),
			)
			.mockRejectedValueOnce(new Error('menu unavailable'))
			.mockResolvedValue(undefined)
		const apps = [app('a'), app('b')]
		const base = {
			systemClient,
			apps,
			onLaunch: vi.fn().mockResolvedValue(undefined),
			selectView: vi.fn(),
		}
		const { rerender } = render(
			<Harness {...base} favoriteAppIds={['a']} />,
		)
		rerender(<Harness {...base} favoriteAppIds={['b']} />)
		rerender(<Harness {...base} favoriteAppIds={['a']} />)
		expect(systemClient.setTrayFavorites).toHaveBeenCalledTimes(1)
		await act(async () => complete())
		expect(systemClient.setTrayFavorites).toHaveBeenCalledTimes(1)
		rerender(<Harness {...base} favoriteAppIds={['b']} />)
		await waitFor(() =>
			expect(systemClient.setTrayFavorites).toHaveBeenCalledTimes(3),
		)
		expect(systemClient.setTrayFavorites).toHaveBeenLastCalledWith(
			[{ id: 'b', label: 'b', expectedIdentity: '|b' }],
			false,
		)
	})

	it('pushes the favorites once and again only when they change', async () => {
		const systemClient = client()
		const apps = [app('a', 'Alpha'), app('b', 'Beta')]
		const { rerender } = render(
			<Harness
				systemClient={systemClient}
				apps={apps}
				favoriteAppIds={['a']}
				onLaunch={vi.fn().mockResolvedValue(undefined)}
				selectView={vi.fn()}
			/>,
		)
		await waitFor(() =>
			expect(systemClient.setTrayFavorites).toHaveBeenCalledWith(
				[{ id: 'a', label: 'Alpha', expectedIdentity: '|a' }],
				false,
			),
		)

		rerender(
			<Harness
				systemClient={systemClient}
				apps={apps}
				favoriteAppIds={['a']}
				onLaunch={vi.fn().mockResolvedValue(undefined)}
				selectView={vi.fn()}
			/>,
		)
		expect(systemClient.setTrayFavorites).toHaveBeenCalledTimes(1)

		rerender(
			<Harness
				systemClient={systemClient}
				apps={[app('a', 'Alpha renamed'), app('b', 'Beta')]}
				favoriteAppIds={['a', 'b']}
				onLaunch={vi.fn().mockResolvedValue(undefined)}
				selectView={vi.fn()}
			/>,
		)
		await waitFor(() =>
			expect(systemClient.setTrayFavorites).toHaveBeenLastCalledWith(
				[
					{ id: 'a', label: 'Alpha renamed', expectedIdentity: '|a' },
					{ id: 'b', label: 'Beta', expectedIdentity: '|b' },
				],
				false,
			),
		)
	})

	it('launches the catalog record for a tray click and refuses a stale id', async () => {
		const systemClient = client()
		const onLaunch = vi.fn().mockResolvedValue(undefined)
		const apps = [app('a', 'Alpha')]
		render(
			<Harness
				systemClient={systemClient}
				apps={apps}
				favoriteAppIds={['a']}
				onLaunch={onLaunch}
				selectView={vi.fn()}
			/>,
		)
		await waitFor(() =>
			expect(systemClient.onTrayLaunchApp).toHaveBeenCalledOnce(),
		)

		act(() => systemClient.launchFromTray('a', '|a'))
		expect(onLaunch).toHaveBeenCalledWith(apps[0])

		act(() => systemClient.launchFromTray('gone', '|gone'))
		expect(onLaunch).toHaveBeenCalledTimes(1)
		expect(toast.error).toHaveBeenCalledWith(
			'This app is no longer in the catalog',
		)
	})

	it('rejects a clicked menu row whose original target was replaced by a same-id volume', async () => {
		const systemClient = client()
		const onLaunch = vi.fn().mockResolvedValue(undefined)
		const first = {
			...app('a'),
			volumeId: '11111111',
			preferenceIdentity: 'editor-a',
		}
		const second = {
			...app('a'),
			volumeId: '22222222',
			preferenceIdentity: 'editor-b',
		}
		const base = {
			systemClient,
			onLaunch,
			selectView: vi.fn(),
			favoriteAppIds: ['a'],
		}
		const { rerender } = render(<Harness {...base} apps={[first]} />)
		await waitFor(() =>
			expect(systemClient.onTrayLaunchApp).toHaveBeenCalledOnce(),
		)
		rerender(<Harness {...base} apps={[second]} />)
		act(() => systemClient.launchFromTray('a', '11111111|editor-a'))
		expect(onLaunch).not.toHaveBeenCalled()
		await waitFor(() =>
			expect(systemClient.setTrayFavorites).toHaveBeenLastCalledWith(
				[
					{
						id: 'a',
						label: 'a',
						expectedIdentity: '22222222|editor-b',
					},
				],
				false,
			),
		)
		rerender(<Harness {...base} apps={[second]} favoriteAppIds={[]} />)
		act(() => systemClient.launchFromTray('a', '22222222|editor-b'))
		expect(onLaunch).toHaveBeenCalledWith(second)
	})

	it('opens the favorites view and tears both subscriptions down', async () => {
		const systemClient = client()
		const selectView = vi.fn()
		const { unmount } = render(
			<Harness
				systemClient={systemClient}
				apps={[app('a')]}
				favoriteAppIds={['a']}
				onLaunch={vi.fn().mockResolvedValue(undefined)}
				selectView={selectView}
			/>,
		)
		await waitFor(() =>
			expect(systemClient.onTrayShowFavorites).toHaveBeenCalledOnce(),
		)

		act(() => systemClient.showFromTray())
		expect(selectView).toHaveBeenCalledWith('favorites')

		unmount()
		expect(systemClient.stops.launch).toHaveBeenCalledOnce()
		expect(systemClient.stops.show).toHaveBeenCalledOnce()
		act(() => systemClient.showFromTray())
		expect(selectView).toHaveBeenCalledTimes(1)
	})
})
