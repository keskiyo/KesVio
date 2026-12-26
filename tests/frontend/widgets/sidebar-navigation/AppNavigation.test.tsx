import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AppNavigation } from '../../../../src/widgets/sidebar-navigation/ui/AppNavigation/AppNavigation'
import type { AppView } from '../../../../src/entities/app'
import type {
	AppCategory,
	CategoryDefinition,
} from '../../../../src/entities/category'

const categories: CategoryDefinition[] = [
	{ id: 'games', label: 'Games', builtIn: true },
	{ id: 'ai', label: 'AI & Agents', builtIn: true },
	{ id: 'other', label: 'Other', builtIn: true },
]

function renderNavigation(activeView: AppView) {
	return render(
		<AppNavigation
			categoryOrder={[]}
			categories={categories}
			counts={new Map()}
			activeView={activeView}
			appCount={3}
			favoriteCount={0}
			onSelectView={vi.fn()}
			onSelectCategory={vi.fn()}
			onCreateCategory={() => ({ ok: true, id: 'custom' })}
			onReorderCategory={vi.fn()}
		/>,
	)
}

describe('AppNavigation', () => {
	it('announces a category save failure, keeps the draft and restores focus after retry', async () => {
		const onCreateCategory = vi
			.fn()
			.mockReturnValueOnce({ ok: false, error: 'Could not save' })
			.mockReturnValueOnce({ ok: true, id: 'custom:synthetic' })
		render(
			<AppNavigation
				categoryOrder={[]}
				categories={categories}
				counts={new Map()}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={onCreateCategory}
				onReorderCategory={vi.fn()}
			/>,
		)
		const add = screen.getByRole('button', { name: 'Add category' })
		await userEvent.click(add)
		const input = screen.getByRole('textbox', { name: 'New category name' })
		await userEvent.type(input, 'Synthetic')
		await userEvent.click(
			screen.getByRole('button', { name: 'Save category name' }),
		)
		expect(input).toHaveFocus()
		expect(input).toHaveValue('Synthetic')
		expect(input).toHaveAttribute('aria-invalid', 'true')
		expect(input).toHaveAccessibleDescription('Could not save')
		await userEvent.keyboard('{Enter}')
		expect(
			screen.queryByRole('textbox', { name: 'New category name' }),
		).toBeNull()
		expect(add).toHaveFocus()
	})
	it('returns focus to Add category after cancelling the editor', async () => {
		renderNavigation('all')
		const add = screen.getByRole('button', { name: 'Add category' })
		await userEvent.click(add)
		expect(
			screen.getByRole('textbox', { name: 'New category name' }),
		).toHaveFocus()
		await userEvent.click(
			screen.getByRole('button', { name: 'Cancel category editing' }),
		)
		expect(add).toHaveFocus()
	})
	it('marks a disconnected drive while keeping navigation and keyboard dragging available', async () => {
		const onSelect = vi.fn()
		render(
			<AppNavigation
				categoryOrder={['drive:f', 'games']}
				categories={[
					...categories,
					{
						id: 'drive:f',
						label: 'Disk F',
						builtIn: false,
						disconnected: true,
					},
				]}
				counts={
					new Map([
						['drive:f', 185],
						['games', 9],
					])
				}
				activeView="all"
				appCount={194}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={onSelect}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)
		const drive = screen.getByRole('button', {
			name: 'Disk F, drive not connected',
		})
		expect(drive).toBeEnabled()
		expect(drive).toHaveAttribute('data-category-accent', 'slate')
		expect(screen.getByText('Disconnected')).toBeVisible()
		await userEvent.click(drive)
		expect(onSelect).toHaveBeenCalledWith('drive:f')
		drive.focus()
		await userEvent.keyboard(' ')
		expect(screen.getByTestId('category-drag-overlay')).toHaveTextContent(
			'Disconnected',
		)
		await userEvent.keyboard('{Escape}')
	})
	it.each([
		'more',
		'auxiliary',
		'scenarios',
		'hidden',
		'installers_docs',
		'catalog_health',
		'backup_restore',
	] as const)('keeps More current while viewing %s', activeView => {
		renderNavigation(activeView)

		expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute(
			'aria-current',
			'page',
		)
	})

	it.each(['all', 'favorites', 'settings'] as const)(
		'does not mark More current while viewing %s',
		activeView => {
			renderNavigation(activeView)

			expect(
				screen.getByRole('button', { name: 'More' }),
			).not.toHaveAttribute('aria-current')
		},
	)

	it('always distinguishes favorite app and scenario counts', () => {
		render(
			<AppNavigation
				categoryOrder={[]}
				categories={categories}
				counts={new Map()}
				activeView="all"
				appCount={3}
				favoriteCount={3}
				favoriteScenarioCount={2}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		const favorites = screen.getByRole('button', {
			name: 'Favorites 3 apps, 2 scenarios',
		})
		expect(favorites).toHaveTextContent(/^Favorites\s*5$/)
		expect(favorites).toHaveAttribute(
			'title',
			'Favorites 3 apps, 2 scenarios',
		)
	})

	it('uses the category label as both selector and drag activator', async () => {
		const counts = new Map<AppCategory, number>([
			['games', 2],
			['ai', 1],
		])

		const onSelectCategory = vi.fn()
		render(
			<AppNavigation
				categoryOrder={['games', 'ai', 'other']}
				categories={categories}
				counts={counts}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={onSelectCategory}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		const games = screen.getByRole('button', { name: 'Games' })
		expect(games).toHaveAttribute('aria-roledescription', 'sortable')
		expect(games).toHaveClass('cursor-grab')
		expect(
			screen.queryByRole('button', { name: 'Reorder Games category' }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByTestId('category-drag-icon'),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Other' }),
		).not.toBeInTheDocument()
		await userEvent.click(games)
		expect(onSelectCategory).toHaveBeenCalledWith('games')
	})

	// dnd-kit's keyboard sensor treats Enter and Space alike as "pick up", which swallowed the
	// button's own click: a keyboard user could grab a category but never open it. Enter now
	// opens; Space is the only key that picks the row up, and Escape puts it back.
	it('opens a category with Enter and reserves Space for picking it up to reorder', async () => {
		const onSelectCategory = vi.fn()
		render(
			<AppNavigation
				categoryOrder={['games', 'ai']}
				categories={categories}
				counts={
					new Map<AppCategory, number>([
						['games', 2],
						['ai', 1],
					])
				}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={onSelectCategory}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)
		const games = screen.getByRole('button', { name: 'Games' })
		games.focus()

		await userEvent.keyboard('{Enter}')
		expect(onSelectCategory).toHaveBeenCalledTimes(1)
		expect(games).not.toHaveAttribute('aria-pressed', 'true')

		await userEvent.keyboard(' ')
		expect(onSelectCategory).toHaveBeenCalledTimes(1)
		expect(games).toHaveAttribute('aria-pressed', 'true')

		await userEvent.keyboard('{Escape}')
		expect(games).not.toHaveAttribute('aria-pressed', 'true')
		expect(onSelectCategory).toHaveBeenCalledTimes(1)
	})

	it('replaces the utility rows with a More entry above Settings', async () => {
		const onSelectView = vi.fn()
		render(
			<AppNavigation
				categoryOrder={[]}
				categories={categories}
				counts={new Map()}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={onSelectView}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		// Auxiliary tools and Hidden are reachable through More, not from the sidebar itself.
		expect(
			screen.queryByRole('button', { name: /Auxiliary tools/ }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: /Hidden/ }),
		).not.toBeInTheDocument()

		const more = screen.getByRole('button', { name: 'More' })
		const settings = screen.getByRole('button', { name: 'Settings' })
		expect(more.querySelector('svg.lucide-ellipsis')).not.toBeNull()
		expect(
			more.compareDocumentPosition(settings) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()

		await userEvent.click(more)
		expect(onSelectView).toHaveBeenCalledWith('more')
	})

	it('keeps the Installers & Docs artifact bucket out of the category list', () => {
		render(
			<AppNavigation
				categoryOrder={['games', 'installers_docs']}
				categories={[
					...categories,
					{
						id: 'installers_docs',
						label: 'Installers & Docs',
						builtIn: true,
					},
				]}
				counts={
					new Map([
						['games', 2],
						['installers_docs', 9],
					])
				}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'Games' }),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Installers & Docs' }),
		).not.toBeInTheDocument()
	})

	it('keeps the neutral fallback for a legacy category without an accent', () => {
		const custom: CategoryDefinition = {
			id: 'custom-tools',
			label: 'Custom tools',
			builtIn: false,
		}
		render(
			<AppNavigation
				categoryOrder={['custom-tools']}
				categories={[...categories, custom]}
				counts={new Map([['custom-tools', 1]])}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom-tools' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'Custom tools' }),
		).toHaveAttribute('data-category-accent', 'neutral')
	})

	it('uses the persisted accent for a custom category', () => {
		const custom: CategoryDefinition = {
			id: 'custom-tools',
			label: 'Custom tools',
			builtIn: false,
			accent: 'orange',
		}
		render(
			<AppNavigation
				categoryOrder={['custom-tools']}
				categories={[...categories, custom]}
				counts={new Map([['custom-tools', 1]])}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom-tools' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'Custom tools' }),
		).toHaveAttribute('data-category-accent', 'orange')
	})

	// A pulled stick leaves its drive category with no apps; the sidebar drops it until the next
	// scan finds the stick again, while a category the user created stays so apps can be moved in.
	it('hides an empty drive category but keeps an empty user category', () => {
		const drive: CategoryDefinition = {
			id: 'drive:f',
			label: 'Disk F',
			builtIn: false,
		}
		const custom: CategoryDefinition = {
			id: 'custom:work',
			label: 'Work',
			builtIn: false,
		}
		const { rerender } = render(
			<AppNavigation
				categoryOrder={['drive:f', 'custom:work']}
				categories={[...categories, drive, custom]}
				counts={new Map()}
				activeView="all"
				appCount={0}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom:work' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		expect(
			screen.queryByRole('button', { name: 'Disk F' }),
		).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Work' })).toBeInTheDocument()

		rerender(
			<AppNavigation
				categoryOrder={['drive:f', 'custom:work']}
				categories={[...categories, drive, custom]}
				counts={new Map([['drive:f', 4]])}
				activeView="all"
				appCount={4}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom:work' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'Disk F' }),
		).toBeInTheDocument()
	})

	it('assigns the games category its stable yellow accent', () => {
		render(
			<AppNavigation
				categoryOrder={['games']}
				categories={categories}
				counts={new Map([['games', 2]])}
				activeView="all"
				appCount={3}
				favoriteCount={0}
				onSelectView={vi.fn()}
				onSelectCategory={vi.fn()}
				onCreateCategory={() => ({ ok: true, id: 'custom' })}
				onReorderCategory={vi.fn()}
			/>,
		)

		expect(screen.getByRole('button', { name: 'Games' })).toHaveAttribute(
			'data-category-accent',
			'yellow',
		)
	})
})
