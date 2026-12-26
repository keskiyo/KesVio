import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { EMPTY_CRITERIA } from '../../../../src/entities/app'
import { SavedFilters } from '../../../../src/features/manage-filters'

function renderFilters(count: number) {
	const callbacks = {
		onCreate: vi.fn(),
		onSelect: vi.fn(),
		onDelete: vi.fn(),
	}
	render(
		<SavedFilters
			filters={Array.from({ length: count }, (_, i) => ({
				id: String(i),
				name: `Filter ${i + 1}`,
				criteria: EMPTY_CRITERIA,
			}))}
			activeId={count ? '0' : null}
			{...callbacks}
		/>,
	)
	return callbacks
}

it('offers a single entry point and can create the first saved filter', async () => {
	const { onCreate } = renderFilters(0)
	expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
	await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
	const panel = screen.getByRole('dialog', { name: 'Filters' })
	expect(within(panel).queryByRole('list')).not.toBeInTheDocument()
	await userEvent.click(
		within(panel).getByRole('button', { name: 'New filter' }),
	)
	expect(onCreate).toHaveBeenCalledOnce()
	expect(panel).not.toBeInTheDocument()
})

it('keeps the trigger visually neutral while announcing an applied preset', () => {
	const props = {
		filters: [{ id: 'work', name: 'Work', criteria: EMPTY_CRITERIA }],
		onCreate: vi.fn(),
		onSelect: vi.fn(),
		onDelete: vi.fn(),
	}
	const { rerender } = render(<SavedFilters {...props} activeId={null} />)
	const button = screen.getByRole('button', { name: 'Filters' })
	const neutral = button.className
	const title = button.title
	rerender(<SavedFilters {...props} activeId="work" />)
	expect(button.className).toBe(neutral)
	expect(button.title).not.toBe(title)
	expect(button).toHaveAttribute('aria-description', 'Saved filter applied')
})

it('exposes all presets, preserves the active state and confirms deletion without selecting', async () => {
	const { onSelect, onDelete } = renderFilters(20)
	await userEvent.click(screen.getByRole('button', { name: 'Filters' }))
	expect(screen.getAllByRole('listitem')).toHaveLength(20)
	expect(
		screen.getByRole('button', { name: 'Filter 1, applied' }),
	).toHaveAttribute('aria-pressed', 'true')
	await userEvent.click(
		screen.getByRole('button', { name: 'Delete Filter 20 filter' }),
	)
	const confirmation = screen.getByRole('alertdialog')
	await userEvent.click(
		within(confirmation).getByRole('button', { name: 'Delete filter' }),
	)
	expect(onDelete).toHaveBeenCalledWith('19')
	expect(onSelect).not.toHaveBeenCalled()
	await userEvent.click(
		screen.getByRole('button', { name: 'Filter 1, applied' }),
	)
	expect(onSelect).toHaveBeenCalledWith(null)
	expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

function StatefulFilters({
	count,
	onBackground,
}: {
	count: number
	onBackground: () => void
}) {
	const [filters, setFilters] = useState(
		Array.from({ length: count }, (_, i) => ({
			id: String(i),
			name: `Filter ${i + 1}`,
			criteria: EMPTY_CRITERIA,
		})),
	)
	return (
		<main>
			<button type="button" onClick={onBackground}>
				Background action
			</button>
			{filters.length > 0 && (
				<SavedFilters
					filters={filters}
					activeId={null}
					onCreate={() => {}}
					onSelect={() => {}}
					onDelete={id =>
						setFilters(current =>
							current.filter(filter => filter.id !== id),
						)
					}
				/>
			)}
		</main>
	)
}

it.each([2, 1])(
	'restores keyboard focus after actually deleting a filter (%i before deletion)',
	async count => {
		const user = userEvent.setup()
		const onBackground = vi.fn()
		render(<StatefulFilters count={count} onBackground={onBackground} />)
		await user.click(screen.getByRole('button', { name: 'Filters' }))
		screen.getByRole('button', { name: 'Delete Filter 1 filter' }).focus()
		await user.keyboard('{Enter}')
		const confirmation = screen.getByRole('alertdialog')
		expect(
			within(confirmation).getByRole('button', { name: 'Cancel' }),
		).toHaveFocus()
		await user.tab()
		await user.keyboard('{Enter}')
		expect(confirmation).not.toBeInTheDocument()
		expect(
			screen.queryByRole('button', { name: 'Delete Filter 1 filter' }),
		).not.toBeInTheDocument()
		if (count === 1) {
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
			expect(
				screen.getByRole('button', { name: 'Background action' }),
			).toHaveFocus()
		} else {
			const panel = screen.getByRole('dialog', { name: 'Filters' })
			expect(panel).toContainElement(
				document.activeElement as HTMLElement,
			)
			await user.tab()
			expect(panel).toContainElement(
				document.activeElement as HTMLElement,
			)
			await user.tab({ shift: true })
			expect(panel).toContainElement(
				document.activeElement as HTMLElement,
			)
			await user.keyboard('{Enter}')
			expect(onBackground).not.toHaveBeenCalled()
		}
	},
)
