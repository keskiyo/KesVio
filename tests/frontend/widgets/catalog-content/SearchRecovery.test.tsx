import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { SearchRecovery } from '../../../../src/widgets/catalog-content/ui/AppGrid/SearchRecovery'
import { AppClientError } from '../../../../src/shared/api/tauri/errors'

it('does not claim old scans with no source details had no problems', async () => {
	render(
		<SearchRecovery
			activeView="all"
			searchScopeCounts={{
				all: 0,
				auxiliary: 0,
				hidden: 0,
				installersDocs: 0,
			}}
			onSelectView={vi.fn()}
			diagnostics={{
				completedAt: 1,
				durationMs: 1,
				mode: 'refresh',
				totalApps: 0,
				sourceCounts: {},
				added: 0,
				updated: 0,
				removed: 0,
			}}
		/>,
	)
	await userEvent.click(screen.getByText('Find missing app'))
	expect(
		screen.getByText('Source status is unavailable for the last scan.'),
	).toBeInTheDocument()
})

it('distinguishes a scan in progress from problems in the last scan', async () => {
	const base = {
		activeView: 'all' as const,
		searchScopeCounts: {
			all: 0,
			auxiliary: 0,
			hidden: 0,
			installersDocs: 0,
		},
		onSelectView: vi.fn(),
	}
	const { rerender } = render(<SearchRecovery {...base} isRefreshing />)
	await userEvent.click(screen.getByText('Find missing app'))
	expect(
		screen.getByText('A catalog scan is in progress.'),
	).toBeInTheDocument()
	rerender(
		<SearchRecovery
			{...base}
			diagnostics={{
				completedAt: 1,
				durationMs: 1,
				mode: 'refresh',
				totalApps: 0,
				sourceCounts: {},
				added: 0,
				updated: 0,
				removed: 0,
				unreachableFolders: 1,
			}}
		/>,
	)
	expect(
		screen.getByText('The last scan needs attention.'),
	).toBeInTheDocument()
})

it('allows a new check after cancellation and reports unverified sources', async () => {
	const onCheckMissingApp = vi
		.fn()
		.mockRejectedValueOnce(
			new AppClientError('SCAN_CANCELLED', 'Cancelled'),
		)
		.mockResolvedValueOnce(null)
	const user = userEvent.setup()
	render(
		<SearchRecovery
			activeView="all"
			searchScopeCounts={{
				all: 0,
				auxiliary: 0,
				hidden: 0,
				installersDocs: 0,
			}}
			onSelectView={vi.fn()}
			onCheckMissingApp={onCheckMissingApp}
		/>,
	)

	await user.click(screen.getByText('Find missing app'))
	const check = screen.getByRole('button', { name: 'Check now' })
	await user.click(check)
	expect(
		await screen.findByText('Catalog check cancelled.'),
	).toBeInTheDocument()
	expect(check).toBeEnabled()
	await user.click(check)
	expect(
		await screen.findByText(
			'No matches yet. Source status is unavailable.',
		),
	).toBeInTheDocument()
	expect(onCheckMissingApp).toHaveBeenCalledTimes(2)
})

it('points to Catalog Health after a check with incomplete sources', async () => {
	render(
		<SearchRecovery
			activeView="all"
			searchScopeCounts={{
				all: 0,
				auxiliary: 0,
				hidden: 0,
				installersDocs: 0,
			}}
			onSelectView={vi.fn()}
			onCheckMissingApp={vi.fn().mockResolvedValue({
				completedAt: 1,
				durationMs: 1,
				mode: 'refresh',
				totalApps: 0,
				sourceCounts: {},
				added: 0,
				updated: 0,
				removed: 0,
				unreachableFolders: 1,
			})}
		/>,
	)
	await userEvent.click(screen.getByText('Find missing app'))
	await userEvent.click(screen.getByRole('button', { name: 'Check now' }))
	expect(
		await screen.findByText(
			'No matches yet. Some sources need attention in Catalog Health.',
		),
	).toBeInTheDocument()
	expect(
		screen.getByRole('button', { name: 'Open Catalog Health' }),
	).toBeVisible()
})
