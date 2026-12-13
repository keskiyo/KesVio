import { render, screen, within } from '@testing-library/react'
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
