import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../../src/app/App'
import { preloadSecondaryPages } from '../../../src/app/layout/lazyPages'
import { PREFERENCES_KEY } from '../../../src/app/store/preferences'
import { createAppStore } from '../../../src/app/store/appStore'
import type {
	AppInfo,
	AppsClient,
	CatalogDelta,
} from '../../../src/entities/app'
import { EMPTY_CRITERIA } from '../../../src/entities/app'
import type { SystemClient } from '../../../src/entities/system'
import { AppClientError } from '../../../src/shared/api/tauri/errors'

function app(
	value: Partial<AppInfo> &
		Pick<AppInfo, 'id' | 'name' | 'path' | 'category'>,
): AppInfo {
	return {
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		...value,
	}
}

const apps: AppInfo[] = [
	app({
		id: 'steam',
		name: 'Steam',
		path: 'C:\\Steam.exe',
		category: 'games',
	}),
	app({
		id: 'code',
		name: 'Visual Studio Code',
		path: 'C:\\Code.exe',
		category: 'development',
		publisher: 'Microsoft',
		description: 'Code editor',
		version: '1.99',
		canUninstall: true,
	}),
	app({
		id: 'chrome',
		name: 'Google Chrome',
		path: 'C:\\Chrome.exe',
		category: 'browsers',
	}),
]

function renderApp(
	overrides: Partial<AppsClient> = {},
	systemOverrides: Partial<SystemClient> = {},
) {
	const client: AppsClient = {
		getApps: vi.fn().mockResolvedValue({ apps, hasCache: true }),
		refreshApps: vi.fn().mockResolvedValue({ apps, generation: 1 }),
		cancelScan: vi.fn().mockResolvedValue(undefined),
		launchApp: vi.fn().mockResolvedValue(undefined),
		closeApps: vi.fn().mockResolvedValue({
			closed: 0,
			notRunning: 0,
			unavailable: 0,
			failed: 0,
		}),
		onScanProgress: vi.fn().mockResolvedValue(() => undefined),
		...overrides,
		getAppDetails:
			overrides.getAppDetails ??
			vi.fn().mockResolvedValue({
				fileSizeBytes: null,
				fileCreatedAt: null,
				fileModifiedAt: null,
				architecture: 'unknown',
				signature: 'unavailable',
				executableExists: null,
				installLocationExists: null,
			}),
		openAppFolder:
			overrides.openAppFolder ?? vi.fn().mockResolvedValue(undefined),
	}
	const systemClient: SystemClient = {
		getSettings: vi.fn().mockResolvedValue({
			version: '0.1.0',
			shortcut: { available: true, label: 'Win+Shift+Q', error: null },
			scanSettings: {
				autoScanFixedDrives: true,
				includedPaths: [],
				excludedPaths: [],
			},
			fixedDrives: ['C:\\'],
			hideToTrayOnClose: true,
			startupEntry: 'disabled',
		}),
		setScanSettings: vi.fn().mockImplementation(async settings => settings),
		setCloseBehavior: vi.fn().mockImplementation(async value => value),
		setGlobalShortcut:
			systemOverrides.setGlobalShortcut ??
			vi.fn().mockResolvedValue({
				available: true,
				label: 'Win+Shift+Q',
				error: null,
			}),
		setStartupEnabled: vi.fn().mockResolvedValue('disabled'),
		savePreferencesBackup: vi.fn().mockResolvedValue(true),
		exportDiagnosticsLog: vi.fn().mockResolvedValue(true),
		previewDiagnosticsLog: vi
			.fn()
			.mockResolvedValue('<diagnostics redacted="true" />'),
		pickFolder: vi.fn().mockResolvedValue(null),
		openTelegram: vi.fn().mockResolvedValue(undefined),
		openGithub: vi.fn().mockResolvedValue(undefined),
		openAppsSettings: vi.fn().mockResolvedValue(undefined),
		...systemOverrides,
	}
	const store = createAppStore(client, localStorage)
	render(
		<App store={store} systemClient={systemClient} appsClient={client} />,
	)
	return { client, store, systemClient }
}

function setDesktopNavigation(matches: boolean) {
	Object.defineProperty(window, 'matchMedia', {
		configurable: true,
		value: vi.fn(() => ({
			matches,
			media: '(min-width: 1024px)',
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		})),
	})
}

describe('App', () => {
	it('removes hidden favorites from the native tray and refuses a stale click', async () => {
		let click: ((id: string, expectedIdentity: string) => void) | undefined
		const setTrayFavorites = vi.fn().mockResolvedValue(undefined)
		const { client, store } = renderApp(
			{},
			{
				setTrayFavorites,
				onTrayLaunchApp: async handler => {
					click = handler
					return () => undefined
				},
			},
		)
		await waitFor(() =>
			expect(store.getState().apps).toHaveLength(apps.length),
		)
		act(() => store.getState().toggleFavorite('code'))
		await waitFor(() =>
			expect(setTrayFavorites).toHaveBeenLastCalledWith(
				[
					{
						id: 'code',
						label: 'Visual Studio Code',
						expectedIdentity: '|code',
					},
				],
				false,
			),
		)
		act(() => store.getState().hideApp('code'))
		await waitFor(() =>
			expect(setTrayFavorites).toHaveBeenLastCalledWith([], false),
		)
		act(() => click?.('code', '|code'))
		expect(client.launchApp).not.toHaveBeenCalled()
		expect(store.getState().favoriteAppIds).toContain('code')
	})
	it('opens and focuses the exact empty scenario selected from More', async () => {
		const { client, store } = renderApp()
		await act(async () => {
			await preloadSecondaryPages()
			store.getState().createScenario('Other setup')
			store.getState().createScenario('Travel setup')
			store.getState().setActiveView('more')
		})
		const setup = await screen.findByRole('button', {
			name: 'Set up Travel setup',
		})
		expect(
			screen.getByText('Travel setup').closest('li'),
		).toHaveTextContent('No apps configured')
		await userEvent.click(setup)
		const scenario = await screen.findByRole('region', {
			name: 'Travel setup',
		})
		expect(scenario).toHaveFocus()
		expect(
			within(scenario).getByRole('button', {
				name: 'Add an app to the Launch list of Travel setup',
			}),
		).toBeEnabled()
		expect(store.getState().scenarios).toHaveLength(2)
		expect(client.launchApp).not.toHaveBeenCalled()
		expect(client.closeApps).not.toHaveBeenCalled()
		await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
		expect(
			await screen.findByRole('heading', { name: 'More' }),
		).toBeInTheDocument()
	})

	it('opens the creation form from the tray scenario launcher without creating a draft record', async () => {
		const { store } = renderApp(
			{},
			{
				onTrayView: vi.fn().mockResolvedValue(() => {}),
				takeTrayViewIntent: vi.fn().mockResolvedValueOnce('scenarios'),
			},
		)
		const launcher = await screen.findByRole('dialog', {
			name: 'All scenarios',
		})
		await userEvent.click(
			within(launcher).getByRole('button', { name: 'New scenario' }),
		)
		expect(
			screen.queryByRole('dialog', { name: 'All scenarios' }),
		).toBeNull()
		const name = await screen.findByRole('textbox', {
			name: 'New scenario name',
		})
		expect(name).toHaveFocus()
		expect(store.getState().scenarios).toHaveLength(0)
		await userEvent.type(name, 'Work{Enter}')
		expect(store.getState().scenarios[0]?.name).toBe('Work')
	})

	afterEach(() => vi.useRealTimers())

	beforeEach(() => {
		setDesktopNavigation(false)
		localStorage.clear()
		document.body.style.overflow = ''
		Object.defineProperty(window, 'scrollTo', {
			configurable: true,
			value: vi.fn(),
		})
		Object.defineProperty(Element.prototype, 'scrollTo', {
			configurable: true,
			value: vi.fn(),
		})
		Object.defineProperty(Element.prototype, 'scrollIntoView', {
			configurable: true,
			value: vi.fn(),
		})
		vi.stubGlobal(
			'requestAnimationFrame',
			(callback: FrameRequestCallback) => {
				callback(0)
				return 1
			},
		)
	})

	it('renders the stored catalog density on the shell', async () => {
		localStorage.setItem(
			PREFERENCES_KEY,
			JSON.stringify({ version: 18, catalogDensity: 'dense' }),
		)
		renderApp()
		await screen.findByText('Steam')

		expect(document.querySelector('.app-shell')).toHaveAttribute(
			'data-density',
			'dense',
		)
	})

	it('falls back to the compact density with nothing stored', async () => {
		renderApp()
		await screen.findByText('Steam')

		expect(document.querySelector('.app-shell')).toHaveAttribute(
			'data-density',
			'compact',
		)
	})

	it('keeps a stored comfortable density instead of the compact default', async () => {
		localStorage.setItem(
			PREFERENCES_KEY,
			JSON.stringify({ version: 18, catalogDensity: 'comfortable' }),
		)
		renderApp()
		await screen.findByText('Steam')

		expect(document.querySelector('.app-shell')).toHaveAttribute(
			'data-density',
			'comfortable',
		)
	})

	it('offers the first filter even when search is empty and keeps the entry point stable', async () => {
		renderApp()
		await screen.findByText('Steam')
		const button = () => screen.queryByRole('button', { name: 'Filters' })
		const input = screen.getByPlaceholderText('Search apps…')
		const trigger = button()
		expect(trigger).toBeVisible()
		await userEvent.type(input, ' ')
		expect(button()).toBe(trigger)
		await userEvent.type(input, 'steam')
		await userEvent.click(button()!)
		expect(screen.getByRole('button', { name: 'New filter' })).toBeVisible()
		await userEvent.keyboard('{Escape}')
		await userEvent.clear(input)
		expect(button()).toBe(trigger)
	})

	it('keeps the picker and returns focus to the persistent trigger after deleting the last preset', async () => {
		const { store } = renderApp()
		await screen.findByText('Steam')
		act(() => {
			store.getState().createSavedFilter('Work', EMPTY_CRITERIA)
		})
		await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
		await userEvent.click(
			screen.getByRole('button', { name: 'Delete Work filter' }),
		)
		await userEvent.click(
			within(screen.getByRole('alertdialog')).getByRole('button', {
				name: 'Delete filter',
			}),
		)
		const picker = screen.getByRole('dialog', { name: 'Filters' })
		expect(
			within(picker).getByRole('button', { name: 'New filter' }),
		).toBeVisible()
		await userEvent.keyboard('{Escape}')
		expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
	})

	it('uses permanent navigation at 1024px and hides the burger', async () => {
		setDesktopNavigation(true)
		renderApp()
		await screen.findByText('Steam')
		expect(
			screen.getByRole('navigation', { name: 'App navigation' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Open navigation' }),
		).not.toBeInTheDocument()
		const settings = screen.getByRole('button', { name: 'Settings' })
		expect(settings).toHaveTextContent('Settings')
	})

	it('opens All Apps and closes the filter picker when a saved filter is selected', async () => {
		const { store } = renderApp()
		await screen.findByText('Steam')
		let filterId = ''
		act(() => {
			const result = store
				.getState()
				.createSavedFilter('Work', EMPTY_CRITERIA)
			if (!result.ok) throw new Error(result.error)
			filterId = result.id
			store.getState().selectSavedFilter(null)
			store.getState().setActiveView('favorites')
		})
		expect(store.getState().activeView).toBe('favorites')

		await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
		const picker = screen.getByRole('dialog', { name: 'Filters' })
		await userEvent.click(
			within(picker).getByRole('button', { name: 'Work' }),
		)

		await waitFor(() => {
			expect(store.getState().activeView).toBe('all')
			expect(store.getState().activeSavedFilterId).toBe(filterId)
		})
		expect(
			screen.queryByRole('dialog', { name: 'Filters' }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('heading', { name: 'Favorites' }),
		).not.toBeInTheDocument()
		expect(screen.getByText('Steam')).toBeVisible()
	})

	it('hydrates recently added icons when More is the first opened view', async () => {
		const hydrateVisibleIcons = vi.fn().mockResolvedValue(undefined)
		let publishPatches!: Parameters<
			NonNullable<AppsClient['onCatalogPatches']>
		>[0]
		const { store } = renderApp({
			hydrateVisibleIcons,
			onCatalogPatches: async handler => {
				publishPatches = handler
				return () => undefined
			},
		})
		act(() => store.getState().setActiveView('more'))
		const heading = await screen.findByRole('heading', {
			name: 'Recently added',
		})
		const section = heading.closest('section')!
		const row = within(section)
			.getByText('Visual Studio Code')
			.closest('li')!
		expect(row.querySelector('img')).toBeNull()
		await waitFor(() =>
			expect(hydrateVisibleIcons.mock.calls.flat(2)).toContain('code'),
		)
		const icon = 'data:image/png;base64,aWNvbg=='
		act(() =>
			publishPatches([
				{
					id: 'code',
					generation: store.getState().catalogGeneration,
					iconBase64: icon,
				},
			]),
		)
		expect(row.querySelector('img')).toHaveAttribute('src', icon)
	})

	it('does not rehydrate the whole catalog on a recovery timer', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true })
		const hydrateVisibleIcons = vi.fn().mockResolvedValue(undefined)
		renderApp({ hydrateVisibleIcons })
		await screen.findByText('Steam')
		await waitFor(() => expect(hydrateVisibleIcons).toHaveBeenCalledOnce())
		hydrateVisibleIcons.mockClear()

		await act(async () => {
			vi.advanceTimersByTime(3 * 60 * 60 * 1000)
			await Promise.resolve()
		})

		expect(hydrateVisibleIcons).not.toHaveBeenCalled()
	})

	it('rehydrates visible cards after a new catalog generation', async () => {
		const hydrateVisibleIcons = vi.fn().mockResolvedValue(undefined)
		renderApp({ hydrateVisibleIcons })
		await screen.findByText('Steam')
		await waitFor(() => expect(hydrateVisibleIcons).toHaveBeenCalledOnce())
		hydrateVisibleIcons.mockClear()

		await userEvent.click(
			screen.getByRole('button', { name: 'Scan for apps' }),
		)

		await waitFor(() => expect(hydrateVisibleIcons).toHaveBeenCalledOnce())
	})

	// A registry id is `registry:<publisher>|<name>|<path>`. The ids travelled to the hydration
	// request joined and split on '|', so every registry-source record was asked for as three
	// fragments the backend did not know, and those cards never received an icon.
	it('asks for a registry id with pipes as one id', async () => {
		const hydrateVisibleIcons = vi.fn().mockResolvedValue(undefined)
		const registryId = 'registry:oven|bun|c:\\users\\example\\.bun'
		renderApp({
			hydrateVisibleIcons,
			getApps: vi.fn().mockResolvedValue({
				apps: [
					...apps,
					app({
						id: registryId,
						name: 'Bun',
						path: 'C:\\Users\\example\\.bun\\bun.exe',
						category: 'development',
						sourceKind: 'registry',
					}),
				],
				hasCache: true,
			}),
		})
		await screen.findByText('Bun')

		await waitFor(() => expect(hydrateVisibleIcons).toHaveBeenCalledOnce())
		const requested = hydrateVisibleIcons.mock.calls[0]?.[0] as string[]
		expect(requested).toContain(registryId)
		expect(requested).not.toContain('bun')
		expect(requested).not.toContain('registry:oven')
	})

	it('hydrates the auxiliary tools when that view opens', async () => {
		const hydrateVisibleIcons = vi.fn().mockResolvedValue(undefined)
		const tool = app({
			id: 'bun',
			name: 'Bun',
			path: 'C:\\Users\\Example\\.bun\\bin\\bun.exe',
			category: 'development',
			visibilityClass: 'auxiliary',
		})
		renderApp({
			hydrateVisibleIcons,
			getApps: vi
				.fn()
				.mockResolvedValue({ apps: [...apps, tool], hasCache: true }),
		})
		await screen.findByText('Steam')
		await waitFor(() => expect(hydrateVisibleIcons).toHaveBeenCalled())
		expect(hydrateVisibleIcons.mock.calls.flat(2)).not.toContain('bun')
		hydrateVisibleIcons.mockClear()

		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(
			within(
				screen.getByRole('dialog', { name: 'App navigation' }),
			).getByRole('button', { name: 'More' }),
		)
		await userEvent.click(
			await screen.findByRole('button', { name: /^Auxiliary tools/ }),
		)

		await screen.findByText('Bun')
		await waitFor(() =>
			expect(hydrateVisibleIcons.mock.calls.flat(2)).toContain('bun'),
		)
	})

	it('uses the dark Graphite Surface theme and Neon Glass app cards', async () => {
		renderApp()
		const launch = await screen.findByRole('button', {
			name: 'Launch Steam',
		})
		const card = launch.closest('article')

		expect(document.querySelector('.app-shell')).toHaveClass(
			'theme-graphite-surface',
		)
		expect(card).toHaveClass('app-card-glass')
		expect(document.getElementById('catalog-scroll')).toHaveClass(
			'overflow-x-hidden',
		)
	})

	it('lets the narrow catalog reach the window edges', async () => {
		setDesktopNavigation(false)
		renderApp()
		await screen.findByRole('button', { name: 'Launch Steam' })
		const frame = document.querySelector('.catalog-canvas')?.parentElement

		expect(frame).not.toHaveClass('gap-2', 'px-2', 'pb-2')
	})

	// The desktop sidebar used to float as a rounded island inside an inset frame while the
	// catalog beside it had already become one flush canvas.
	it('puts desktop navigation flush against the catalog', async () => {
		setDesktopNavigation(true)
		renderApp()
		await screen.findByRole('button', { name: 'Launch Steam' })
		const frame = document.querySelector('.catalog-canvas')?.parentElement

		expect(frame).not.toHaveClass('gap-2', 'px-2', 'pb-2')
		expect(screen.getByRole('complementary')).not.toHaveClass(
			'app-panel',
			'rounded-2xl',
		)
	})

	it('keeps the catalog header and scrolling content aligned beside the desktop rail', async () => {
		setDesktopNavigation(true)
		renderApp()
		await screen.findByRole('button', { name: 'Launch Steam' })
		const sidebar = screen.getByRole('complementary')
		const canvas = document.querySelector('.catalog-canvas')

		expect(sidebar).toHaveClass('row-span-2')
		expect(canvas).toHaveClass(
			'row-span-2',
			'grid-rows-subgrid',
			'grid-cols-[minmax(0,1fr)]',
		)
		expect(canvas?.firstElementChild).toBe(screen.getByRole('banner'))
		expect(document.querySelector('.app-titlebar')).toContainElement(
			screen.getByRole('button', { name: 'Go to All Apps' }),
		)
		const launch = within(sidebar).getByRole('button', {
			name: 'Quick launch',
		})
		await userEvent.click(launch)
		expect(
			await screen.findByRole('combobox', {
				name: 'Quick launch search',
			}),
		).toHaveFocus()
	})

	it('keeps the sticky catalog header flat', async () => {
		renderApp()
		await screen.findByRole('button', { name: 'Launch Steam' })

		expect(screen.getByRole('banner')).not.toHaveClass(
			'shadow-(--shadow-header)',
		)
	})

	it('starts catalog scrolling below the header', async () => {
		renderApp()
		const launch = await screen.findByRole('button', {
			name: 'Launch Steam',
		})
		const catalogScroll = document.getElementById('catalog-scroll')
		const catalogMain = launch.closest('main')

		expect(catalogScroll).not.toContainElement(screen.getByRole('banner'))
		expect(catalogScroll).toContainElement(catalogMain)
	})

	it('keeps catalog margins and reduces the top gap in More', async () => {
		setDesktopNavigation(true)
		renderApp()
		const launch = await screen.findByRole('button', {
			name: 'Launch Steam',
		})
		const catalog = launch.closest('main')

		expect(catalog).toHaveClass('px-5', 'pt-7', 'pb-12', 'sm:px-8')
		expect(catalog).not.toHaveClass('px-2')

		await userEvent.click(screen.getByRole('button', { name: /^More/ }))

		expect(
			(await screen.findByRole('heading', { name: 'More' })).closest(
				'main',
			),
		).toHaveClass('px-5', 'pt-4', 'pb-12', 'sm:px-8')
	})

	// A merged record keeps its canonical identity but can lose its preference identity, and the
	// first-seen map is keyed by the whole fallback chain rather than by the raw catalog id.
	it('shows a record identified only by its canonical identity among the recently added', async () => {
		setDesktopNavigation(true)
		const merged = app({
			id: 'merged-tool',
			name: 'Merged Tool',
			path: 'C:\\Merged.exe',
			category: 'utilities',
			canonicalIdentity: 'identity:merged-tool',
		})
		renderApp({
			getApps: vi
				.fn()
				.mockResolvedValue({ apps: [...apps, merged], hasCache: true }),
		})
		await screen.findByRole('button', { name: 'Launch Steam' })

		await userEvent.click(screen.getByRole('button', { name: /^More/ }))

		const recentlyAdded = screen
			.getByRole('heading', { name: 'Recently added' })
			.closest('section')
		expect(
			within(recentlyAdded as HTMLElement).getByText('Merged Tool'),
		).toBeInTheDocument()
	})

	it('renders the English catalog and category counts', async () => {
		renderApp()
		expect(
			screen.getByLabelText('Loading applications'),
		).toBeInTheDocument()
		expect(
			await screen.findByRole('heading', { name: 'Games' }),
		).toBeInTheDocument()
		expect(
			screen.getByRole('heading', { name: 'Development' }),
		).toBeInTheDocument()
		expect(screen.getAllByText('1 app')).toHaveLength(3)
	})

	// A rejected event registration used to leave the skeleton grid on screen with no way back.
	it('offers a retry instead of an endless skeleton when the event bridge fails', async () => {
		const errors = vi.spyOn(toast, 'error').mockClear()
		const onScanProgress = vi
			.fn()
			.mockRejectedValueOnce(new Error('bridge unavailable'))
			.mockResolvedValue(() => undefined)
		const { client } = renderApp({ onScanProgress })

		await waitFor(() => expect(errors).toHaveBeenCalled())
		expect(screen.queryByLabelText('Loading applications')).toBeNull()
		expect(client.getApps).not.toHaveBeenCalled()

		const calls = errors.mock.calls
		const retry = calls[calls.length - 1]?.[1]?.action
		expect(retry).toMatchObject({ label: 'Retry' })
		await act(async () => {
			;(retry as { onClick(event: unknown): void }).onClick(
				new MouseEvent('click'),
			)
		})

		expect(
			await screen.findByRole('heading', { name: 'Games' }),
		).toBeInTheDocument()
	})

	// Progress, the refresh outcome and the catalog-change summary are three separate channels;
	// a manual refresh must still leave exactly one success notice behind.
	it('reports a manual refresh once', async () => {
		const success = vi.spyOn(toast, 'success').mockClear()
		const { client } = renderApp()
		await screen.findByRole('heading', { name: 'Games' })

		await userEvent.click(
			screen.getByRole('button', { name: 'Scan for apps' }),
		)

		await waitFor(() => expect(client.refreshApps).toHaveBeenCalled())
		await waitFor(() => expect(success).toHaveBeenCalledTimes(1))
	})

	it('applies a background catalog delta silently', async () => {
		const success = vi.spyOn(toast, 'success').mockClear()
		const info = vi.spyOn(toast, 'info').mockClear()
		let deliver: ((delta: CatalogDelta) => void) | undefined
		renderApp({
			onCatalogDelta: vi.fn(async handler => {
				deliver = handler
				return () => undefined
			}),
		})
		await screen.findByRole('heading', { name: 'Games' })
		expect(deliver).toBeDefined()

		act(() =>
			deliver?.({
				generation: 1,
				upserted: [
					app({
						id: 'background',
						name: 'Background Tool',
						path: 'C:\\Background.exe',
						category: 'development',
					}),
				],
				removedIds: [],
				summary: { added: 1, removed: 0, updated: 0 },
			}),
		)

		expect(await screen.findByText('Background Tool')).toBeInTheDocument()
		expect(success).not.toHaveBeenCalled()
		expect(info).not.toHaveBeenCalled()
	})

	it('repairs a skipped catalog generation before displaying background results', async () => {
		const success = vi.spyOn(toast, 'success').mockClear()
		const info = vi.spyOn(toast, 'info').mockClear()
		const missing = app({
			id: 'missing-generation',
			name: 'Earlier Tool',
			path: 'C:\\Earlier.exe',
			category: 'development',
		})
		const background = app({
			id: 'background',
			name: 'Background Tool',
			path: 'C:\\Background.exe',
			category: 'development',
		})
		const getApps = vi
			.fn()
			.mockResolvedValueOnce({ apps, hasCache: true, generation: 7 })
			.mockResolvedValueOnce({
				apps: [...apps, missing, background],
				hasCache: true,
				generation: 9,
			})
		let deliver: ((delta: CatalogDelta) => void) | undefined
		renderApp({
			getApps,
			onCatalogDelta: vi.fn(async handler => {
				deliver = handler
				return () => undefined
			}),
		})
		await screen.findByRole('heading', { name: 'Games' })
		act(() =>
			deliver?.({
				generation: 9,
				upserted: [background],
				removedIds: [],
				summary: { added: 1, removed: 0, updated: 0 },
			}),
		)
		expect(await screen.findByText('Background Tool')).toBeInTheDocument()
		expect(screen.getByText('Earlier Tool')).toBeInTheDocument()
		expect(getApps).toHaveBeenCalledTimes(2)
		expect(success).not.toHaveBeenCalled()
		expect(info).not.toHaveBeenCalled()
	})

	it('opens and focuses catalog search from the compact More toolbar', async () => {
		setDesktopNavigation(false)
		renderApp()
		await screen.findByRole('heading', { name: 'Games' })
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(screen.getByRole('button', { name: /^More/ }))
		expect(
			await screen.findByRole('heading', { name: 'More' }),
		).toBeInTheDocument()

		expect(
			screen.queryByRole('textbox', { name: 'Search applications' }),
		).not.toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Search catalog' }),
		)
		expect(
			screen.getByRole('textbox', { name: 'Search applications' }),
		).toHaveFocus()
		await userEvent.type(
			screen.getByRole('textbox', { name: 'Search applications' }),
			'steam',
		)

		expect(
			await screen.findByRole('button', { name: 'Launch Steam' }),
		).toBeInTheDocument()
	})

	it('uses the same search field on desktop utility pages and returns to the previous page', async () => {
		setDesktopNavigation(true)
		const { store } = renderApp()
		await screen.findByRole('heading', { name: 'Games' })
		const search = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
		expect(
			screen.getByRole('textbox', { name: 'Search applications' }),
		).toBe(search)
		expect(
			screen.queryByRole('button', { name: 'Search catalog' }),
		).not.toBeInTheDocument()
		await userEvent.type(search, 'steam')
		expect(
			await screen.findByRole('button', { name: 'Launch Steam' }),
		).toBeVisible()
		await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
		expect(store.getState().activeView).toBe('settings')
	})

	it.each([false, true])(
		'returns to the top and restores search focus from More (desktop: %s)',
		async desktop => {
			setDesktopNavigation(desktop)
			const { store } = renderApp()
			await act(async () => {
				await preloadSecondaryPages()
				store.getState().setActiveView('more')
			})
			const scroller = document.getElementById('catalog-scroll')!
			act(() => {
				scroller.scrollTop = 320
				scroller.dispatchEvent(new Event('scroll'))
			})
			screen.getByRole('button', { name: 'Back to top' }).focus()
			await userEvent.keyboard('{Enter}')
			expect(Element.prototype.scrollTo).toHaveBeenLastCalledWith({
				top: 0,
				behavior: expect.stringMatching(/^(instant|smooth)$/),
			})
			const focusTarget = desktop
				? screen.getByRole('textbox', { name: 'Search applications' })
				: screen.getByRole('button', { name: 'Search catalog' })
			expect(focusTarget).toHaveFocus()
		},
	)

	// The two tool pages under More hold no application list, so they must replace the catalog
	// entirely and take the reader back to More, not to the last catalog view.
	it('opens Catalog Health and Backup & Restore from More and returns to More', async () => {
		setDesktopNavigation(true)
		const { store, systemClient } = renderApp()
		await screen.findByRole('button', { name: 'Launch Steam' })
		await userEvent.click(screen.getByRole('button', { name: /^More/ }))

		await userEvent.click(
			screen.getByRole('button', { name: 'Catalog Health' }),
		)
		expect(store.getState().activeView).toBe('catalog_health')
		expect(
			await screen.findByRole('heading', { name: 'Catalog Health' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Launch Steam' }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('heading', { name: 'Games' }),
		).not.toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Preview redacted log' }),
		)
		expect(systemClient.previewDiagnosticsLog).toHaveBeenCalledOnce()
		await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
		expect(store.getState().activeView).toBe('more')

		await userEvent.click(
			screen.getByRole('button', { name: 'Backup & Restore' }),
		)
		expect(store.getState().activeView).toBe('backup_restore')
		expect(
			await screen.findByRole('heading', { name: 'Backup & Restore' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Launch Steam' }),
		).not.toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
		expect(store.getState().activeView).toBe('more')
	})

	it('checks configured sources and searches the new catalog with the original query', async () => {
		const target = app({
			id: 'recovered',
			name: 'Rare Recovered App',
			path: 'C:\\Recovered.exe',
			category: 'utilities',
		})
		let resolveScan: (result: {
			apps: AppInfo[]
			generation: number
		}) => void = () => {}
		const refreshApps = vi.fn(
			() =>
				new Promise<{ apps: AppInfo[]; generation: number }>(
					resolve => {
						resolveScan = resolve
					},
				),
		)
		const { store } = renderApp({ refreshApps })
		await screen.findByRole('button', { name: 'Launch Steam' })
		const query = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.type(query, 'Rare Recovered App')
		await userEvent.click(screen.getByText('Find missing app'))
		await userEvent.click(screen.getByRole('button', { name: 'Check now' }))
		expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
		expect(refreshApps).toHaveBeenCalledOnce()

		await act(async () =>
			resolveScan({ apps: [...apps, target], generation: 1 }),
		)

		expect(
			await screen.findByRole('button', {
				name: 'Launch Rare Recovered App',
			}),
		).toBeVisible()
		expect(query).toHaveValue('Rare Recovered App')
		expect(store.getState().query).toBe('Rare Recovered App')
	})

	it('does not present a cancelled check as the outcome of a changed query', async () => {
		let rejectScan: (error: Error) => void = () => {}
		const refreshApps = vi.fn(
			() =>
				new Promise<never>((_, reject) => {
					rejectScan = reject
				}),
		)
		renderApp({ refreshApps })
		await screen.findByRole('button', { name: 'Launch Steam' })
		const query = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.type(query, 'rarequest')
		await userEvent.click(screen.getByText('Find missing app'))
		await userEvent.click(screen.getByRole('button', { name: 'Check now' }))
		await userEvent.type(query, 'new')
		await userEvent.click(screen.getByText('Find missing app'))
		expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled()

		await act(async () =>
			rejectScan(new AppClientError('SCAN_CANCELLED', 'Cancelled')),
		)

		expect(screen.getByRole('button', { name: 'Check now' })).toBeEnabled()
		const recovery = screen.getByRole('region', { name: 'No apps found' })
		expect(within(recovery).getByRole('status')).toBeEmptyDOMElement()
		expect(query).toHaveValue('rarequestnew')
	})

	it('opens View all through history and searches apps outside the category preview', async () => {
		const games = Array.from({ length: 10 }, (_, index) =>
			app({
				id: `game-${index}`,
				name: `Test Game ${index}`,
				path: `C:\\Game${index}.exe`,
				category: 'games',
			}),
		)
		const { store } = renderApp({
			getApps: vi.fn().mockResolvedValue({
				apps: [...apps, ...games],
				hasCache: true,
			}),
		})
		const target = 'Launch Test Game 9'
		await screen.findByRole('button', { name: 'Launch Steam' })
		expect(screen.queryByRole('button', { name: target })).toBeNull()
		screen.getByRole('button', { name: 'View all Games apps' }).focus()
		await userEvent.keyboard('{Enter}')
		expect(store.getState().activeView).toBe('category:games')
		expect(screen.getByRole('heading', { name: 'Games' })).toHaveFocus()
		expect(
			await screen.findByRole('button', { name: target }),
		).toBeInTheDocument()
		expect(screen.queryByRole('heading', { name: 'Browsers' })).toBeNull()

		await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
		expect(
			await screen.findByRole('heading', { name: 'Browsers' }),
		).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: target })).toBeNull()
		await userEvent.type(
			screen.getByRole('textbox', { name: 'Search applications' }),
			'Test Game',
		)
		expect(
			await screen.findByRole('button', { name: target }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'View all Games apps' }),
		).toBeNull()
	})

	it('opens the full category and focuses the exact same-named scan change in a hidden publisher group', async () => {
		const duplicate = app({
			id: 'firefox-installed',
			name: 'Firefox',
			path: 'C:\\Firefox.exe',
			category: 'browsers',
			publisher: 'Mozilla',
		})
		const target = app({
			...duplicate,
			id: 'firefox-portable',
			path: 'D:\\FirefoxPortable.exe',
			sourceKind: 'portable',
		})
		const fillers = Array.from({ length: 12 }, (_, index) =>
			app({
				id: `browser-${index}`,
				name: `Browser ${index}`,
				path: `C:\\Browser${index}.exe`,
				category: 'browsers',
			}),
		)
		const { store } = renderApp({
			getApps: vi.fn().mockResolvedValue({
				apps: [...fillers, ...apps, duplicate, target],
				hasCache: true,
			}),
		})
		await screen.findByRole('button', { name: 'Launch Browser 0' })
		expect(
			screen.queryByRole('button', { name: 'Mozilla, 2 apps' }),
		).toBeNull()
		act(() => {
			store.getState().toggleCategory('browsers')
			store.getState().createSavedFilter('Microsoft apps', {
				...EMPTY_CRITERIA,
				publishers: ['Microsoft'],
			})
			store.getState().setQuery('other match')
			store.getState().setActiveView('catalog_health')
			store.setState({
				lastScanChanges: {
					added: [],
					updated: ['Firefox'],
					updatedIds: [target.id],
					removed: [],
					truncated: false,
				},
			})
		})

		await userEvent.click(
			await screen.findByRole('button', {
				name: 'Show in catalog: Firefox',
			}),
		)
		const group = await screen.findByRole('dialog', { name: 'Mozilla' })
		expect(screen.queryByRole('heading', { name: 'Games' })).toBeNull()
		await waitFor(() => {
			expect(group).toContainElement(
				document.activeElement as HTMLElement,
			)
			expect(document.activeElement).toHaveAttribute(
				'data-app-id',
				target.id,
			)
		})
		expect(
			within(group).getAllByRole('button', { name: 'Launch Firefox' }),
		).toHaveLength(2)
		expect(store.getState().query).toBe('')
		expect(store.getState().activeSavedFilterId).toBeNull()
		expect(store.getState().savedFilters).toHaveLength(1)
		await userEvent.keyboard('{Escape}')
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Mozilla, 2 apps' }),
			).toHaveFocus(),
		)
	})

	it('exposes full app and category names when visible labels are truncated', async () => {
		renderApp()
		const steam = await screen.findByText('Steam')
		expect(steam).toHaveAttribute('title', 'Steam')
		expect(
			screen.getByRole('heading', { name: 'Development' }),
		).toHaveAttribute('title', 'Development')
	})

	it('shows the app version under the name and omits it when absent', async () => {
		renderApp()
		const version = await screen.findByText('v1.99')
		expect(version).toHaveAttribute('title', 'Version 1.99')
		const codeCard = screen
			.getByRole('button', { name: 'Launch Visual Studio Code' })
			.closest('article')
		expect(codeCard).toContainElement(version)
		// A version-less entry renders no version line: the launch button shows only the name.
		const steamButton = screen.getByRole('button', { name: 'Launch Steam' })
		expect(steamButton).toHaveTextContent(/^Steam$/)
	})

	it('keeps view switching in the navigation instead of repeating it above the grid', async () => {
		const { store } = renderApp()
		await screen.findByRole('button', { name: 'Launch Steam' })
		// The catalog screen is the grid alone; a second copy of the view filters used to sit
		// above it and duplicate both the sidebar and the header count.
		expect(
			screen.queryByRole('region', { name: 'Catalog filters' }),
		).not.toBeInTheDocument()

		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		const navigation = screen.getByRole('dialog', {
			name: 'App navigation',
		})
		expect(
			within(navigation).getByRole('button', { name: /^All Apps/ }),
		).toHaveAttribute('aria-current', 'page')
		await userEvent.click(
			within(navigation).getByRole('button', {
				name: 'Favorites 0 apps, 0 scenarios',
			}),
		)
		expect(store.getState().activeView).toBe('favorites')
	})

	it('updates the header count to show search matches', async () => {
		renderApp()
		await screen.findByText('Steam')
		const search = await screen.findByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.type(search, 'code')
		expect(screen.getByRole('status')).toHaveTextContent(
			'1 match · Enter opens Visual Studio Code',
		)
	})

	it('reveals the full ranked Enter target after typing from a scrolled catalog', async () => {
		renderApp()
		await screen.findByText('Steam')
		const scroller = document.getElementById('catalog-scroll')!
		scroller.scrollTop = 450
		await userEvent.type(
			screen.getByRole('textbox', { name: 'Search applications' }),
			'code',
		)
		expect(
			screen.getByRole('region', { name: 'Best match' }),
		).toHaveTextContent('Visual Studio Code')
		expect(scroller.scrollTo).toHaveBeenCalledWith({
			top: 0,
			behavior: 'instant',
		})
	})

	it('offers another search scope next to the empty result and opens folder discovery for an absent app', async () => {
		const tool = {
			...apps[0]!,
			name: 'Sample toolsuite',
			visibilityClass: 'auxiliary',
		}
		renderApp({
			getApps: vi.fn().mockResolvedValue({
				apps: [...apps.slice(1), tool],
				hasCache: true,
			}),
		})
		await screen.findByText('Google Chrome')
		const search = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.type(search, 'toolsuite')
		const empty = screen.getByRole('region', { name: 'No apps found' })
		await userEvent.click(
			within(empty).getByRole('button', { name: '1 match in Tools' }),
		)
		expect(search).toHaveValue('toolsuite')
		await userEvent.clear(search)
		await userEvent.type(search, 'xyzaudit')
		await userEvent.click(screen.getByText('Find missing app'))
		expect(
			screen.getByText(/Full scans include fixed drives/),
		).toBeInTheDocument()
		expect(
			screen.getByText('No scan status available yet.'),
		).toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Configure scan folders' }),
		)
		expect(
			await screen.findByRole('region', { name: 'Catalog' }),
		).toHaveFocus()
		expect(
			document.getElementById('catalog-scroll')?.scrollTo,
		).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'instant' }))
		expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
	})

	it('offers only other scopes with results under the active saved filter', async () => {
		const tool = {
			...apps[0]!,
			name: 'Sample toolsuite',
			visibilityClass: 'auxiliary',
		}
		const { store } = renderApp({
			getApps: vi.fn().mockResolvedValue({
				apps: [...apps.slice(1), tool],
				hasCache: true,
			}),
		})
		await screen.findByText('Google Chrome')
		act(() => {
			const result = store.getState().createSavedFilter('Work', {
				...EMPTY_CRITERIA,
				publishers: ['Microsoft'],
			})
			if (!result.ok) throw new Error(result.error)
			store.getState().selectSavedFilter(result.id)
		})
		const search = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.type(search, 'toolsuite')
		const empty = screen.getByRole('region', { name: 'No apps found' })
		expect(
			within(empty).queryByRole('button', { name: '1 match in Tools' }),
		).not.toBeInTheDocument()
		await userEvent.click(
			within(empty).getByRole('button', { name: 'Clear filter' }),
		)
		expect(search).toHaveValue('toolsuite')
		expect(
			within(empty).getByRole('button', { name: '1 match in Tools' }),
		).toBeInTheDocument()
	})

	it('offers results in another scope when the query matches a category name', async () => {
		const { store } = renderApp()
		await screen.findByText('Steam')
		act(() => store.getState().setActiveView('favorites'))
		await userEvent.type(
			screen.getByRole('textbox', { name: 'Search applications' }),
			'Development',
		)
		await userEvent.click(
			screen.getByRole('button', { name: '1 match in All apps' }),
		)
		expect(
			screen.getByRole('button', { name: 'Launch Visual Studio Code' }),
		).toBeVisible()
	})

	it('puts App info on the newest overlay and restores focus to the group', async () => {
		const grouped = apps.slice(0, 2).map(item => ({
			...item,
			category: 'browsers',
			publisher: 'Test Publisher',
		}))
		renderApp({
			getApps: vi
				.fn()
				.mockResolvedValue({ apps: grouped, hasCache: true }),
		})
		await userEvent.click(
			await screen.findByRole('button', {
				name: 'Test Publisher, 2 apps',
			}),
		)
		const group = screen.getByRole('dialog', { name: 'Test Publisher' })
		const manage = within(group).getByRole('button', {
			name: 'Manage Steam',
		})
		await userEvent.click(manage)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'App info' }),
		)
		const info = await screen.findByRole('dialog', {
			name: 'Steam information',
		})
		expect(info.parentElement?.parentElement).toBe(
			group.parentElement?.parentElement,
		)
		expect(
			group.compareDocumentPosition(info) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		await userEvent.keyboard('{Escape}')
		expect(info).not.toBeInTheDocument()
		expect(group).toBeInTheDocument()
		expect(manage).toHaveFocus()
	})

	it('groups installed, private and portable Firefox as separate launch targets together', async () => {
		const firefox = {
			...apps[2]!,
			id: 'firefox',
			name: 'Firefox',
			path: 'C:\\Menu\\Firefox.lnk',
			publisher: 'Mozilla Corporation',
			productName: 'Firefox',
		}
		const grouped = [
			firefox,
			{
				...firefox,
				id: 'private',
				name: 'Private Browsing Firefox',
				path: 'C:\\Menu\\Private Browsing.lnk',
			},
			{
				...firefox,
				id: 'portable',
				path: 'D:\\Apps\\FirefoxPortable.exe',
				sourceKind: 'portable',
				publisher: 'Mozilla Foundation',
			},
			{
				...firefox,
				id: 'other',
				path: 'D:\\Other\\Firefox.exe',
				publisher: 'Different Publisher',
			},
		]
		renderApp({
			getApps: vi
				.fn()
				.mockResolvedValue({ apps: grouped, hasCache: true }),
		})
		await userEvent.click(
			await screen.findByRole(
				'button',
				{ name: 'Firefox, 3 apps' },
				{ timeout: 600 },
			),
		)
		const group = screen.getByRole('dialog', { name: 'Firefox' })
		expect(group.querySelectorAll('[data-app-id]')).toHaveLength(3)
		expect(
			within(group).getByText('FirefoxPortable.exe').parentElement,
		).toHaveTextContent('Portable · FirefoxPortable.exe')
	})

	it('launches the best match from the search field and walks the cards with arrows', async () => {
		const { client } = renderApp()
		await screen.findByText('Steam')
		const search = await screen.findByRole('textbox', {
			name: 'Search applications',
		})

		await userEvent.type(search, 'code')
		await userEvent.keyboard('{ArrowDown}')
		expect(
			screen.getByRole('button', { name: 'Launch Visual Studio Code' }),
		).toHaveFocus()
		await userEvent.keyboard('{ArrowUp}')
		expect(search).toHaveFocus()

		await userEvent.keyboard('{Enter}')
		await waitFor(() =>
			expect(client.launchApp).toHaveBeenCalledWith({
				id: 'code',
				requestId: expect.any(Number),
				expectedIdentity: '|code',
			}),
		)
	})

	it('shows and dismisses the first-run scan prompt without scanning', async () => {
		const getApps = vi.fn().mockResolvedValue({ apps: [], hasCache: false })
		const { client } = renderApp({ getApps })
		expect(
			await screen.findByText('Find your applications'),
		).toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Dismiss scan prompt' }),
		)
		expect(
			screen.queryByText('Find your applications'),
		).not.toBeInTheDocument()
		expect(client.refreshApps).not.toHaveBeenCalled()
		expect(
			screen.getByRole('button', { name: 'Scan for apps' }),
		).toBeInTheDocument()
	})

	// A routine refresh walks only the folders the user configured and keeps fixed drives from the
	// previous snapshot; on a fresh catalog there is no previous snapshot, so the first scan used to
	// find no portable applications at all until the user discovered Force full scan in Settings.
	it('runs the first-run scan prompt as a full scan', async () => {
		const getApps = vi.fn().mockResolvedValue({ apps: [], hasCache: false })
		const forceFullScan = vi.fn().mockResolvedValue({ apps, generation: 1 })
		const { client } = renderApp({ getApps, forceFullScan })
		const prompt = (
			await screen.findByText('Find your applications')
		).closest('section') as HTMLElement

		await userEvent.click(
			within(prompt).getByRole('button', { name: 'Scan for apps' }),
		)

		await screen.findByRole('heading', { name: 'Games' })
		expect(forceFullScan).toHaveBeenCalledTimes(1)
		expect(client.refreshApps).not.toHaveBeenCalled()
	})

	it('filters applications from the English search field', async () => {
		renderApp()
		const search = await screen.findByPlaceholderText('Search apps…')
		await userEvent.type(search, 'chrome')
		expect(screen.queryByText('Visual Studio Code')).not.toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Launch Google Chrome' }),
		).toBeInTheDocument()
	})

	it('launches an application from its card', async () => {
		const { client } = renderApp()
		await userEvent.click(
			await screen.findByRole('button', {
				name: 'Launch Visual Studio Code',
			}),
		)
		expect(client.launchApp).toHaveBeenCalledWith({
			id: 'code',
			requestId: expect.any(Number),
			expectedIdentity: '|code',
		})
	})

	it('adds an app to favorites without launching it', async () => {
		const { client, store } = renderApp()
		const star = await screen.findByRole('button', {
			name: 'Add Steam to favorites',
		})
		await userEvent.click(star)
		expect(store.getState().favoriteAppIds).toEqual(['steam'])
		expect(client.launchApp).not.toHaveBeenCalled()
		expect(
			screen.getByRole('button', { name: 'Remove Steam from favorites' }),
		).toHaveAttribute('aria-pressed', 'true')
	})

	it('shows favorites in one flat grid and handles an empty list', async () => {
		const { store } = renderApp()
		await screen.findByText('Steam')
		store.getState().setActiveView('favorites')
		expect(await screen.findByText('No favorites yet')).toBeInTheDocument()
		store.getState().toggleFavorite('code')
		expect(
			await screen.findByText('Visual Studio Code'),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('heading', { name: 'Development' }),
		).not.toBeInTheDocument()
	})

	it('reveals search matches from a collapsed category', async () => {
		renderApp()
		await screen.findByText('Visual Studio Code')
		await userEvent.click(
			screen.getByRole('button', { name: 'Collapse Development' }),
		)
		expect(
			screen
				.getByText('Visual Studio Code')
				.closest('[aria-hidden="true"]'),
		).toBeTruthy()
		await userEvent.type(
			screen.getByPlaceholderText('Search apps…'),
			'visual',
		)
		expect(
			screen.getByRole('button', { name: 'Launch Visual Studio Code' }),
		).toBeInTheDocument()
	})

	it('renders persisted category order with sidebar reorder controls', async () => {
		setDesktopNavigation(true)
		localStorage.setItem(
			PREFERENCES_KEY,
			JSON.stringify({
				version: 1,
				categoryOrder: ['browsers', 'games'],
				favoriteAppIds: [],
				collapsedCategories: [],
			}),
		)
		renderApp()
		await screen.findByText('Google Chrome')
		const headings = screen.getAllByRole('heading', { level: 2 })
		expect(
			headings.slice(0, 2).map(heading => heading.textContent),
		).toEqual(['Browsers', 'Games'])
		expect(
			within(
				screen.getByRole('navigation', { name: 'App navigation' }),
			).getByRole('button', { name: 'Games' }),
		).toHaveAttribute('aria-roledescription', 'sortable')
	})

	it('uses the title for collapse while keeping reordering in the sidebar', async () => {
		setDesktopNavigation(true)
		renderApp()
		await screen.findByText('Steam')
		const reorder = within(
			screen.getByRole('navigation', { name: 'App navigation' }),
		).getByRole('button', { name: 'Games' })
		const toggle = screen.getByRole('button', { name: 'Collapse Games' })
		expect(toggle).toHaveTextContent('Games')
		expect(toggle).toHaveTextContent('1 app')
		expect(reorder).not.toBe(toggle)
	})

	it('hides the rename pencil while a category name is being edited', async () => {
		renderApp()
		await screen.findByText('Steam')
		await userEvent.click(
			screen.getByRole('button', { name: 'Rename Games category' }),
		)

		expect(
			screen.getByRole('textbox', { name: 'Rename Games category' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Rename Games category' }),
		).not.toBeInTheDocument()
	})

	it('clears search and restores input focus', async () => {
		renderApp()
		const search = await screen.findByRole('textbox', {
			name: 'Search applications',
		})
		await userEvent.type(search, 'chrome')
		await userEvent.click(
			screen.getByRole('button', { name: 'Clear search' }),
		)
		expect(search).toHaveValue('')
		expect(search).toHaveFocus()
		expect(
			screen.queryByRole('button', { name: 'Clear search' }),
		).not.toBeInTheDocument()
	})

	it('moves an application from its grip menu without launching it', async () => {
		const { client, store } = renderApp()
		await userEvent.click(
			await screen.findByRole('button', {
				name: 'Manage Visual Studio Code',
			}),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Move to category' }),
		)
		await userEvent.click(
			within(
				screen.getByRole('menu', {
					name: 'Move Visual Studio Code to category',
				}),
			).getByRole('menuitem', { name: 'AI & Agents' }),
		)
		expect(store.getState().categoryOverrides.code).toBe('ai')
		expect(client.launchApp).not.toHaveBeenCalled()
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		expect(
			screen.getByRole('button', { name: 'AI & Agents' }),
		).toHaveTextContent('1')
	})

	it('closes the category cascade with Escape and restores the menu trigger focus', async () => {
		renderApp()
		const manage = await screen.findByRole('button', {
			name: 'Manage Visual Studio Code',
		})
		await userEvent.click(manage)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Move to category' }),
		)
		expect(
			screen.getByRole('menu', {
				name: 'Move Visual Studio Code to category',
			}),
		).toBeInTheDocument()

		await userEvent.keyboard('{Escape}')

		expect(
			screen.queryByRole('menu', { name: 'Visual Studio Code actions' }),
		).not.toBeInTheDocument()
		expect(manage).toHaveFocus()
	})

	it('allows moving an app even when direct uninstall is unavailable', async () => {
		const { store } = renderApp()
		await userEvent.click(
			await screen.findByRole('button', { name: 'Manage Steam' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Move to category' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Browsers' }),
		)
		expect(store.getState().categoryOverrides.steam).toBe('browsers')
	})

	it('files an app into Installers & Docs and moves it back out', async () => {
		const { store } = renderApp()
		await userEvent.click(
			await screen.findByRole('button', { name: 'Manage Steam' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Move to category' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Installers & Docs' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Installers' }),
		)

		expect(
			screen.queryByRole('button', { name: 'Launch Steam' }),
		).not.toBeInTheDocument()
		store.getState().setActiveView('installers_docs')
		const installers = await screen.findByRole('region', {
			name: 'Installers 1',
		})
		expect(
			within(installers).getByRole('button', {
				name: 'Run installer Steam',
			}),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('region', { name: /^Documentation/ }),
		).not.toBeInTheDocument()

		// A hand-filed artifact keeps "Move to category", which is the only way back out.
		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Steam' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Move to category' }),
		)
		await userEvent.click(screen.getByRole('menuitem', { name: 'Games' }))

		expect(store.getState().installerAppIds).toEqual([])
		expect(store.getState().categoryOverrides.steam).toBe('games')
	})

	// Filing by hand used to have one destination, so a reference book landed under Installers
	// beside real setup programs. The third level is the only way to say which half it belongs to.
	it('files an app into Docs and keeps it out of Installers', async () => {
		const { store } = renderApp()
		await userEvent.click(
			await screen.findByRole('button', { name: 'Manage Steam' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Move to category' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Installers & Docs' }),
		)
		await userEvent.click(screen.getByRole('menuitem', { name: 'Docs' }))

		expect(store.getState().documentAppIds).toEqual(['steam'])
		expect(store.getState().installerAppIds).toEqual([])
		store.getState().setActiveView('installers_docs')
		const docs = await screen.findByRole('region', {
			name: 'Documentation 1',
		})
		expect(
			within(docs).getByRole('button', { name: 'Open document Steam' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('region', { name: /^Installers \d/ }),
		).not.toBeInTheDocument()
	})

	it('hides an app and restores it from the Hidden view', async () => {
		const { store } = renderApp()
		store.getState().toggleFavorite('steam')
		await userEvent.click(
			await screen.findByRole('button', { name: 'Manage Steam' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Hide from catalog' }),
		)
		expect(
			screen.queryByRole('button', { name: 'Launch Steam' }),
		).not.toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(
			within(
				screen.getByRole('dialog', { name: 'App navigation' }),
			).getByRole('button', { name: 'More' }),
		)
		const hidden = await screen.findByRole('button', { name: 'Hidden 1' })
		expect(hidden).toHaveTextContent('1')
		await userEvent.click(hidden)
		expect(
			await screen.findByRole('button', { name: 'Launch Steam' }),
		).toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore Steam to catalog' }),
		)
		expect(store.getState().hiddenAppIds).not.toContain('steam')
		expect(store.getState().favoriteAppIds).toContain('steam')
	})

	it('restores and moves an auxiliary tool back without exposing favorites', async () => {
		const helper = app({
			id: 'helper',
			canonicalIdentity: 'identity:helper',
			name: 'Runtime Helper',
			path: String.raw`C:\Tool\runtime\helper.exe`,
			category: 'utilities',
			visibilityClass: 'auxiliary',
			visibilityReasons: ['runtime_directory', 'product_component'],
		})
		const { store } = renderApp({
			getApps: vi
				.fn()
				.mockResolvedValue({ apps: [...apps, helper], hasCache: true }),
		})
		await screen.findByRole('button', { name: 'Launch Steam' })
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(
			within(
				screen.getByRole('dialog', { name: 'App navigation' }),
			).getByRole('button', { name: 'More' }),
		)
		await userEvent.click(
			await screen.findByRole('button', { name: 'Auxiliary tools 1' }),
		)

		expect(
			screen.queryByRole('button', {
				name: 'Add Runtime Helper to favorites',
			}),
		).not.toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', {
				name: 'To catalog: Runtime Helper',
			}),
		)
		store.getState().setActiveView('all')
		expect(
			await screen.findByRole('button', {
				name: 'Launch Runtime Helper',
			}),
		).toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Runtime Helper' }),
		)
		await userEvent.click(
			screen.getByRole('menuitem', {
				name: 'Move back to Auxiliary tools',
			}),
		)

		expect(
			screen.queryByRole('button', { name: 'Launch Runtime Helper' }),
		).not.toBeInTheDocument()
		store.getState().setActiveView('auxiliary')
		expect(
			await screen.findByRole('button', {
				name: 'Launch Runtime Helper',
			}),
		).toBeInTheDocument()
	})

	// Quick launch offers what the grid shows. An auxiliary entry is an updater stub, a command
	// environment or a product component, and it carries the product's own name and icon — Discord's
	// Squirrel stub sat beside Discord itself, so the palette listed two identical rows.
	it('excludes auxiliary tools and hidden apps from the command palette', async () => {
		const helper = app({
			id: 'helper',
			name: 'Runtime Helper',
			path: String.raw`C:\Tool\runtime\helper.exe`,
			category: 'utilities',
			visibilityClass: 'auxiliary',
		})
		const hidden = app({
			id: 'hidden-helper',
			name: 'Hidden Helper',
			path: String.raw`C:\Tool\runtime\hidden.exe`,
			category: 'utilities',
			visibilityClass: 'auxiliary',
		})
		const { store } = renderApp({
			getApps: vi.fn().mockResolvedValue({
				apps: [...apps, helper, hidden],
				hasCache: true,
			}),
		})
		await screen.findByRole('button', { name: 'Launch Steam' })
		store.getState().hideApp(hidden.id)
		await userEvent.keyboard('{Control>}k{/Control}')
		const input = screen.getByRole('combobox', {
			name: 'Quick launch search',
		})
		await userEvent.type(input, 'Runtime Helper')
		expect(screen.getByText(/No apps match/)).toBeInTheDocument()

		await userEvent.clear(input)
		await userEvent.type(input, 'Hidden Helper')
		expect(screen.getByText(/No apps match/)).toBeInTheDocument()

		// The palette still offers the catalog it is for, so the two misses above mean something.
		await userEvent.clear(input)
		await userEvent.type(input, 'Steam')
		expect(
			screen.getByRole('option', { name: 'Steam' }),
		).toBeInTheDocument()
	})

	it.each(['p', 'з'])(
		'prevents the print shortcut when KeyP reports %s',
		async key => {
			renderApp()
			await screen.findByText('Steam')
			const event = new KeyboardEvent('keydown', {
				key,
				code: 'KeyP',
				ctrlKey: true,
				bubbles: true,
				cancelable: true,
			})

			document.dispatchEvent(event)

			expect(event.defaultPrevented).toBe(true)
			expect(
				screen.queryByRole('dialog', { name: 'Quick launch' }),
			).not.toBeInTheDocument()
		},
	)

	it('keeps the sticky header above cards and open app menus', async () => {
		renderApp()
		expect(screen.getByRole('banner')).toHaveClass('z-300')
		const manage = await screen.findByRole('button', {
			name: 'Manage Steam',
		})
		await userEvent.click(manage)
		const card = manage.closest('article')
		expect(card).toHaveAttribute('data-menu-open', 'true')
		expect(card).toHaveClass('z-100')
		expect(card?.closest('section')).not.toHaveClass('focus-within:z-[300]')
	})

	it('closes application information if the same catalog id changes physical identity', async () => {
		const original = {
			...apps.find(app => app.id === 'code')!,
			volumeId: '11111111',
			preferenceIdentity: 'volume:first',
		}
		const replacement = {
			...apps.find(app => app.id === 'code')!,
			volumeId: '22222222',
			preferenceIdentity: 'volume:second',
		}
		const { store, client } = renderApp({
			getApps: vi.fn().mockResolvedValue({
				apps: apps.map(app =>
					app.id === original.id ? original : app,
				),
				hasCache: true,
				generation: 1,
			}),
		})
		await userEvent.click(
			await screen.findByRole('button', {
				name: 'Manage Visual Studio Code',
			}),
		)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'App info' }),
		)
		await screen.findByRole('dialog', {
			name: 'Visual Studio Code information',
		})
		await waitFor(() =>
			expect(client.getAppDetails).toHaveBeenCalledWith(
				original.id,
				'11111111|volume:first',
			),
		)
		act(() =>
			store.setState({
				apps: apps.map(app =>
					app.id === replacement.id ? replacement : app,
				),
				catalogGeneration: 2,
			}),
		)
		await waitFor(() =>
			expect(
				screen.queryByRole('dialog', {
					name: 'Visual Studio Code information',
				}),
			).not.toBeInTheDocument(),
		)
		expect(client.getAppDetails).not.toHaveBeenCalledWith(
			original.id,
			'22222222|volume:second',
		)
	})

	it('shows application information from the grip menu', async () => {
		renderApp()
		const manage = await screen.findByRole('button', {
			name: 'Manage Visual Studio Code',
		})
		await userEvent.click(manage)
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'App info' }),
		)
		const dialog = await screen.findByRole('dialog', {
			name: 'Visual Studio Code information',
		})
		expect(dialog).toBeInTheDocument()
		// Version also renders on the card, so scope the dialog assertions to the dialog.
		expect(within(dialog).getByText('Microsoft')).toBeInTheDocument()
		expect(within(dialog).getByText('1.99')).toBeInTheDocument()
		expect(document.body.style.overflow).toBe('hidden')
		// The shell scrolls its own panel, not the document, so a body-only lock left the catalog
		// scrolling behind every dialog.
		expect(document.getElementById('catalog-scroll')?.style.overflowY).toBe(
			'hidden',
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Close app information' }),
		)
		expect(document.body.style.overflow).toBe('')
		expect(document.getElementById('catalog-scroll')?.style.overflowY).toBe(
			'',
		)
		expect(manage).toHaveFocus()
	})

	it('closes the grip menu when the grip is pressed again', async () => {
		renderApp()
		const manage = await screen.findByRole('button', {
			name: 'Manage Visual Studio Code',
		})
		await userEvent.click(manage)
		expect(
			screen.getByRole('menu', { name: 'Visual Studio Code actions' }),
		).toBeInTheDocument()
		await userEvent.click(manage)
		expect(
			screen.queryByRole('menu', {
				name: 'Visual Studio Code actions',
			}),
		).not.toBeInTheDocument()
	})

	it('returns to All Apps from the header without clearing search', async () => {
		const { store } = renderApp()
		await screen.findByText('Steam')
		store.getState().setQuery('steam')
		store.getState().setActiveView('favorites')
		await userEvent.click(
			screen.getByRole('button', { name: 'Go to All Apps' }),
		)
		expect(store.getState().activeView).toBe('all')
		expect(store.getState().query).toBe('steam')
		expect(
			screen.queryByRole('dialog', { name: 'App navigation' }),
		).not.toBeInTheDocument()
		expect(Element.prototype.scrollTo).toHaveBeenCalledWith({
			top: 0,
			behavior: 'smooth',
		})
	})

	it('keeps navigation mounted during exit and restores focus before reopening', async () => {
		vi.stubEnv('MODE', 'production')
		try {
			renderApp()
			await screen.findByText('Steam')
			const trigger = screen.getByRole('button', {
				name: 'Open navigation',
			})
			await userEvent.click(trigger)
			const drawer = screen.getByRole('dialog', {
				name: 'App navigation',
			})
			expect(drawer.contains(document.activeElement)).toBe(true)
			await userEvent.keyboard('{Escape}')
			expect(drawer).toBeInTheDocument()
			await waitFor(() => expect(drawer).not.toBeInTheDocument())
			await waitFor(() => expect(trigger).toHaveFocus())
			await userEvent.click(trigger)
			const reopened = screen.getByRole('dialog', {
				name: 'App navigation',
			})
			expect(reopened.contains(document.activeElement)).toBe(true)
		} finally {
			vi.unstubAllEnvs()
		}
	})

	it('opens the navigation drawer and closes it with Escape', async () => {
		renderApp()
		await screen.findByText('Steam')
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		expect(
			screen.getByRole('dialog', { name: 'App navigation' }),
		).toBeInTheDocument()
		await userEvent.keyboard('{Escape}')
		expect(
			screen.queryByRole('dialog', { name: 'App navigation' }),
		).not.toBeInTheDocument()
	})

	it('focuses the matching scenario editor when configured from Favorites', async () => {
		const { store } = renderApp()
		await screen.findByText('Steam')
		act(() => {
			const created = store.getState().createScenario('Capture')
			if (!created.ok) throw new Error(created.error)
			store.getState().toggleFavoriteScenario(created.id)
			store.getState().setActiveView('favorites')
		})

		await userEvent.click(
			screen.getByRole('button', { name: 'Capture 0 launch · 0 close' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Configure Capture' }),
		)
		expect(
			await screen.findByRole('region', { name: 'Capture' }),
		).toHaveFocus()
		await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
		expect(
			await screen.findByRole('region', { name: 'Favorites' }),
		).toBeInTheDocument()
	})

	it('opens the flat Favorites view from the drawer', async () => {
		renderApp()
		await screen.findByText('Steam')
		await userEvent.click(
			screen.getByRole('button', { name: 'Add Steam to favorites' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(
			within(
				screen.getByRole('dialog', { name: 'App navigation' }),
			).getByRole('button', { name: /Favorites/ }),
		)
		expect(await screen.findByText('Steam')).toBeInTheDocument()
		expect(
			screen.queryByRole('heading', { name: 'Games' }),
		).not.toBeInTheDocument()
	})

	// Regression: the drawer computed this count over the whole categorized catalog while the
	// sidebar computed it over the visible one, so the same nav item reported a different number
	// depending on window width. `filterVisibleApps` is authoritative — the Favorites view drops
	// hidden and auxiliary apps — so both surfaces must report what that view actually renders.
	it.each([
		['drawer', false],
		['sidebar', true],
	])(
		'counts Favorites in the %s exactly as the Favorites view filters',
		async (_surface, desktop) => {
			setDesktopNavigation(desktop)
			const { store } = renderApp()
			await screen.findByText('Steam')
			store.getState().toggleFavorite('steam')
			store.getState().hideApp('steam')
			if (!desktop)
				await userEvent.click(
					screen.getByRole('button', { name: 'Open navigation' }),
				)

			const navigation = screen.getByRole('navigation', {
				name: 'App navigation',
			})
			expect(
				within(navigation).getByRole('button', {
					name: 'Favorites 0 apps, 0 scenarios',
				}),
			).toBeInTheDocument()

			store.getState().setActiveView('favorites')
			expect(
				await screen.findByText('No favorites yet'),
			).toBeInTheDocument()
		},
	)

	it('creates an empty custom category in the drawer and deletes it from the catalog', async () => {
		renderApp()
		await screen.findByText('Steam')
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Add category' }),
		)
		await userEvent.type(
			screen.getByRole('textbox', { name: 'New category name' }),
			'Work',
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Save category name' }),
		)
		expect(screen.getByRole('button', { name: 'Work' })).toHaveTextContent(
			'0',
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Close navigation' }),
		)
		expect(
			screen.getByRole('heading', { name: 'Work' }),
		).toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Delete Work category' }),
		)
		expect(
			screen.getByRole('alertdialog', { name: 'Delete Work category' }),
		).toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('button', { name: 'Delete category' }),
		)
		expect(
			screen.queryByRole('heading', { name: 'Work' }),
		).not.toBeInTheDocument()
	})

	it('expands and navigates to a category from the drawer', async () => {
		renderApp()
		await screen.findByText('Visual Studio Code')
		await userEvent.click(
			screen.getByRole('button', { name: 'Collapse Development' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Open navigation' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Development' }),
		)
		expect(
			screen.queryByRole('dialog', { name: 'App navigation' }),
		).not.toBeInTheDocument()
		expect(
			await screen.findByText('Visual Studio Code'),
		).toBeInTheDocument()
		expect(Element.prototype.scrollTo).toHaveBeenCalledWith({
			top: 0,
			behavior: 'smooth',
		})
	})

	describe('running a scenario', () => {
		async function withScenario(
			launchIds: string[],
			overrides: Partial<AppsClient> = {},
		) {
			setDesktopNavigation(true)
			const rendered = renderApp(overrides)
			await screen.findByText('Steam')
			act(() => {
				const created = rendered.store
					.getState()
					.createScenario('Gaming')
				if (!created.ok) throw new Error(created.error)
				for (const id of launchIds)
					rendered.store
						.getState()
						.addScenarioApp(created.id, 'launch', id)
			})
			await userEvent.click(screen.getByRole('button', { name: /^More/ }))
			return rendered
		}
		// A run used to end in silence: every launch error was swallowed and the close result was
		// fetched and dropped, so the user could not tell a finished scenario from a half-run one.
		it('reports the outcome of a run as one summary notice', async () => {
			const success = vi.spyOn(toast, 'success').mockClear()
			const { client } = await withScenario(['steam', 'code'])

			await userEvent.click(
				screen.getByRole('button', { name: 'Run Gaming' }),
			)

			await waitFor(() =>
				expect(client.launchApp).toHaveBeenCalledTimes(2),
			)
			await waitFor(() =>
				expect(success).toHaveBeenCalledWith('Gaming: 2 launched'),
			)
			expect(success).toHaveBeenCalledTimes(1)
		})
		it('does not execute a scenario member hidden since it was added', async () => {
			const warnings = vi.spyOn(toast, 'warning').mockClear()
			const { client, store } = await withScenario(['steam', 'code'])
			act(() => store.getState().hideApp('code'))
			await userEvent.click(
				await screen.findByRole('button', { name: 'Run Gaming' }),
			)
			await waitFor(() =>
				expect(warnings).toHaveBeenCalledWith(
					'Gaming: 1 launched, 1 unavailable to launch',
				),
			)
			expect(client.launchApp).toHaveBeenCalledOnce()
			expect(client.launchApp).toHaveBeenCalledWith(
				expect.objectContaining({ id: 'steam' }),
			)
		})
		it('reports a run that failed as a warning rather than an error', async () => {
			const errors = vi.spyOn(toast, 'error').mockClear()
			const success = vi.spyOn(toast, 'success').mockClear()
			const warnings = vi.spyOn(toast, 'warning').mockClear()
			await withScenario(['steam', 'code'], {
				launchApp: vi
					.fn()
					.mockRejectedValue(new Error('access denied')),
			})

			await userEvent.click(
				screen.getByRole('button', { name: 'Run Gaming' }),
			)

			await waitFor(() =>
				expect(warnings).toHaveBeenCalledWith(
					'Gaming: 2 could not start',
				),
			)
			expect(errors).not.toHaveBeenCalled()
			expect(success).not.toHaveBeenCalled()
		})
	})
})
