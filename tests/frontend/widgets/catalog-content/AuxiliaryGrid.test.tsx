import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AuxiliaryGrid } from '../../../../src/widgets/catalog-content/ui/AuxiliaryGrid/AuxiliaryGrid'
import type { AppInfo } from '../../../../src/entities/app'
import type {
	AppCategory,
	CategoryDefinition,
} from '../../../../src/entities/category'

vi.mock('../../../../src/features/launch-app/model/useIsLaunching', () => ({
	useIsLaunching: () => false,
}))

const development: CategoryDefinition = {
	id: 'development',
	label: 'Development',
	builtIn: true,
}

function tool(
	id: string,
	name: string,
	publisher: string,
	extra: Partial<AppInfo> = {},
): AppInfo {
	return {
		id,
		name,
		path: `C:\\Tools\\${id}.exe`,
		iconBase64: null,
		category: 'development',
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher,
		installLocation: null,
		canUninstall: false,
		...extra,
	}
}

function props(
	apps: AppInfo[] = [
		tool('zeta', 'Zeta', 'Anthropic PBC'),
		tool('alpha', 'Alpha', 'Devsense'),
	],
) {
	return {
		apps,
		hasQuery: false,
		favoriteAppIds: [],
		categories: [development],
		categoryOrder: ['development'] as AppCategory[],

		onLaunch: vi.fn().mockResolvedValue(undefined),
		onMoveApp: vi.fn(),
		onInfo: vi.fn(),
		onManageInWindows: vi.fn(),
		fileActions: { openFolder: vi.fn(), copyPath: vi.fn() },
		onPromote: vi.fn(),
		onDemote: vi.fn(),
	}
}

const launchNames = () =>
	screen
		.getAllByRole('button', { name: /^Launch / })
		.map(button => button.getAttribute('aria-label'))

describe('AuxiliaryGrid', () => {
	it('keeps focus on the view heading after the final helper is moved into the catalog', async () => {
		const view = props([tool('alpha', 'Alpha', 'Maker')])
		const { rerender } = render(<AuxiliaryGrid {...view} />)
		view.onPromote.mockImplementation(() =>
			rerender(<AuxiliaryGrid {...view} apps={[]} />),
		)
		screen.getByRole('button', { name: 'To catalog: Alpha' }).focus()
		await userEvent.keyboard('{Enter}')
		await waitFor(() =>
			expect(
				screen.getByRole('heading', { name: 'Auxiliary tools' }),
			).toHaveFocus(),
		)
	})
	it('mounts only the first page of unique tool groups, with an explicit remainder', () => {
		render(
			<AuxiliaryGrid
				{...props(
					Array.from({ length: 100 }, (_, i) =>
						tool(
							String(i),
							'Tool ' + String(i).padStart(3, '0'),
							'Synthetic',
						),
					),
				)}
			/>,
		)
		expect(launchNames()).toHaveLength(48)
		expect(
			screen.getByRole('button', { name: 'Show 48 more' }),
		).toBeVisible()
	})

	it('renders tools in one ungrouped alphabetical sequence', () => {
		render(<AuxiliaryGrid {...props()} />)

		expect(launchNames()).toEqual(['Launch Alpha', 'Launch Zeta'])
		expect(
			screen.queryByRole('region', { name: 'Anthropic PBC' }),
		).not.toBeInTheDocument()
	})

	it('titles the view and counts its tools', () => {
		const view = props()
		render(<AuxiliaryGrid {...view} />)

		const region = screen.getByRole('region', { name: 'Auxiliary tools' })
		expect(region).toHaveTextContent('2 tools')
		expect(region).toHaveTextContent(
			'Helper executables discovered by KesVio.',
		)
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
	})

	// The title used to sit at the left edge while the list was a narrow centered column, so the
	// two never lined up on a wide window; they now share one frame and the list fills it.
	it('keeps the title and a width-filling list in one frame', () => {
		render(<AuxiliaryGrid {...props()} />)

		const region = screen.getByRole('region', { name: 'Auxiliary tools' })
		const row = screen.getAllByRole('article')[0]
		expect(region).toHaveClass('max-w-[80rem]')
		expect(region).toContainElement(row ?? null)
		expect(row?.closest('.app-version-grid')).toHaveClass(
			'grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]',
		)
	})

	it('restores a tool to the catalog from a visible action on its row', async () => {
		const view = props()
		render(<AuxiliaryGrid {...view} />)

		await userEvent.click(
			screen.getByRole('button', { name: 'To catalog: Alpha' }),
		)

		expect(view.onPromote).toHaveBeenCalledWith('alpha')
	})

	// Seventy-odd helpers with no explanation read as noise; the row says why a program is here
	// and the chips narrow the list to one reason.
	it('labels each tool with its reason and filters by reason', async () => {
		render(
			<AuxiliaryGrid
				{...props([
					tool('uninstall', 'Uninstall Chat', 'Chat Inc', {
						visibilityReasons: ['maintenance_executable'],
					}),
					tool('bun', 'Bun', 'Oven', {
						visibilityReasons: ['console_application'],
					}),
					tool('deno', 'Deno', 'Deno Land', {
						visibilityReasons: ['console_application'],
					}),
				])}
			/>,
		)

		const rows = screen.getAllByRole('article')
		expect(rows[0]).toHaveTextContent('Console application')
		const filter = screen.getByRole('group', {
			name: 'Filter auxiliary tools by reason',
		})
		await userEvent.click(
			within(filter).getByRole('button', {
				name: /Maintenance executable/,
			}),
		)

		expect(launchNames()).toEqual(['Launch Uninstall Chat'])
		expect(screen.getByRole('status')).toHaveTextContent('1 of 3 tools')
		await userEvent.click(
			within(filter).getByRole('button', { name: /^All/ }),
		)
		expect(launchNames()).toHaveLength(3)
		expect(screen.getByRole('status')).toHaveTextContent('3 tools')
	})

	// On a narrow window the reason chips wrapped into six rows above the list; the same choice
	// is a single select there.
	it('offers the reason filter as a select for narrow windows', async () => {
		render(
			<AuxiliaryGrid
				{...props([
					tool('uninstall', 'Uninstall Chat', 'Chat Inc', {
						visibilityReasons: ['maintenance_executable'],
					}),
					tool('bun', 'Bun', 'Oven', {
						visibilityReasons: ['console_application'],
					}),
				])}
			/>,
		)

		await userEvent.selectOptions(
			screen.getByRole('combobox', { name: 'Reason' }),
			'maintenance_executable',
		)

		expect(launchNames()).toEqual(['Launch Uninstall Chat'])
		expect(screen.getByRole('status')).toHaveTextContent('1 of 2 tools')
	})

	it('expands one contiguous version branch and returns focus on close', async () => {
		const user = userEvent.setup()
		render(
			<AuxiliaryGrid
				{...props([
					tool('bun-11', 'Bun 1.3.11', 'Oven', { version: '1.3.11' }),
					tool('bun-12', 'Bun 1.3.12', 'Oven', { version: '1.3.12' }),
					tool('bun-14', 'Bun 1.3.14', 'Oven', { version: '1.3.14' }),
					tool('deno-1', 'Deno 1.0', 'Deno Land', { version: '1.0' }),
					tool('deno-2', 'Deno 2.0', 'Deno Land', { version: '2.0' }),
				])}
			/>,
		)

		const toggle = screen.getByRole('button', {
			name: 'Show 2 older versions of Bun 1.3.14',
		})
		const controlled = document.getElementById(
			toggle.getAttribute('aria-controls') ?? '',
		)
		const primary = toggle.closest('.app-version-primary')
		const group = toggle.closest('.app-version-group')
		expect(controlled).not.toBeNull()
		expect(primary?.parentElement).toBe(group)
		expect(controlled?.parentElement).toBe(group)
		expect(launchNames()).toEqual(['Launch Bun 1.3.14', 'Launch Deno 2.0'])

		toggle.focus()
		await user.keyboard('{Enter}')
		expect(toggle).toHaveAttribute('aria-expanded', 'true')
		expect(within(controlled!).getAllByRole('article')).toHaveLength(2)
		expect(launchNames()).toEqual([
			'Launch Bun 1.3.14',
			'Launch Bun 1.3.12',
			'Launch Bun 1.3.11',
			'Launch Deno 2.0',
		])

		within(controlled!)
			.getByRole('button', { name: 'Launch Bun 1.3.11' })
			.focus()
		fireEvent.click(toggle)
		expect(toggle).toHaveFocus()
		expect(
			within(controlled!).queryByRole('article'),
		).not.toBeInTheDocument()
		expect(controlled!.querySelector('[inert]')).toBeInTheDocument()
		await user.keyboard('{Enter}')
		expect(within(controlled!).getAllByRole('article')).toHaveLength(2)
	})

	it('uses the older tool for App info and Restore and keeps focus after removal', async () => {
		const user = userEvent.setup()
		const older = tool('bun-11', 'Bun 1.3.11', 'Oven', {
			version: '1.3.11',
		})
		const primary = tool('bun-14', 'Bun 1.3.14', 'Oven', {
			version: '1.3.14',
		})
		const view = props([older, primary])
		const { rerender } = render(<AuxiliaryGrid {...view} />)
		await user.click(
			screen.getByRole('button', {
				name: 'Show 1 older version of Bun 1.3.14',
			}),
		)
		await user.click(
			screen.getByRole('button', { name: 'Manage Bun 1.3.11' }),
		)
		await user.keyboard('{Enter}')
		expect(view.onInfo).toHaveBeenCalledWith(older)

		view.onPromote.mockImplementation(() =>
			rerender(<AuxiliaryGrid {...view} apps={[primary]} />),
		)
		screen.getByRole('button', { name: 'To catalog: Bun 1.3.11' }).focus()
		await user.keyboard('{Enter}')
		expect(view.onPromote).toHaveBeenCalledWith(older.id)
		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Launch Bun 1.3.14' }),
			).toHaveFocus(),
		)
	})

	it('explains when no tool matches the search', () => {
		const view = props([])
		render(<AuxiliaryGrid {...view} hasQuery />)

		expect(screen.getByText('No matching auxiliary tools')).toBeVisible()
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
	})

	it('explains an empty catalog of tools', () => {
		const view = props([])
		render(<AuxiliaryGrid {...view} />)

		expect(
			screen.getByRole('heading', { name: 'No auxiliary tools found' }),
		).toBeVisible()
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
	})
})
