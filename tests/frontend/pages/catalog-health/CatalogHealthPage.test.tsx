import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
	CatalogHealthPage,
	type CatalogHealthPageProps,
} from '../../../../src/pages/catalog-health'
import type {
	CatalogDiagnostics,
	SourceHealth,
} from '../../../../src/entities/app'

function health(overrides: Partial<SourceHealth> = {}): SourceHealth {
	return {
		key: 'start-menu',
		state: 'fresh',
		lastAttemptAt: 1_700_000_100,
		lastSuccessAt: 1_700_000_100,
		consecutiveFailures: 0,
		lastDurationMs: 12,
		lastError: null,
		recordCount: 40,
		...overrides,
	}
}

const healthy = [
	health({ key: 'registry' }),
	health({ key: 'start-menu' }),
	health({ key: 'portable', recordCount: 0 }),
]

function diagnostics(
	overrides: Partial<CatalogDiagnostics> = {},
): CatalogDiagnostics {
	return {
		completedAt: 1_700_000_100,
		durationMs: 1420,
		mode: 'refresh',
		totalApps: 184,
		sourceCounts: { registry: 9, 'start-menu': 175 },
		added: 3,
		removed: 1,
		updated: 2,
		sources: healthy,
		...overrides,
	}
}

function renderPage(overrides: Partial<CatalogHealthPageProps> = {}) {
	const props: CatalogHealthPageProps = {
		diagnostics: diagnostics(),
		isRefreshing: false,
		onRefresh: vi.fn().mockResolvedValue(undefined),
		onPreviewDiagnostics: vi
			.fn()
			.mockResolvedValue('<diagnostics redacted="true" />'),
		onExportDiagnostics: vi.fn().mockResolvedValue(true),

		...overrides,
	}
	const view = render(<CatalogHealthPage {...props} />)
	return { ...view, props }
}

describe('CatalogHealthPage', () => {
	it('does not claim unchecked sources are up to date when a folder is unreachable', () => {
		renderPage({
			diagnostics: diagnostics({
				sources: [health({ state: 'unknown' })],
				unreachableFolders: 1,
			}),
		})
		expect(
			screen
				.getByRole('heading', { name: 'Catalog needs attention' })
				.closest('section'),
		).toHaveTextContent('Status unavailable')
		expect(screen.queryByText(/all up to date/i)).not.toBeInTheDocument()
	})
	it.each([
		['old scan without source details', []],
		['source never scanned', [health({ state: 'never_run' })]],
		['source with unknown status', [health({ state: 'unknown' })]],
	])('does not report healthy sources for %s', (_label, sources) => {
		renderPage({ diagnostics: diagnostics({ sources }) })
		expect(
			screen.getByRole('heading', { name: 'Source status unavailable' }),
		).toBeInTheDocument()
		expect(
			screen.queryByText(
				'Every catalog source answered on the last scan.',
			),
		).not.toBeInTheDocument()
		expect(screen.queryByText(/all up to date/i)).not.toBeInTheDocument()
	})
	it('shows the diagnostics title without a catalog count', () => {
		renderPage()
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
		const header = screen
			.getByRole('heading', { name: 'Catalog Health' })
			.closest('header')!
		expect(header).not.toHaveTextContent(/\d/)
	})

	it('asks for a refresh when there is no scan data yet', () => {
		renderPage({ diagnostics: null })

		expect(
			screen.getByRole('heading', { name: 'No scan data yet' }),
		).toBeInTheDocument()
		expect(
			screen.getByText('Refresh the catalog to check its sources.'),
		).toBeInTheDocument()
		expect(screen.getByText('No scan diagnostics yet.')).toBeInTheDocument()
		expect(screen.queryByText('Applications')).not.toBeInTheDocument()
		expect(
			screen
				.getByRole('heading', { name: 'No scan data yet' })
				.closest('section')!
				.querySelector('dl'),
		).toBeNull()
		expect(
			screen.queryByRole('button', {
				name: /^Source details/,
			}),
		).not.toBeInTheDocument()
	})

	it('reads a healthy catalog from the last diagnostics only', () => {
		renderPage()

		expect(
			screen.getByRole('heading', { name: 'Everything looks good' }),
		).toBeInTheDocument()
		expect(screen.getAllByRole('status')[0]).toHaveTextContent(
			'Every catalog source answered on the last scan.',
		)
		const summary = screen
			.getByRole('heading', { name: 'Everything looks good' })
			.closest('section')!
		expect(summary).toHaveTextContent('Applications184')
		expect(summary).toHaveTextContent('Sources3 up to date')
		expect(summary).toHaveTextContent(/Last scan.+/)
		expect(summary).not.toHaveTextContent('Duration')
		expect(summary).not.toHaveTextContent('Changes')
		const lastScan = screen.getByRole('region', { name: 'Last scan' })
		expect(lastScan).not.toHaveTextContent('Applications')
		expect(
			screen.getByRole('button', { name: 'Source details (3 sources)' }),
		).toHaveAttribute('aria-expanded', 'false')
		const statuses = screen.getByRole('list', { name: 'Source status' })
		expect(within(statuses).getAllByRole('listitem')).toHaveLength(3)
		expect(statuses).toHaveTextContent('Installed programsUp to date')
	})

	it('shows when scan folders were unreachable even though every source answered', () => {
		renderPage({ diagnostics: diagnostics({ unreachableFolders: 1 }) })
		expect(
			screen.getByRole('heading', { name: 'Catalog needs attention' }),
		).toBeInTheDocument()
		expect(screen.getAllByRole('status')[0]).toHaveTextContent(
			'1 scan folder could not be reached.',
		)
	})

	// A source that could not answer is the one fact the page exists to show: it is named in
	// the summary and the table opens on its own instead of hiding behind a disclosure.
	it('names the sources that need attention and opens the details', () => {
		renderPage({
			diagnostics: diagnostics({
				sources: [
					...healthy,
					health({
						key: 'steam',
						state: 'failed_without_snapshot',
						lastError: 'provider_failed',
						lastSuccessAt: null,
						recordCount: 0,
					}),
					health({
						key: 'start-apps',
						state: 'stale',
						lastError: 'timed_out',
					}),
				],
			}),
		})

		expect(
			screen.getByRole('heading', { name: 'Catalog needs attention' }),
		).toBeInTheDocument()
		expect(screen.getAllByRole('status')[0]).toHaveTextContent(
			'2 of 5 sources need attention.',
		)
		expect(
			screen
				.getByRole('heading', { name: 'Catalog needs attention' })
				.closest('section'),
		).toHaveTextContent('Sources2 of 5 need attention')
		expect(screen.getAllByRole('status')[1]).toHaveTextContent(
			'2 of 5 sources need attention',
		)
		const statuses = screen.getByRole('list', { name: 'Source status' })
		const flagged = within(statuses)
			.getAllByRole('listitem')
			.filter(item => item.hasAttribute('data-attention'))
		expect(flagged.map(item => item.textContent)).toEqual([
			'SteamFailed',
			'Start appsUnavailable',
		])
		expect(
			screen.getByRole('button', {
				name: 'Source details (2 need attention)',
			}),
		).toHaveAttribute('aria-expanded', 'true')
		const table = screen.getByRole('table', {
			name: 'Application source health',
		})
		const attentionStatus = within(table).getByText('Unavailable')
		expect(attentionStatus).toHaveClass('text-(--category-amber)')
		expect(attentionStatus.className).not.toContain('${ATTENTION_TEXT}')
		const steam = within(table).getByRole('row', { name: /Steam/ })
		expect(steam).toHaveTextContent('Failed')
		expect(steam).toHaveTextContent('Never')
		expect(steam).toHaveTextContent('Did not answer; nothing to show yet')
	})

	it('runs the ordinary refresh once and blocks it while a scan runs', async () => {
		const { props, rerender } = renderPage()

		await userEvent.click(
			screen.getByRole('button', { name: 'Refresh catalog' }),
		)
		expect(props.onRefresh).toHaveBeenCalledTimes(1)
		expect(
			screen.getAllByRole('button', { name: 'Refresh catalog' }),
		).toHaveLength(1)

		rerender(<CatalogHealthPage {...props} isRefreshing />)

		expect(
			screen.getByRole('button', { name: 'Refreshing…' }),
		).toBeDisabled()
		expect(
			screen.getByRole('heading', { name: 'Refreshing catalog…' }),
		).toBeInTheDocument()
		const summary = screen
			.getByRole('heading', { name: 'Refreshing catalog…' })
			.closest('section')!
		expect(summary).toHaveTextContent('Applications184')
		expect(summary).toHaveTextContent('Sources3 scanning…')
		expect(summary).toHaveTextContent(/Last scan.+/)
		expect(screen.getAllByRole('status')[1]).toHaveTextContent(
			'Scanning 3 sources…',
		)
	})

	it('shows the last scan in plain numbers and keeps the technical facts folded', async () => {
		renderPage({
			diagnostics: diagnostics({
				visibilityCounts: { primary: 150, auxiliary: 34 },
				unreachableFolders: 2,
				targetAvailability: {
					byReason: {
						'target.present': 10,
						'target.unverifiable.access_denied': 2,
					},
					keptByNewRule: 2,
				},
			}),
		})

		const lastScan = screen.getByRole('region', { name: 'Last scan' })
		expect(lastScan).not.toHaveTextContent('Applications')
		expect(lastScan).toHaveTextContent('Added3')
		expect(lastScan).toHaveTextContent('Updated2')
		expect(lastScan).toHaveTextContent('Removed1')
		expect(lastScan).toHaveTextContent('Duration1.4 s')
		expect(lastScan).toHaveTextContent(/Completed /)

		const details = screen.getByRole('button', {
			name: 'Technical details',
		})
		expect(details).toHaveAttribute('aria-expanded', 'false')
		expect(screen.queryByText('Mode: refresh')).not.toBeInTheDocument()

		await userEvent.click(details)
		expect(details).toHaveAttribute('aria-expanded', 'true')
		expect(screen.getByText('Mode: refresh')).toBeInTheDocument()
		expect(
			screen.getByText('registry: 9 · start-menu: 175'),
		).toBeInTheDocument()
		expect(
			screen.getByText('primary: 150 · auxiliary: 34'),
		).toBeInTheDocument()
		expect(screen.getByText('Unreachable folders: 2')).toBeInTheDocument()
		expect(screen.getByText('Verified on disk')).toBeInTheDocument()
		expect(
			screen.getByText('Not checked — access denied'),
		).toBeInTheDocument()
		expect(
			screen.getByText(/Kept by the current rule: 2/),
		).toBeInTheDocument()

		await userEvent.click(details)
		fireEvent.transitionEnd(
			screen.getByText('Mode: refresh').closest('#last-scan-details')!,
			{ propertyName: 'grid-template-rows' },
		)
		expect(screen.queryByText('Mode: refresh')).not.toBeInTheDocument()
	})

	it('shows no launch-target panel when the cache predates the diff', async () => {
		renderPage()

		await userEvent.click(
			screen.getByRole('button', { name: 'Technical details' }),
		)

		expect(
			screen.queryByText('Launch target check'),
		).not.toBeInTheDocument()
	})

	it('keeps the concise summary and scan values readable', () => {
		renderPage({
			diagnostics: diagnostics({
				sources: [
					...healthy,
					health({
						key: 'steam',
						state: 'stale',
						lastError: 'timed_out',
					}),
				],
			}),
		})

		const hero = screen
			.getByRole('heading', { name: 'Catalog needs attention' })
			.closest('section')!
		const values = [...hero.querySelectorAll('dd')]
		expect(values).toHaveLength(3)
		for (const value of values) {
			expect(value.className).not.toMatch(/\btruncate\b/)
			expect(value.className).toMatch(/\bbreak-words\b/)
		}
		const lastScan = screen.getByRole('region', { name: 'Last scan' })
		const scanValues = [...lastScan.querySelectorAll('dd')]
		expect(scanValues).toHaveLength(4)
		for (const value of scanValues)
			expect(value.className).toMatch(/\bbreak-words\b/)
	})

	it('keeps sub-second durations in milliseconds', () => {
		renderPage({ diagnostics: diagnostics({ durationMs: 640 }) })

		expect(
			screen.getByRole('region', { name: 'Last scan' }),
		).toHaveTextContent('Duration640 ms')
	})

	// A scrollable block of text is only reachable by keyboard when it takes focus, and a screen
	// reader only announces its name when it is a landmark, not a bare `<pre>`.
	it('exposes the redacted preview as a named, focusable region', async () => {
		const { props } = renderPage()

		await userEvent.click(
			screen.getByRole('button', { name: 'Preview redacted log' }),
		)

		expect(props.onPreviewDiagnostics).toHaveBeenCalledOnce()
		const preview = await screen.findByRole('region', {
			name: 'Redacted diagnostics preview',
		})
		expect(preview).toHaveTextContent('<diagnostics redacted="true" />')
		expect(preview).toHaveAttribute('tabindex', '0')
	})

	it('reports a failed preview without the underlying error', async () => {
		renderPage({
			onPreviewDiagnostics: vi
				.fn()
				.mockRejectedValue(new Error('C:\\Users\\Example\\denied')),
		})

		await userEvent.click(
			screen.getByRole('button', { name: 'Preview redacted log' }),
		)

		const alert = await screen.findByRole('alert')
		expect(alert).toHaveTextContent(
			'Could not load the diagnostics preview.',
		)
		expect(alert.textContent).not.toContain('Example')
	})

	it('reports a saved log and re-enables the export', async () => {
		const { props } = renderPage()

		await userEvent.click(
			screen.getByRole('button', { name: 'Export log as XML' }),
		)

		expect(props.onExportDiagnostics).toHaveBeenCalledOnce()
		expect(
			await screen.findByText('Diagnostics log exported.'),
		).toBeVisible()
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Export log as XML' }),
			).toBeEnabled(),
		)
	})

	it('says nothing when the save dialog is dismissed', async () => {
		const { props } = renderPage({
			onExportDiagnostics: vi.fn().mockResolvedValue(false),
		})

		await userEvent.click(
			screen.getByRole('button', { name: 'Export log as XML' }),
		)

		await waitFor(() =>
			expect(props.onExportDiagnostics).toHaveBeenCalledOnce(),
		)
		expect(
			screen.queryByText('Diagnostics log exported.'),
		).not.toBeInTheDocument()
		expect(
			screen.queryByText('Could not save the diagnostics log.'),
		).not.toBeInTheDocument()
	})

	it('keeps a failed export recoverable and shows a safe message', async () => {
		renderPage({
			onExportDiagnostics: vi
				.fn()
				.mockRejectedValue(new Error('C:\\Users\\Example\\denied')),
		})

		await userEvent.click(
			screen.getByRole('button', { name: 'Export log as XML' }),
		)

		const message = await screen.findByText(
			'Could not save the diagnostics log.',
		)
		expect(message.textContent).not.toContain('Example')
		expect(
			screen.getByRole('button', { name: 'Export log as XML' }),
		).toBeEnabled()
	})
})

it('shows named catalog changes without claiming installation', () => {
	renderPage({
		lastScanChanges: {
			added: ['New app'],
			updated: ['Changed app'],
			removed: ['Old app'],
			truncated: false,
		},
	})
	const changes = screen.getByRole('region', { name: 'Scan changes' })
	expect(within(changes).getByText('New app')).toBeInTheDocument()
	expect(within(changes).getByText('Changed app')).toBeInTheDocument()
	expect(within(changes).getByText('Old app')).toBeInTheDocument()
	expect(changes).not.toHaveTextContent(/installed/i)
})

it('opens the exact current app from a scan change and leaves missing entries as text', async () => {
	const onOpenChangedApp = vi.fn()
	const onRevealChangedApp = vi.fn()
	renderPage({
		lastScanChanges: {
			added: ['Same name', 'Gone'],
			updated: [],
			removed: ['Removed'],
			addedIds: ['exact-id', 'gone-id'],
			truncated: false,
		},
		availableChangeIds: ['exact-id'],
		onOpenChangedApp,
		onRevealChangedApp,
	})
	await userEvent.click(
		screen.getByRole('button', { name: 'Open information for Same name' }),
	)
	expect(onOpenChangedApp).toHaveBeenCalledWith('exact-id')
	await userEvent.click(
		screen.getByRole('button', { name: 'Show in catalog: Same name' }),
	)
	expect(onRevealChangedApp).toHaveBeenCalledWith('exact-id')
	expect(
		screen.queryByRole('button', { name: /Gone|Removed/ }),
	).not.toBeInTheDocument()
})

it('explains unavailable and empty scan changes', () => {
	const { rerender, props } = renderPage({ lastScanChanges: null })
	expect(
		screen.getByText(/Changes are unavailable for this scan/),
	).toBeInTheDocument()
	rerender(
		<CatalogHealthPage
			{...props}
			lastScanChanges={{
				added: [],
				updated: [],
				removed: [],
				truncated: false,
			}}
		/>,
	)
	expect(
		screen.getByText('No catalog changes in this scan.'),
	).toBeInTheDocument()
})

it('automatically reveals new attention unless source details were deliberately collapsed', async () => {
	const { props, rerender } = renderPage()
	expect(
		screen.getByRole('button', { name: 'Source details (3 sources)' }),
	).toHaveAttribute('aria-expanded', 'false')
	const degraded = diagnostics({
		sources: [
			...healthy,
			health({
				key: 'steam',
				state: 'failed_without_snapshot',
				lastError: 'provider_failed',
			}),
		],
	})
	rerender(<CatalogHealthPage {...props} diagnostics={degraded} />)
	const details = screen.getByRole('button', {
		name: 'Source details (1 needs attention)',
	})
	expect(details).toHaveAttribute('aria-expanded', 'true')
	await userEvent.click(details)
	expect(details).toHaveAttribute('aria-expanded', 'false')
	rerender(<CatalogHealthPage {...props} />)
	rerender(<CatalogHealthPage {...props} diagnostics={degraded} />)
	expect(
		screen.getByRole('button', {
			name: 'Source details (1 needs attention)',
		}),
	).toHaveAttribute('aria-expanded', 'false')
})

it('previews five changes and opens all listed records without mixing duplicate names or stale IDs', async () => {
	const names = Array.from({ length: 100 }, (_, index) =>
		index === 99 ? 'Duplicate' : index === 0 ? 'Duplicate' : `App ${index}`,
	)
	const ids = names.map((_, index) => `app-${index}`)
	const open = vi.fn()
	const reveal = vi.fn()
	renderPage({
		lastScanChanges: {
			added: names,
			updated: [],
			removed: ['Removed'],
			addedIds: ids,
			truncated: true,
		},
		availableChangeIds: [ids[0], ids[99]],
		onOpenChangedApp: open,
		onRevealChangedApp: reveal,
	})
	const changes = screen.getByRole('region', { name: 'Scan changes' })
	expect(
		within(changes).getByRole('heading', { name: 'Added (100 listed)' }),
	).toBeInTheDocument()
	expect(
		within(changes).getByText('Only the first 100 changes are shown.'),
	).toBeVisible()
	expect(within(changes).queryByText('App 98')).not.toBeInTheDocument()
	const expand = within(changes).getByRole('button', {
		name: 'Show all 100 added changes',
	})
	await userEvent.click(expand)
	const duplicates = within(changes).getAllByRole('button', {
		name: 'Open information for Duplicate',
	})
	expect(duplicates).toHaveLength(2)
	await userEvent.click(duplicates[1])
	expect(open).toHaveBeenLastCalledWith(ids[99])
	await userEvent.click(
		within(changes).getAllByRole('button', {
			name: 'Show in catalog: Duplicate',
		})[0],
	)
	expect(reveal).toHaveBeenLastCalledWith(ids[0])
	expect(
		within(changes).queryByRole('button', {
			name: 'Open information for App 98',
		}),
	).not.toBeInTheDocument()
	expect(
		within(changes).queryByRole('button', { name: /Removed/ }),
	).not.toBeInTheDocument()
	await userEvent.click(
		within(changes).getByRole('button', {
			name: 'Show fewer added changes',
		}),
	)
	expect(within(changes).queryByText('App 98')).not.toBeInTheDocument()
})

it('announces preview progress and completion without stealing moved focus', async () => {
	let resolve: (text: string) => void = () => {}
	renderPage({
		onPreviewDiagnostics: vi.fn(
			() =>
				new Promise<string>(done => {
					resolve = done
				}),
		),
	})
	const log = screen.getByRole('region', { name: 'Diagnostics log' })
	await userEvent.click(
		within(log).getByRole('button', { name: 'Preview redacted log' }),
	)
	expect(within(log).getByRole('status')).toHaveTextContent('Loading preview')
	expect(
		within(log).getByRole('button', { name: /Loading preview/ }),
	).toHaveAttribute('aria-busy', 'true')
	const exportButton = within(log).getByRole('button', {
		name: 'Export log as XML',
	})
	exportButton.focus()
	resolve('<redacted />')
	await waitFor(() =>
		expect(within(log).getByRole('status')).toHaveTextContent(
			'Preview ready',
		),
	)
	expect(exportButton).toHaveFocus()
	expect(
		within(log).getByRole('region', {
			name: 'Redacted diagnostics preview',
		}),
	).toHaveTextContent('<redacted />')
})

it('keeps auto-open source details visible through a retry that still fails', () => {
	const degraded = diagnostics({
		sources: [
			...healthy,
			health({
				key: 'steam',
				state: 'failed_without_snapshot',
				lastError: 'provider_failed',
			}),
		],
	})
	const { props, rerender } = renderPage({ diagnostics: degraded })
	expect(
		screen.getByRole('button', {
			name: 'Source details (1 needs attention)',
		}),
	).toHaveAttribute('aria-expanded', 'true')
	rerender(<CatalogHealthPage {...props} isRefreshing />)
	expect(
		screen.getByRole('button', { name: 'Source details (4 sources)' }),
	).toHaveAttribute('aria-expanded', 'true')
	rerender(<CatalogHealthPage {...props} />)
	expect(
		screen.getByRole('button', {
			name: 'Source details (1 needs attention)',
		}),
	).toHaveAttribute('aria-expanded', 'true')
})

it('keeps focus in scan changes when a background update removes the focused disclosure', async () => {
	const added = Array.from({ length: 6 }, (_, i) => `App ${i}`)
	const { props, rerender } = renderPage({
		lastScanChanges: { added, updated: [], removed: [], truncated: false },
	})
	const changes = screen.getByRole('region', { name: 'Scan changes' })
	const toggle = within(changes).getByRole('button', {
		name: 'Show all 6 added changes',
	})
	toggle.focus()
	rerender(
		<CatalogHealthPage
			{...props}
			lastScanChanges={{
				added: added.slice(0, 5),
				updated: [],
				removed: [],
				truncated: false,
			}}
		/>,
	)
	await waitFor(() =>
		expect(
			within(changes).getByRole('heading', { name: 'Added (5 listed)' }),
		).toHaveFocus(),
	)
})
