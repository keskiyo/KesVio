import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MorePage, type MorePageProps } from '../../../../src/pages/more'
import type { AppInfo } from '../../../../src/entities/app'

function app(value: Partial<AppInfo> & Pick<AppInfo, 'id' | 'name'>): AppInfo {
	return {
		path: `C:\\Apps\\${value.id}.exe`,
		category: 'other',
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

type MorePreview = MorePageProps['preview']

function previewEntry(
	appInfo: AppInfo,
	firstSeenAt: number | null = null,
): MorePreview['auxiliary'][number] {
	return { app: appInfo, firstSeenAt }
}

const emptyPreview: MorePreview = {
	auxiliary: [],
	hidden: [],
	installersDocs: [],
	scenarios: [],
}

function runControl(
	value: Partial<MorePageProps['scenarioRun']> = {},
): MorePageProps['scenarioRun'] {
	return {
		runningId: null,
		isScenarioRunning: false,
		onRun: vi.fn(),
		onSetup: vi.fn(),
		onViewAll: vi.fn(),
		...value,
	}
}

function renderPage(
	onSelectView = vi.fn(),
	preview: MorePreview = emptyPreview,
	scenarioRun: MorePageProps['scenarioRun'] = runControl(),
	health: Pick<
		MorePageProps,
		'catalogDiagnostics' | 'isRefreshing' | 'recentApps'
	> = {
		catalogDiagnostics: null,
		isRefreshing: false,
	},
) {
	render(
		<MorePage
			auxiliaryCount={78}
			hiddenCount={4}
			installersDocsCount={12}
			scenarioCount={2}
			preview={preview}
			scenarioRun={scenarioRun}
			onSelectView={onSelectView}
			{...health}
		/>,
	)
	return onSelectView
}

function diagnostics(
	sources: { key: string; state: 'fresh' | 'stale' }[],
): NonNullable<MorePageProps['catalogDiagnostics']> {
	return {
		completedAt: 1_700_000_100,
		durationMs: 10,
		mode: 'refresh',
		totalApps: 12,
		sourceCounts: { registry: 9 },
		added: 0,
		removed: 0,
		updated: 0,
		sources: sources.map(source => ({
			...source,
			lastAttemptAt: 1_700_000_100,
			lastSuccessAt: 1_700_000_100,
			consecutiveFailures: 0,
			lastDurationMs: 12,
			lastError: null,
			recordCount: 4,
		})),
	}
}

describe('MorePage', () => {
	it('keeps an accessible More heading without repeating the toolbar title', () => {
		renderPage()

		expect(
			screen.getByRole('heading', { name: 'More', level: 1 }),
		).toHaveClass('sr-only')
	})

	it('aligns either shorter preview on resize and disconnects on exit', () => {
		const disconnect = vi.fn()
		const cards: Element[] = []
		let measure = () => {}
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: () => void) {
					measure = callback
				}
				observe(element: Element) {
					cards.push(element)
				}
				disconnect = disconnect
			},
		)
		try {
			renderPage()
			const [left, right] = cards
			const grid = left.parentElement!
			const height = vi.spyOn(left, 'getBoundingClientRect')
			height.mockReturnValue(new DOMRect(0, 0, 300, 240))
			vi.spyOn(right, 'getBoundingClientRect').mockReturnValue(
				new DOMRect(0, 0, 300, 120),
			)
			measure()
			expect(
				grid.style.getPropertyValue('--preview-height-difference'),
			).toBe('120px')
			height.mockReturnValue(new DOMRect(0, 0, 300, 60))
			measure()
			expect(
				grid.style.getPropertyValue('--preview-height-difference'),
			).toBe('-60px')
			cleanup()
			expect(disconnect).toHaveBeenCalled()
		} finally {
			vi.unstubAllGlobals()
			vi.restoreAllMocks()
		}
	})

	it('puts both Maintenance actions before the four catalog views in keyboard order', () => {
		renderPage()

		const cards = screen
			.getAllByRole('button')
			.map(button => button.getAttribute('aria-label'))
			.filter(label => label !== null)
		expect(cards).toEqual([
			'Catalog Health',
			'Backup & Restore',
			'Auxiliary tools 78',
			'Scenarios 2',
			'Hidden 4',
			'Installers & Docs 12',
		])
	})

	it('opens the tool pages without a count badge', async () => {
		const onSelectView = renderPage()

		const health = screen.getByRole('button', { name: 'Catalog Health' })
		const backup = screen.getByRole('button', { name: 'Backup & Restore' })
		expect(health).toHaveTextContent('No scan data yet.')
		expect(health).not.toHaveTextContent(/\b0\b/)
		expect(backup).toHaveTextContent(
			'Export, import or recover preferences.',
		)
		expect(backup).not.toHaveTextContent(/\b0\b/)

		await userEvent.click(health)
		expect(onSelectView).toHaveBeenCalledWith('catalog_health')
		await userEvent.click(backup)
		expect(onSelectView).toHaveBeenCalledWith('backup_restore')
	})

	it('summarizes the source health on the Catalog Health card', () => {
		const { rerender } = render(
			<MorePage
				auxiliaryCount={0}
				hiddenCount={0}
				installersDocsCount={0}
				scenarioCount={0}
				preview={emptyPreview}
				scenarioRun={runControl()}
				onSelectView={vi.fn()}
				catalogDiagnostics={diagnostics([
					{ key: 'registry', state: 'fresh' },
					{ key: 'steam', state: 'fresh' },
				])}
				isRefreshing={false}
			/>,
		)
		const card = () =>
			screen.getByRole('button', { name: 'Catalog Health' })
		expect(card()).toHaveTextContent('All catalog sources are up to date.')

		rerender(
			<MorePage
				auxiliaryCount={0}
				hiddenCount={0}
				installersDocsCount={0}
				scenarioCount={0}
				preview={emptyPreview}
				scenarioRun={runControl()}
				onSelectView={vi.fn()}
				catalogDiagnostics={{
					...diagnostics([{ key: 'registry', state: 'fresh' }]),
					unreachableFolders: 1,
				}}
				isRefreshing={false}
			/>,
		)
		expect(card()).toHaveTextContent('1 scan folder could not be reached.')

		rerender(
			<MorePage
				auxiliaryCount={0}
				hiddenCount={0}
				installersDocsCount={0}
				scenarioCount={0}
				preview={emptyPreview}
				scenarioRun={runControl()}
				onSelectView={vi.fn()}
				catalogDiagnostics={diagnostics([
					{ key: 'registry', state: 'stale' },
					{ key: 'steam', state: 'stale' },
					{ key: 'portable', state: 'fresh' },
				])}
				isRefreshing={false}
			/>,
		)
		expect(card()).toHaveTextContent('2 catalog sources need attention.')

		rerender(
			<MorePage
				auxiliaryCount={0}
				hiddenCount={0}
				installersDocsCount={0}
				scenarioCount={0}
				preview={emptyPreview}
				scenarioRun={runControl()}
				onSelectView={vi.fn()}
				catalogDiagnostics={diagnostics([
					{ key: 'registry', state: 'stale' },
				])}
				isRefreshing
			/>,
		)
		expect(card()).toHaveTextContent('Refreshing catalog…')
	})

	it('opens each catalog view it collects', async () => {
		const onSelectView = renderPage()

		await userEvent.click(
			screen.getByRole('button', { name: 'Auxiliary tools 78' }),
		)
		expect(onSelectView).toHaveBeenCalledWith('auxiliary')

		await userEvent.click(screen.getByRole('button', { name: 'Hidden 4' }))
		expect(onSelectView).toHaveBeenCalledWith('hidden')

		await userEvent.click(
			screen.getByRole('button', { name: 'Installers & Docs 12' }),
		)
		expect(onSelectView).toHaveBeenCalledWith('installers_docs')
	})

	it('shows the count of each destination', () => {
		renderPage()

		expect(
			screen.getByRole('button', { name: 'Auxiliary tools 78' }),
		).toHaveTextContent('78')
		expect(
			screen.getByRole('button', { name: 'Installers & Docs 12' }),
		).toHaveTextContent('12')
	})

	it('previews the newest entries of each area', () => {
		renderPage(vi.fn(), {
			auxiliary: [
				previewEntry(
					app({
						id: 'upd',
						name: 'Adobe Updater',
						publisher: 'Adobe',
					}),
				),
			],
			hidden: [previewEntry(app({ id: 'old', name: 'Old launcher' }))],
			scenarios: [],
			installersDocs: [
				previewEntry(
					app({
						id: 'setup',
						name: 'setup.msi',
						artifactKind: 'installer',
					}),
				),
				previewEntry(
					app({
						id: 'manual',
						name: 'manual.pdf',
						artifactKind: 'documentation',
					}),
				),
			],
		})

		const artifacts = screen.getByRole('list', {
			name: 'Recently added to Installers & Docs',
		})
		expect(within(artifacts).getAllByRole('listitem')).toHaveLength(2)
		// The subtitle says only what the record actually carries.
		expect(artifacts).toHaveTextContent('Installer')
		expect(artifacts).toHaveTextContent('Documentation')
		expect(
			screen.getByRole('list', {
				name: 'Recently added to Auxiliary tools',
			}),
		).toHaveTextContent('Adobe')
		expect(
			screen.getByRole('list', { name: 'Recently added to Hidden' }),
		).toHaveTextContent('Old launcher')
	})

	it('shows the catalog first-seen date only when it is available', () => {
		const seenAt = new Date(2026, 7, 4, 12).getTime()
		renderPage(vi.fn(), {
			auxiliary: [
				previewEntry(app({ id: 'upd', name: 'Adobe Updater' }), seenAt),
			],
			hidden: [previewEntry(app({ id: 'old', name: 'Old launcher' }))],
			installersDocs: [],
			scenarios: [],
		})

		expect(
			screen.getByLabelText('First seen in catalog 04.08.2026'),
		).toBeInTheDocument()
		expect(
			within(
				screen.getByRole('list', { name: 'Recently added to Hidden' }),
			).queryByLabelText(/^First seen in catalog /),
		).not.toBeInTheDocument()
	})

	it('omits malformed catalog first-seen dates', () => {
		renderPage(vi.fn(), {
			auxiliary: [previewEntry(app({ id: 'zero', name: 'Zero' }), 0)],
			hidden: [
				previewEntry(
					app({ id: 'infinite', name: 'Infinite' }),
					Number.POSITIVE_INFINITY,
				),
			],
			scenarios: [],
			installersDocs: [
				previewEntry(
					app({ id: 'invalid', name: 'Invalid' }),
					Number.MAX_SAFE_INTEGER,
				),
			],
		})

		for (const label of ['Auxiliary tools', 'Hidden', 'Installers & Docs'])
			expect(
				within(
					screen.getByRole('list', {
						name: `Recently added to ${label}`,
					}),
				).queryByLabelText(/^First seen in catalog /),
			).not.toBeInTheDocument()
	})

	it('uses local calendar labels on previews and keeps their full first-seen date', () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		try {
			vi.setSystemTime(new Date(2026, 11, 5, 0, 10))
			renderPage(vi.fn(), {
				...emptyPreview,
				auxiliary: [
					previewEntry(
						app({ id: 'one', name: 'One' }),
						new Date(2026, 11, 5, 0, 5).getTime(),
					),
					previewEntry(
						app({ id: 'two', name: 'Two' }),
						new Date(2026, 11, 4, 23, 55).getTime(),
					),
				],
			})
			const today = screen.getByLabelText(
				'First seen in catalog 05.12.2026',
			)
			expect(today).toHaveTextContent('Today')
			expect(today).toHaveAttribute(
				'title',
				'First seen in catalog 05.12.2026',
			)
			expect(
				screen.getByLabelText('First seen in catalog 04.12.2026'),
			).toHaveTextContent('Yesterday')
		} finally {
			vi.useRealTimers()
		}
	})

	it('opens the scenarios page and previews the scenarios by name', async () => {
		const onSelectView = renderPage(vi.fn(), {
			...emptyPreview,
			scenarios: [
				{
					id: 'gaming',
					name: 'Gaming',
					launchCount: 3,
					closeCount: 2,
					createdAt: new Date(2026, 7, 4, 12).getTime(),
					lastRunAt: null,
				},
			],
		})

		const preview = screen.getByRole('list', {
			name: 'Recently added to Scenarios',
		})
		expect(preview).toHaveTextContent('Gaming')
		// What a scenario has instead of a publisher: the size of each of its two lists.
		expect(preview).toHaveTextContent('3 launch · 2 close')

		await userEvent.click(
			screen.getByRole('button', { name: 'Scenarios 2' }),
		)
		expect(onSelectView).toHaveBeenCalledWith('scenarios')
	})

	// The card is the second place a scenario can be started from, so the row runs it without
	// making the user open the scenarios page first.
	it('runs a scenario from its preview row', async () => {
		const onRun = vi.fn()
		renderPage(
			vi.fn(),
			{
				...emptyPreview,
				scenarios: [
					{
						id: 'gaming',
						name: 'Gaming',
						launchCount: 3,
						closeCount: 2,
						createdAt: null,
						lastRunAt: null,
					},
				],
			},
			runControl({ onRun }),
		)

		await userEvent.click(
			screen.getByRole('button', { name: 'Run Gaming' }),
		)

		expect(onRun).toHaveBeenCalledWith('gaming')
	})

	// A second click while apps are still starting would launch everything twice.
	it('blocks every preview scenario until the active run finishes', () => {
		renderPage(
			vi.fn(),
			{
				...emptyPreview,
				scenarios: [
					{
						id: 'gaming',
						name: 'Gaming',
						launchCount: 1,
						closeCount: 0,
						createdAt: null,
						lastRunAt: null,
					},
					{
						id: 'work',
						name: 'Work',
						launchCount: 1,
						closeCount: 0,
						createdAt: null,
						lastRunAt: null,
					},
				],
			},
			runControl({ runningId: 'gaming', isScenarioRunning: true }),
		)

		const run = screen.getByRole('button', { name: 'Run Gaming' })
		expect(run).toBeDisabled()
		expect(run).toHaveTextContent('Running…')
		expect(
			screen.getByRole('button', {
				name: 'Run Work unavailable while another scenario is running',
			}),
		).toBeDisabled()
	})

	it('does not render legacy scenario history', () => {
		render(
			<MorePage
				{...({
					auxiliaryCount: 0,
					hiddenCount: 0,
					installersDocsCount: 0,
					scenarioCount: 0,
					catalogDiagnostics: null,
					isRefreshing: false,
					preview: emptyPreview,
					scenarioRun: runControl(),
					onSelectView: vi.fn(),
					scenarioHistory: [
						{
							id: 'old-run',
							scenarioId: 'gaming',
							scenarioName: 'Gaming',
							startedAt: 1,
							finishedAt: 2,
							launched: 1,
							closed: 0,
							notRunning: 0,
							unavailable: 0,
							blocked: 0,
							failed: 0,
							cancelled: false,
						},
					],
				} as unknown as MorePageProps)}
			/>,
		)

		expect(
			screen.queryByRole('heading', { name: 'Scenario history' }),
		).not.toBeInTheDocument()
	})

	// Only this card: the preview cuts the list off, and the rest of it is something to run.
	// The launcher itself lives at the app root now, so the card only asks for it.
	it('asks for the scenario launcher from the scenarios card', async () => {
		const onViewAll = vi.fn()
		renderPage(
			vi.fn(),
			{
				...emptyPreview,
				scenarios: [
					{
						id: 'gaming',
						name: 'Gaming',
						launchCount: 1,
						closeCount: 0,
						createdAt: null,
						lastRunAt: null,
					},
				],
			},
			runControl({ onViewAll }),
		)

		expect(
			screen.getAllByRole('button', { name: /^View all/ }),
		).toHaveLength(1)
		await userEvent.click(screen.getByRole('button', { name: /^View all/ }))

		expect(onViewAll).toHaveBeenCalledOnce()
		expect(screen.queryByRole('dialog')).toBeNull()
	})

	// A row that opens a dialog listing the same scenarios already on the card is a dead click,
	// and it costs the card a slot it could have spent on a scenario.
	it('drops the view-all row when the card already shows every scenario', () => {
		renderPage(vi.fn(), {
			...emptyPreview,
			scenarios: [
				{
					id: 'gaming',
					name: 'Gaming',
					launchCount: 1,
					closeCount: 0,
					createdAt: null,
					lastRunAt: null,
				},
				{
					id: 'work',
					name: 'Work',
					launchCount: 2,
					closeCount: 1,
					createdAt: null,
					lastRunAt: null,
				},
			],
		})

		expect(screen.queryByRole('button', { name: /^View all/ })).toBeNull()
	})

	it('omits the preview list for an empty area', () => {
		renderPage()

		expect(screen.queryAllByRole('list')).toEqual([])
	})

	it('keeps a short Recently added list below the catalog views', () => {
		render(
			<MorePage
				auxiliaryCount={0}
				hiddenCount={0}
				installersDocsCount={0}
				scenarioCount={0}
				catalogDiagnostics={null}
				isRefreshing={false}
				recentApps={[
					previewEntry(app({ id: 'new', name: 'New tool' })),
				]}
				preview={emptyPreview}
				scenarioRun={runControl()}
				onSelectView={vi.fn()}
			/>,
		)

		const recent = screen
			.getByRole('heading', { name: 'Recently added' })
			.closest('section')!
		expect(recent.querySelector('button')).toBeNull()
		expect(within(recent).getByText('New tool')).toBeInTheDocument()
		const installers = screen.getByRole('button', {
			name: 'Installers & Docs 0',
		})
		expect(installers.compareDocumentPosition(recent)).toBe(
			Node.DOCUMENT_POSITION_FOLLOWING,
		)
	})

	it('previews five recent entries and toggles the full list from the keyboard', async () => {
		const recentApps = Array.from({ length: 7 }, (_, index) =>
			previewEntry(
				app({ id: `recent${index}`, name: `Tool ${index + 1}` }),
			),
		)
		renderPage(vi.fn(), emptyPreview, runControl(), {
			recentApps,
			catalogDiagnostics: null,
			isRefreshing: false,
		})
		const recent = within(
			screen.getByRole('region', { name: 'Recently added' }),
		)
		const toggle = recent.getByRole('button', { name: 'Show all 7' })
		expect(recent.getAllByRole('listitem')).toHaveLength(5)
		expect(toggle).toHaveAttribute('aria-expanded', 'false')
		toggle.focus()
		await userEvent.keyboard('{Enter}')
		expect(recent.getAllByRole('listitem')).toHaveLength(7)
		expect(toggle).toHaveAccessibleName('Show fewer')
		expect(toggle).toHaveAttribute('aria-expanded', 'true')
		await userEvent.keyboard(' ')
		expect(recent.getAllByRole('listitem')).toHaveLength(5)
		expect(toggle).toHaveFocus()
	})

	it('stays usable when a destination is empty', async () => {
		const onSelectView = vi.fn()
		render(
			<MorePage
				auxiliaryCount={0}
				hiddenCount={0}
				installersDocsCount={0}
				scenarioCount={0}
				catalogDiagnostics={null}
				isRefreshing={false}
				preview={emptyPreview}
				scenarioRun={runControl()}
				onSelectView={onSelectView}
			/>,
		)

		await userEvent.click(screen.getByRole('button', { name: 'Hidden 0' }))
		expect(onSelectView).toHaveBeenCalledWith('hidden')
	})
})
