import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { HiddenGrid } from '../../../../src/widgets/catalog-content/ui/HiddenGrid'
import type { AppInfo } from '../../../../src/entities/app'
import type {
	AppCategory,
	CategoryDefinition,
} from '../../../../src/entities/category'

vi.mock('../../../../src/features/launch-app/model/useIsLaunching', () => ({
	useIsLaunching: () => false,
}))

const utilities: CategoryDefinition = {
	id: 'utilities',
	label: 'Utilities',
	builtIn: true,
}

function hidden(
	id: string,
	name: string,
	extra: Partial<AppInfo> = {},
): AppInfo {
	return {
		id,
		name,
		path: `C:\\Tools\\${id}.exe`,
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
		...extra,
	}
}

function props(apps: AppInfo[]) {
	return {
		apps,
		hasQuery: false,
		favoriteAppIds: [],
		categories: [utilities],
		categoryOrder: ['utilities'] as AppCategory[],

		onToggleFavorite: vi.fn(),
		onLaunch: vi.fn().mockResolvedValue(undefined),
		onMoveApp: vi.fn(),
		onInfo: vi.fn(),
		onManageInWindows: vi.fn(),
		fileActions: { openFolder: vi.fn(), copyPath: vi.fn() },
		onHide: vi.fn(),
		onRestore: vi.fn(),
		onRestoreAll: vi.fn(),
		onDemote: vi.fn(),
	}
}

describe('HiddenGrid', () => {
	it('describes the next 48 records rather than promising every hidden record', async () => {
		const apps = Array.from({ length: 200 }, (_, index) =>
			hidden(`item-${index}`, `Item ${index}`),
		)
		render(<HiddenGrid {...props(apps)} />)
		expect(screen.getAllByRole('article')).toHaveLength(48)
		await userEvent.click(
			screen.getByRole('button', { name: 'Show 48 more' }),
		)
		expect(screen.getAllByRole('article')).toHaveLength(96)
		await userEvent.click(
			screen.getByRole('button', { name: 'Show 48 more' }),
		)
		expect(screen.getAllByRole('article')).toHaveLength(144)
		await userEvent.click(
			screen.getByRole('button', { name: 'Show 48 more' }),
		)
		expect(screen.getAllByRole('article')).toHaveLength(192)
		await userEvent.click(
			screen.getByRole('button', { name: 'Show 8 more' }),
		)
		expect(screen.getAllByRole('article')).toHaveLength(200)
		expect(
			screen.queryByRole('button', { name: /Show .* more/ }),
		).toBeNull()
	})
	it('calls a saved-filter subset matches even without a text query', async () => {
		const view = props([hidden('a', 'Alpha'), hidden('b', 'Beta')])
		const { rerender } = render(<HiddenGrid {...view} hasSavedFilter />)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Restore matches (2) to catalog',
			}),
		)
		const dialog = screen.getByRole('alertdialog')
		expect(dialog).toHaveTextContent('Restore 2 matching apps?')
		rerender(
			<HiddenGrid
				{...view}
				apps={[hidden('b', 'Beta'), hidden('c', 'Charlie')]}
			/>,
		)
		expect(dialog).toHaveTextContent('Restore 1 matching app?')
		expect(dialog).not.toHaveTextContent('Charlie')
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Restore matches' }),
		)
		expect(view.onRestoreAll).toHaveBeenCalledExactlyOnceWith(['b'])
	})
	it('places the bulk restore action in the heading with the exact current scope', () => {
		const view = props([hidden('a', 'Alpha'), hidden('b', 'Beta')])
		const { rerender } = render(<HiddenGrid {...view} />)
		const heading = screen.getByRole('heading', { name: 'Hidden' })
		const header = heading.closest('header') as HTMLElement
		expect(
			within(header).getByText(
				'Applications removed from your main catalog.',
			),
		).toHaveClass('mt-0')
		expect(
			within(header).getByRole('button', {
				name: 'Restore all 2 apps to catalog',
			}),
		).toBeVisible()
		expect(
			within(header).getByRole('button', {
				name: 'Restore all 2 apps to catalog',
			}),
		).toHaveAttribute('title', 'Restore all 2 apps to catalog')
		rerender(<HiddenGrid {...view} hasQuery />)
		expect(
			within(header).getByRole('button', {
				name: 'Restore matches (2) to catalog',
			}),
		).toBeVisible()
		expect(
			within(header).getByRole('button', {
				name: 'Restore matches (2) to catalog',
			}),
		).toHaveAttribute('title', 'Restore matches (2) to catalog')
	})
	it('restores all confirmed matches beyond the first visible batch', async () => {
		const apps = Array.from({ length: 60 }, (_, i) =>
			hidden(
				String(i).padStart(3, '0'),
				`Match ${String(i).padStart(3, '0')}`,
			),
		)
		const view = props(apps)
		render(<HiddenGrid {...view} hasQuery />)
		expect(screen.getAllByRole('article')).toHaveLength(48)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Restore matches (60) to catalog',
			}),
		)
		await userEvent.click(
			within(screen.getByRole('alertdialog')).getByRole('button', {
				name: 'Restore matches',
			}),
		)
		expect(view.onRestoreAll).toHaveBeenCalledExactlyOnceWith(
			apps.map(app => app.id),
		)
	})
	it('reviews only matching apps and never includes new matches after confirmation opens', async () => {
		const view = props([hidden('a', 'Alpha'), hidden('b', 'Beta')])
		const { rerender } = render(<HiddenGrid {...view} hasQuery />)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Restore matches (2) to catalog',
			}),
		)
		const dialog = screen.getByRole('alertdialog')
		expect(dialog).toHaveTextContent('Restore 2 matching apps?')
		expect(dialog).toHaveTextContent('Alpha, Beta')
		rerender(
			<HiddenGrid
				{...view}
				hasQuery
				apps={[hidden('b', 'Beta'), hidden('c', 'Charlie')]}
			/>,
		)
		expect(dialog).not.toHaveTextContent('Charlie')
		expect(dialog).toHaveTextContent('Restore 1 matching app?')
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Restore matches' }),
		)
		expect(view.onRestoreAll).toHaveBeenCalledExactlyOnceWith(['b'])
	})

	it('does not restore anything if every reviewed match has disappeared', async () => {
		const view = props([hidden('a', 'Alpha'), hidden('b', 'Beta')])
		const { rerender } = render(<HiddenGrid {...view} hasQuery />)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Restore matches (2) to catalog',
			}),
		)
		rerender(
			<HiddenGrid {...view} hasQuery apps={[hidden('c', 'Charlie')]} />,
		)
		const dialog = screen.getByRole('alertdialog')
		expect(dialog).toHaveTextContent('No reviewed apps remain')
		expect(
			within(dialog).getByRole('button', { name: 'Restore matches' }),
		).toBeDisabled()
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Cancel' }),
		)
		expect(view.onRestoreAll).not.toHaveBeenCalled()
	})

	it('returns keyboard focus to the heading after restoring the final hidden app', async () => {
		const view = props([hidden('a', 'Alpha')])
		const { rerender } = render(<HiddenGrid {...view} />)
		view.onRestore.mockImplementation(() =>
			rerender(<HiddenGrid {...view} apps={[]} />),
		)
		screen.getByRole('button', { name: 'Restore Alpha to catalog' }).focus()
		await userEvent.keyboard('{Enter}')
		await waitFor(() =>
			expect(
				screen.getByRole('heading', { name: 'Hidden' }),
			).toHaveFocus(),
		)
	})

	it('returns keyboard focus when bulk restore removes all hidden apps', async () => {
		const view = props([hidden('a', 'Alpha'), hidden('b', 'Beta')])
		const { rerender } = render(<HiddenGrid {...view} />)
		view.onRestoreAll.mockImplementation(() =>
			rerender(<HiddenGrid {...view} apps={[]} />),
		)
		screen
			.getByRole('button', { name: 'Restore all 2 apps to catalog' })
			.focus()
		await userEvent.keyboard('{Enter}')
		within(screen.getByRole('alertdialog'))
			.getByRole('button', { name: 'Restore all' })
			.focus()
		await userEvent.keyboard('{Enter}')
		await waitFor(() =>
			expect(
				screen.getByRole('heading', { name: 'Hidden' }),
			).toHaveFocus(),
		)
	})
	it('keeps focus beside a restored row after revealing more than one batch', async () => {
		const apps = Array.from({ length: 100 }, (_, i) =>
			hidden(
				String(i).padStart(3, '0'),
				'Tool ' + String(i).padStart(3, '0'),
			),
		)
		function Harness() {
			const [remaining, setRemaining] = useState(apps)
			return (
				<HiddenGrid
					{...props(remaining)}
					onRestore={id =>
						setRemaining(previous =>
							previous.filter(app => app.id !== id),
						)
					}
				/>
			)
		}
		render(<Harness />)
		const more = screen.getByRole('button', { name: 'Show 48 more' })
		more.focus()
		await userEvent.keyboard('{Enter}')
		expect(screen.getAllByRole('article')).toHaveLength(96)
		const restore = screen.getByRole('button', {
			name: 'Restore Tool 070 to catalog',
		})
		restore.focus()
		await userEvent.keyboard('{Enter}')
		expect(
			screen.queryByRole('button', { name: 'Launch Tool 070' }),
		).not.toBeInTheDocument()
		expect(screen.getAllByRole('article')).toHaveLength(96)
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Launch Tool 071' }),
			).toHaveFocus(),
		)
	})

	it('mounts a bounded page, makes the next batch reachable and restores the entire catalog', async () => {
		const apps = Array.from({ length: 60 }, (_, i) =>
			hidden(
				String(i).padStart(3, '0'),
				'Tool ' + String(i).padStart(3, '0'),
			),
		)
		const hiddenProps = props(apps)
		render(<HiddenGrid {...hiddenProps} />)
		expect(screen.getAllByRole('article')).toHaveLength(48)
		expect(
			screen.getByRole('heading', { name: 'Hidden' }).closest('header'),
		).toHaveTextContent('60 apps')
		const more = screen.getByRole('button', { name: 'Show 12 more' })
		more.focus()
		await userEvent.keyboard('{Enter}')
		expect(screen.getAllByRole('article')).toHaveLength(60)
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Launch Tool 048' }),
			).toHaveFocus(),
		)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Restore all 60 apps to catalog',
			}),
		)
		await userEvent.click(
			within(screen.getByRole('alertdialog')).getByRole('button', {
				name: 'Restore all',
			}),
		)
		expect(hiddenProps.onRestoreAll).toHaveBeenCalledWith(
			apps.map(app => app.id),
		)
	})

	it('titles the view, counts what it shows and explains it', () => {
		render(
			<HiddenGrid
				{...props([hidden('a', 'Alpha'), hidden('z', 'Zeta')])}
			/>,
		)

		const view = screen.getByRole('region', { name: 'Hidden' })
		expect(
			within(view).getByRole('heading', { level: 1, name: 'Hidden' }),
		).toBeInTheDocument()
		expect(view).toHaveTextContent('2 apps')
		expect(view).toHaveTextContent(
			'Applications removed from your main catalog.',
		)
	})

	// Hidden shows the same AppRow cards as Auxiliary tools (a one-surface list was dropped on
	// 18 September 2026). Restoring is the reason the page exists, so the row carries it as a
	// visible action — in the same slot Auxiliary tools and Installers & Docs use — and the
	// menu no longer repeats it.
	it('shows hidden apps as the shared card grid and restores from the row', async () => {
		const hiddenProps = props([
			hidden('a', 'SQL Shell (psql)', {
				publisher: 'PostgreSQL Global Development Group',
			}),
			hidden('z', 'Xbox', {
				publisher: 'Microsoft Corporation',
				version: '2608.1001.17.0',
			}),
		])
		render(<HiddenGrid {...hiddenProps} />)

		const cards = screen.getAllByRole('article')
		expect(cards).toHaveLength(2)
		expect(cards[0]).toHaveClass('app-card-row')
		expect(cards[0]).toHaveTextContent(
			'PostgreSQL Global Development Group',
		)
		expect(cards[1]).toHaveTextContent(
			'Microsoft Corporation · 2608.1001.17.0',
		)
		expect(screen.queryByRole('list')).not.toBeInTheDocument()

		await userEvent.click(
			screen.getByRole('button', { name: 'Restore Xbox to catalog' }),
		)
		expect(hiddenProps.onRestore).toHaveBeenCalledWith('z')
	})

	it('shows no separator or placeholder when publisher and version are unknown', () => {
		render(<HiddenGrid {...props([hidden('a', 'Alpha')])} />)

		const row = screen.getByRole('article')
		expect(row).toHaveTextContent('Alpha')
		expect(row).not.toHaveTextContent('·')
		expect(row).not.toHaveTextContent('Unknown')
	})

	it('offers App info alone in the menu, nothing that hides, uninstalls or repeats Restore', async () => {
		const hiddenProps = props([hidden('a', 'Alpha')])
		render(<HiddenGrid {...hiddenProps} />)

		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Alpha' }),
		)

		const menu = screen.getByRole('menu', { name: 'Alpha actions' })
		expect(
			within(menu).getByRole('menuitem', { name: 'App info' }),
		).toBeInTheDocument()
		expect(
			within(menu).queryByRole('menuitem', {
				name: 'Restore to catalog',
			}),
		).not.toBeInTheDocument()
		expect(
			within(menu).queryByRole('menuitem', { name: /Hide/ }),
		).not.toBeInTheDocument()
		expect(
			within(menu).queryByRole('menuitem', { name: /Uninstall/ }),
		).not.toBeInTheDocument()
		expect(screen.getByRole('article')).toHaveAttribute('data-menu-open')

		await userEvent.click(
			within(menu).getByRole('menuitem', { name: 'App info' }),
		)
		expect(hiddenProps.onInfo).toHaveBeenCalledWith(hiddenProps.apps[0])
		expect(
			screen.getByRole('button', { name: 'Manage Alpha' }),
		).toHaveFocus()
	})

	it('launches a hidden app from its name', async () => {
		const hiddenProps = props([hidden('a', 'Alpha')])
		render(<HiddenGrid {...hiddenProps} />)

		await userEvent.click(
			screen.getByRole('button', { name: 'Launch Alpha' }),
		)
		expect(hiddenProps.onLaunch).toHaveBeenCalledWith(hiddenProps.apps[0])
	})

	it('keeps every control a sibling, never a button inside a button', () => {
		render(<HiddenGrid {...props([hidden('a', 'Alpha')])} />)

		for (const button of screen.getAllByRole('button'))
			expect(button.parentElement?.closest('button')).toBeNull()
	})

	it('shows an empty state while nothing is hidden', () => {
		render(<HiddenGrid {...props([])} />)

		expect(
			screen.getByRole('heading', { name: 'Nothing is hidden' }),
		).toBeVisible()
		expect(
			screen.getByText(
				'All applications are currently visible in your catalog.',
			),
		).toBeVisible()
		expect(
			screen.getByRole('region', { name: 'Hidden' }),
		).toHaveTextContent('0 apps')
		expect(screen.queryByRole('article')).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
	})

	it('tells a fruitless search apart from an empty view', () => {
		render(<HiddenGrid {...props([])} hasQuery />)

		expect(screen.getByText('No matching hidden apps')).toBeVisible()
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
	})

	// One click on Restore all used to empty the page at once; it asks first, in the same
	// confirmation dialog every other bulk or destructive action uses.
	it('restores every shown app at once after a confirmation, and offers it only for more than one', async () => {
		const hiddenProps = props([hidden('a', 'Alpha'), hidden('z', 'Zeta')])
		const { rerender } = render(<HiddenGrid {...hiddenProps} />)

		const restoreAll = () =>
			screen.getByRole('button', {
				name: 'Restore all 2 apps to catalog',
			})
		await userEvent.click(restoreAll())
		const dialog = screen.getByRole('alertdialog', {
			name: 'Restore all hidden apps',
		})
		expect(dialog).toHaveTextContent('Restore all 2 apps?')
		expect(
			within(dialog).getByRole('button', { name: 'Restore all' }),
		).toHaveClass('utility-accent-button')
		expect(dialog).toHaveTextContent('Alpha, Zeta')
		expect(hiddenProps.onRestoreAll).not.toHaveBeenCalled()

		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Cancel' }),
		)
		expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
		expect(hiddenProps.onRestoreAll).not.toHaveBeenCalled()

		await userEvent.click(restoreAll())
		await userEvent.click(
			within(screen.getByRole('alertdialog')).getByRole('button', {
				name: 'Restore all',
			}),
		)
		expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
		expect(hiddenProps.onRestoreAll).toHaveBeenCalledExactlyOnceWith([
			'a',
			'z',
		])

		rerender(<HiddenGrid {...props([hidden('a', 'Alpha')])} />)
		expect(
			screen.queryByRole('button', { name: /^Restore all/ }),
		).not.toBeInTheDocument()
	})
})
