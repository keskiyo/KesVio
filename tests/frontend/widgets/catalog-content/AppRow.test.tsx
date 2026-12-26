import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RotateCcw } from 'lucide-react'
import { AppRow } from '../../../../src/widgets/catalog-content/ui/AppRow/AppRow'
import { RowAction } from '../../../../src/widgets/catalog-content/ui/AppRow/RowAction'
import type { AppInfo } from '../../../../src/entities/app'
import type {
	AppCategory,
	CategoryDefinition,
} from '../../../../src/entities/category'

const draggable = vi.hoisted(() => ({
	setNodeRef: vi.fn(),
	setActivatorNodeRef: vi.fn(),
	onPointerDown: vi.fn(),
	options: [] as Array<{ disabled?: boolean }>,
}))

vi.mock('@dnd-kit/core', () => ({
	useDraggable: (options: { disabled?: boolean }) => ({
		...(draggable.options.push(options) && {}),
		attributes: {},
		listeners: { onPointerDown: draggable.onPointerDown },
		setNodeRef: draggable.setNodeRef,
		setActivatorNodeRef: draggable.setActivatorNodeRef,
		transform: null,
		isDragging: false,
	}),
}))

vi.mock('../../../../src/features/launch-app/model/useIsLaunching', () => ({
	useIsLaunching: () => false,
}))

const development: CategoryDefinition = {
	id: 'development',
	label: 'Development',
	builtIn: true,
}

const app: AppInfo = {
	id: 'claude-code',
	name: 'Claude Code',
	path: 'C:\\Tools\\claude.exe',
	iconBase64: null,
	category: 'development',
	launchKind: 'executable',
	sourceKind: 'registry',
	platformKind: null,
	description: null,
	version: 'v2.1.186.0',
	publisher: 'Anthropic PBC',
	installLocation: null,
	canUninstall: false,
}

function props(appOverride: AppInfo = app) {
	return {
		app: appOverride,
		categories: [development],
		categoryOrder: ['development'] as AppCategory[],
		isHidden: true,
		onLaunch: vi.fn().mockResolvedValue(undefined),
		onMove: vi.fn(),
		onInfo: vi.fn(),
		onManageInWindows: vi.fn(),
		fileActions: { openFolder: vi.fn(), copyPath: vi.fn() },
		onDemote: vi.fn(),
	}
}

beforeEach(() => {
	draggable.options.length = 0
	draggable.setNodeRef.mockReset()
	draggable.setActivatorNodeRef.mockReset()
	draggable.onPointerDown.mockReset()
})

describe('AppRow', () => {
	it('preserves a row action tooltip and accessible name even when its visible label is hidden', async () => {
		const onClick = vi.fn()
		render(
			<RowAction
				icon={RotateCcw}
				label="To catalog"
				accessibleLabel="To catalog: Claude Code"
				onClick={onClick}
			/>,
		)
		const button = screen.getByRole('button', {
			name: 'To catalog: Claude Code',
		})
		expect(button).toHaveAttribute('title', 'To catalog: Claude Code')
		expect(button.querySelector('.app-row-action-label')).toHaveTextContent(
			'To catalog',
		)
		await userEvent.click(button)
		expect(onClick).toHaveBeenCalledOnce()
	})
	it('truncates the title in one line and exposes its full name on hover and by accessible label', () => {
		const name =
			'Microsoft Visual C++ 2015-2022 Redistributable (x86) - 14.44.35211'
		render(<AppRow {...props({ ...app, name })} />)
		const title = screen.getByText(name)
		expect(title).toHaveClass('truncate')
		expect(title).toHaveAttribute('title', name)
		expect(
			screen.getByRole('button', { name: 'Launch ' + name }),
		).toBeVisible()
	})
	it('shows a disconnected drive and prevents launching its app', () => {
		render(
			<AppRow
				{...props({
					...app,
					targetAvailability: 'target.unverifiable.unmounted_volume',
				})}
			/>,
		)
		expect(
			screen.getByRole('button', { name: /drive not connected/i }),
		).toBeDisabled()
		expect(screen.getByText('Drive not connected')).toBeVisible()
	})
	it('shows compact tool identity and accessible actions', () => {
		render(<AppRow {...props()} />)

		const launch = screen.getByRole('button', {
			name: 'Launch Claude Code',
		})
		expect(launch).toHaveTextContent('Claude Code')
		expect(launch).toHaveAttribute('data-launch-target')
		expect(launch.dataset.appId).toBe(props().app.id)
		expect(
			screen.getByText('Anthropic PBC · v2.1.186.0'),
		).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Manage Claude Code' }),
		).toHaveAttribute('aria-haspopup', 'menu')
	})

	it('omits empty metadata without leaving a separator', () => {
		render(
			<AppRow {...props({ ...app, publisher: null, version: null })} />,
		)

		expect(screen.queryByText('·')).not.toBeInTheDocument()
		expect(screen.queryByText('Unknown publisher')).not.toBeInTheDocument()
	})

	it('keeps a hidden or auxiliary menu to information and location, and offers Hide for a catalog artifact', async () => {
		const { unmount } = render(<AppRow {...props()} />)
		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Claude Code' }),
		)
		expect(
			screen.getAllByRole('menuitem').map(item => item.textContent),
		).toEqual(['App info', 'Open folder', 'Copy path'])
		unmount()

		const onHide = vi.fn()
		const installer = {
			...props({
				...app,
				id: 'installer',
				name: 'Setup',
				artifactKind: 'installer' as const,
			}),
			isHidden: false,
			onHide,
		}
		render(<AppRow {...installer} />)
		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Setup' }),
		)
		expect(
			screen.queryByRole('menuitem', { name: 'Restore to catalog' }),
		).not.toBeInTheDocument()
		await userEvent.click(
			screen.getByRole('menuitem', { name: 'Hide from catalog' }),
		)
		expect(onHide).toHaveBeenCalledWith('installer')
	})

	// Several downloads of one product carry the same name and version; only the file's own
	// location tells them apart, so an artifact row shows its folder and keeps the full path in
	// the tooltip (the whole path in the row was the loudest line on the page).
	it('shows where an installer lives and keeps an application row free of paths', () => {
		const { unmount } = render(<AppRow {...props()} />)
		expect(screen.queryByText(/C:\\Tools/)).not.toBeInTheDocument()
		unmount()

		render(
			<AppRow
				{...props({
					...app,
					id: 'setup',
					name: 'Visual Studio',
					artifactKind: 'installer',
					path: 'D:\\Downloads\\vs_Community.exe',
				})}
				isHidden={false}
			/>,
		)

		expect(
			screen.getByTitle('D:\\Downloads\\vs_Community.exe'),
		).toHaveTextContent('Downloads')
		expect(screen.queryByText(/vs_Community\.exe/)).not.toBeInTheDocument()
	})

	it('drags an auxiliary tool but never an installer, whose move would be a no-op', () => {
		const { unmount } = render(<AppRow {...props()} />)
		expect(draggable.options[draggable.options.length - 1]?.disabled).toBe(
			false,
		)
		unmount()

		render(
			<AppRow
				{...props({
					...app,
					id: 'setup',
					artifactKind: 'installer',
				})}
				isHidden={false}
			/>,
		)
		expect(draggable.options[draggable.options.length - 1]?.disabled).toBe(
			true,
		)
	})

	// Seventy tools with the same violet outline read as noise; the accent belongs to the row
	// the pointer or keyboard is on.
	it('keeps the row neutral until it is hovered, focused or has its menu open', () => {
		render(<AppRow {...props()} />)

		const row = screen
			.getByRole('button', { name: 'Launch Claude Code' })
			.closest('article')!
		expect(row.className).not.toMatch(/border-white|app-card-glass/)
		expect(row.className).toMatch(/\bborder-\(--border-neutral\)/)
		expect(row.className).toMatch(/\bhover:border-\(--accent\)/)
		expect(row.className).toMatch(
			/\bdata-\[menu-open\]:border-\(--accent\)/,
		)
		expect(row.className).not.toMatch(/translate/)
		expect(row.querySelector('.app-card-icon')!.className).not.toMatch(
			/ring-violet/,
		)
		expect(
			screen.getByRole('button', { name: 'Manage Claude Code' })
				.className,
		).toMatch(/\bopacity-60\b/)
	})

	// An installer is a file, not an installed program: Windows cannot uninstall it. Its folder
	// is a visible Folder button on the row, so the menu does not repeat it either.
	it('offers neither Uninstall nor Open folder in an artifact menu', async () => {
		render(
			<AppRow
				{...props({
					...app,
					id: 'setup',
					name: 'Setup',
					artifactKind: 'installer' as const,
					canUninstall: true,
				})}
				isHidden={false}
			/>,
		)

		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Setup' }),
		)

		expect(
			screen.getAllByRole('menuitem').map(item => item.textContent),
		).toEqual(['App info', 'Hide from catalog'])
		expect(screen.queryByRole('separator')).not.toBeInTheDocument()
	})

	it('keeps Uninstall for an installed program beside its file actions', async () => {
		render(
			<AppRow
				{...props({ ...app, canUninstall: true })}
				isHidden={false}
			/>,
		)

		await userEvent.click(
			screen.getByRole('button', { name: 'Manage Claude Code' }),
		)
		expect(
			screen.getByRole('menuitem', { name: 'Uninstall' }),
		).toBeInTheDocument()
		expect(
			screen.getByRole('menuitem', { name: 'Open folder' }),
		).toBeInTheDocument()
	})

	it('moves keyboard focus to the neighbouring row when Restore removes this one', async () => {
		const user = userEvent.setup()
		function List() {
			const [rows, setRows] = useState<AppInfo[]>([
				app,
				{ ...app, id: 'git', name: 'Git' },
			])
			return (
				<div>
					{rows.map(row => (
						<AppRow
							key={row.id}
							{...props(row)}
							actions={
								<RowAction
									icon={RotateCcw}
									label="Restore"
									accessibleLabel={`Restore ${row.name} to catalog`}
									onClick={() =>
										setRows(current =>
											current.filter(
												item => item.id !== row.id,
											),
										)
									}
								/>
							}
						/>
					))}
				</div>
			)
		}
		render(<List />)

		screen
			.getByRole('button', { name: 'Restore Claude Code to catalog' })
			.focus()
		await user.keyboard('{Enter}')

		await waitFor(() =>
			expect(
				screen.getByRole('button', { name: 'Launch Git' }),
			).toHaveFocus(),
		)
	})

	it('launches the selected tool', async () => {
		const rowProps = props()
		render(<AppRow {...rowProps} />)

		await userEvent.click(
			screen.getByRole('button', { name: 'Launch Claude Code' }),
		)

		expect(rowProps.onLaunch).toHaveBeenCalledOnce()
		expect(rowProps.onLaunch).toHaveBeenCalledWith(app)
	})
})
