import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CategorySection } from '../../../../src/widgets/catalog-content/ui/CategorySection/CategorySection'
import type { CategorySectionProps } from '../../../../src/widgets/catalog-content/ui/CategorySection/types'

vi.mock('../../../../src/features/launch-app', () => ({
	useIsLaunching: () => false,
}))

function props(
	overrides: Partial<CategorySectionProps> = {},
): CategorySectionProps {
	return {
		category: 'custom:work',
		definition: {
			id: 'custom:work',
			label: 'Work',
			builtIn: false,
			accent: 'teal',
		},
		categories: [
			{
				id: 'custom:work',
				label: 'Work',
				builtIn: false,
				accent: 'teal',
			},
		],
		categoryOrder: ['custom:work'],
		apps: [],
		groupPublishers: false,
		collapsed: false,
		favoriteIds: new Set<string>(),
		onToggle: vi.fn(),
		onToggleFavorite: vi.fn(),
		onLaunch: vi.fn().mockResolvedValue(undefined),
		onMoveApp: vi.fn(),
		onInfo: vi.fn(),
		onManageInWindows: vi.fn(),
		fileActions: { openFolder: vi.fn(), copyPath: vi.fn() },
		onHide: vi.fn(),
		onRestore: vi.fn(),
		onDemote: vi.fn(),
		onRenameCategory: vi.fn().mockReturnValue({ ok: true }),
		onDeleteCategory: vi.fn().mockReturnValue({ ok: true }),
		...overrides,
	}
}

describe('CategorySection', () => {
	it('keeps delete confirmation open when preferences cannot be saved', async () => {
		const onDeleteCategory = vi
			.fn()
			.mockReturnValueOnce({ ok: false, error: 'Could not save' })
			.mockReturnValueOnce({ ok: true })
		render(<CategorySection {...props({ onDeleteCategory })} />)
		await userEvent.click(
			screen.getByRole('button', { name: 'Delete Work category' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Delete category' }),
		)
		expect(screen.getByRole('alertdialog')).toBeVisible()
		expect(screen.getByRole('alert')).toHaveTextContent('Could not save')
		await userEvent.click(
			screen.getByRole('button', { name: 'Delete category' }),
		)
		expect(screen.queryByRole('alertdialog')).toBeNull()
	})
	it('keeps the category named while editing, associates the save error, and restores Edit focus', async () => {
		render(
			<CategorySection
				{...props({
					onRenameCategory: vi.fn().mockReturnValue({
						ok: false,
						error: 'Name already used',
					}),
				})}
			/>,
		)
		const edit = screen.getByRole('button', {
			name: 'Rename Work category',
		})
		await userEvent.click(edit)
		const input = screen.getByRole('textbox', {
			name: 'Rename Work category',
		})
		expect(screen.getByRole('region', { name: 'Work' })).toBeVisible()
		await userEvent.click(
			screen.getByRole('button', { name: 'Save category name' }),
		)
		expect(input).toHaveFocus()
		expect(input).toHaveAttribute('aria-invalid', 'true')
		expect(input).toHaveAccessibleDescription('Name already used')
		await userEvent.keyboard('{Escape}')
		expect(
			screen.getByRole('button', { name: 'Rename Work category' }),
		).toHaveFocus()
	})
	it('shows two measured rows and offers the full category only when tiles remain', async () => {
		const apps = Array.from({ length: 7 }, (_, index) => ({
			id: `app-${index}`,
			name: `Test app ${index}`,
			path: `C:\\App${index}.exe`,
			category: 'custom:work',
			iconBase64: null,
			launchKind: 'executable' as const,
			sourceKind: 'registry' as const,
			platformKind: null,
			description: null,
			version: null,
			publisher: null,
			installLocation: null,
			canUninstall: false,
		}))
		let tracks = '104px 104px 104px'
		let resize = () => {}
		const getStyle = window.getComputedStyle.bind(window)
		const style = vi
			.spyOn(window, 'getComputedStyle')
			.mockImplementation(node => {
				const computed = getStyle(node)
				if (node.classList.contains('app-card-grid'))
					Object.defineProperty(computed, 'gridTemplateColumns', {
						value: tracks,
					})
				return computed
			})
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(measure: () => void) {
					resize = measure
				}
				observe() {}
				disconnect() {}
			},
		)
		const onViewAll = vi.fn()
		try {
			render(<CategorySection {...props({ apps, onViewAll })} />)
			expect(
				screen.getAllByRole('button', { name: /^Launch Test app/ }),
			).toHaveLength(6)
			await userEvent.click(
				screen.getByRole('button', { name: 'View all Work apps' }),
			)
			expect(onViewAll).toHaveBeenCalledOnce()

			tracks = '84px 84px 84px 84px'
			act(() => resize())
			expect(
				screen.getAllByRole('button', { name: /^Launch Test app/ }),
			).toHaveLength(7)
			expect(
				screen.queryByRole('button', { name: 'View all Work apps' }),
			).toBeNull()

			tracks = '128px 128px'
			act(() => resize())
			expect(
				screen.getAllByRole('button', { name: /^Launch Test app/ }),
			).toHaveLength(4)
			expect(
				screen.getByRole('button', { name: 'View all Work apps' }),
			).toBeInTheDocument()
		} finally {
			style.mockRestore()
			vi.unstubAllGlobals()
		}
	})

	it('reveals deletion through the same hover and focus styling as Edit', () => {
		render(<CategorySection {...props()} />)
		expect(
			screen.getByRole('button', { name: 'Delete Work category' }),
		).toHaveClass('category-header-action')
		expect(
			screen.getByRole('button', { name: 'Rename Work category' }),
		).toHaveClass('category-header-action')
	})
	it('withdraws the delete control while the name is being edited', async () => {
		render(<CategorySection {...props()} />)

		expect(
			screen.getByRole('button', { name: 'Delete Work category' }),
		).toBeInTheDocument()

		await userEvent.click(
			screen.getByRole('button', { name: 'Rename Work category' }),
		)

		expect(
			screen.queryByRole('button', { name: 'Delete Work category' }),
		).toBeNull()

		await userEvent.click(
			screen.getByRole('button', { name: 'Cancel category editing' }),
		)

		expect(
			screen.getByRole('button', { name: 'Delete Work category' }),
		).toBeInTheDocument()
	})

	it('keeps the delete control withdrawn while a rename error is shown', async () => {
		render(
			<CategorySection
				{...props({
					onRenameCategory: vi.fn().mockReturnValue({
						ok: false,
						error: 'Enter a category name',
					}),
				})}
			/>,
		)

		await userEvent.click(
			screen.getByRole('button', { name: 'Rename Work category' }),
		)
		await userEvent.clear(
			screen.getByRole('textbox', { name: 'Rename Work category' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Save category name' }),
		)

		expect(screen.getByRole('alert')).toHaveTextContent(
			'Enter a category name',
		)
		expect(
			screen.queryByRole('button', { name: 'Delete Work category' }),
		).toBeNull()
	})

	it('dims the toggle of an empty category', () => {
		render(<CategorySection {...props()} />)

		const toggle = screen.getByRole('button', { name: 'Collapse Work' })
		expect(toggle).toHaveAttribute('aria-disabled', 'true')
		expect(toggle.className.split(/\s+/)).toContain(
			'aria-disabled:opacity-60',
		)
	})

	it('marks the rename control as a header action revealed on hover or focus', () => {
		render(<CategorySection {...props()} />)

		expect(
			screen.getByRole('button', { name: 'Rename Work category' }),
		).toHaveClass('category-header-action')
	})

	it('never offers to delete a built-in category', () => {
		render(
			<CategorySection
				{...props({
					category: 'games',
					definition: { id: 'games', label: 'Games', builtIn: true },
					categories: [
						{ id: 'games', label: 'Games', builtIn: true },
					],
					categoryOrder: ['games'],
				})}
			/>,
		)

		expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
	})
})
