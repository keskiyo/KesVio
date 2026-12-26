import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SavedFilterDialog } from '../../../../src/features/manage-filters/ui/SavedFilterDialog/SavedFilterDialog'

describe('saved filter editor', () => {
	it('focuses the name and saves selected criteria', async () => {
		const onSave = vi.fn().mockReturnValue({ ok: true })
		const onClose = vi.fn()
		const user = userEvent.setup()
		render(
			<SavedFilterDialog
				filter={null}
				publishers={['Example']}
				onSave={onSave}
				onClose={onClose}
			/>,
		)
		await screen.findByRole('dialog')
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus()
		await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Work')
		await user.click(screen.getByRole('button', { name: /Publisher/ }))
		await user.click(screen.getByRole('checkbox', { name: 'Example' }))
		await user.click(screen.getByRole('radio', { name: 'Last 7 days' }))
		await user.click(screen.getByRole('button', { name: 'Create filter' }))
		expect(onSave).toHaveBeenCalledWith(
			'Work',
			expect.objectContaining({
				publishers: ['Example'],
				addedWithinDays: 7,
			}),
		)
		expect(onClose).toHaveBeenCalledOnce()
	})
	it('searches publishers, reports selected counts, and clears the selection', async () => {
		const user = userEvent.setup()
		render(
			<SavedFilterDialog
				filter={null}
				publishers={['Adobe Systems', 'Microsoft Corporation']}
				onSave={() => ({ ok: true })}
				onClose={vi.fn()}
			/>,
		)
		await screen.findByRole('dialog')

		const publisherToggle = screen.getByRole('button', {
			name: /Publisher/,
		})
		expect(publisherToggle).toHaveAttribute('aria-expanded', 'false')
		await user.click(publisherToggle)
		const search = screen.getByRole('searchbox', {
			name: 'Search publishers',
		})
		expect(search).toHaveAttribute('type', 'text')
		await user.type(search, 'Adobe')
		expect(
			screen.getByRole('checkbox', { name: 'Adobe Systems' }),
		).toBeVisible()
		expect(
			screen.queryByRole('checkbox', { name: 'Microsoft Corporation' }),
		).not.toBeInTheDocument()
		await user.click(
			screen.getByRole('button', { name: 'Clear publisher search' }),
		)
		expect(search).toHaveValue('')

		await user.click(
			screen.getByRole('checkbox', { name: 'Adobe Systems' }),
		)
		expect(publisherToggle).toHaveAccessibleName(/1 selected/)
		await user.click(
			screen.getByRole('button', { name: 'Clear publishers' }),
		)
		expect(publisherToggle).toHaveAccessibleName(/No selection/)
	})
	it('collapses launch targets and exposes their selected count', async () => {
		const user = userEvent.setup()
		render(
			<SavedFilterDialog
				filter={null}
				publishers={[]}
				onSave={() => ({ ok: true })}
				onClose={vi.fn()}
			/>,
		)
		await screen.findByRole('dialog')

		const toggle = screen.getByRole('button', { name: /Launch target/ })
		expect(toggle).toHaveAttribute('aria-expanded', 'false')
		await user.click(toggle)
		await user.click(
			screen.getByRole('checkbox', { name: 'Verified on disk' }),
		)
		expect(toggle).toHaveAccessibleName(/1 selected/)
	})
	// A source is where a record was discovered; the Steam choice also covers the client, which is a
	// Start Menu entry, so the label says both and the hint says what a source is.
	it('names the Steam source as client and library and says what a source is', async () => {
		render(
			<SavedFilterDialog
				filter={null}
				publishers={[]}
				onSave={() => ({ ok: true })}
				onClose={vi.fn()}
			/>,
		)
		await screen.findByRole('dialog')

		expect(
			screen.getByRole('checkbox', {
				name: 'Steam (client and library games)',
			}),
		).toBeInTheDocument()
		expect(
			screen.queryByRole('checkbox', { name: 'Steam' }),
		).not.toBeInTheDocument()
		expect(screen.getByText(/Steam covers the client itself/)).toBeVisible()
	})
	it('requires confirmation before deleting an existing filter', async () => {
		const onDelete = vi.fn()
		render(
			<SavedFilterDialog
				filter={{
					id: 'work',
					name: 'Work',
					criteria: {
						sources: [],
						publishers: [],
						availability: [],
						addedWithinDays: null,
						unusedForDays: null,
					},
				}}
				publishers={[]}
				onSave={() => ({ ok: true })}
				onDelete={onDelete}
				onClose={vi.fn()}
			/>,
		)
		await screen.findByRole('dialog')

		const button = screen.getByRole('button', { name: 'Delete filter' })
		expect(button).toHaveTextContent('Delete')
		await userEvent.click(button)

		const confirmation = screen.getByRole('alertdialog', {
			name: 'Delete Work filter',
		})
		expect(confirmation).toBeVisible()
		expect(onDelete).not.toHaveBeenCalled()

		await userEvent.click(
			within(confirmation).getByRole('button', { name: 'Cancel' }),
		)
		expect(onDelete).not.toHaveBeenCalled()

		await userEvent.click(button)
		await userEvent.click(
			within(
				screen.getByRole('alertdialog', {
					name: 'Delete Work filter',
				}),
			).getByRole('button', { name: 'Delete filter' }),
		)
		expect(onDelete).toHaveBeenCalledOnce()
	})
	it('keeps edits open on save failure and lets Escape cancel', async () => {
		const onClose = vi.fn()
		const user = userEvent.setup()
		render(
			<SavedFilterDialog
				filter={null}
				publishers={[]}
				onSave={() => ({ ok: false, error: 'Storage unavailable' })}
				onClose={onClose}
			/>,
		)
		await screen.findByRole('dialog')
		await user.click(screen.getByRole('button', { name: 'Create filter' }))
		expect(screen.getByRole('alert')).toHaveTextContent(
			'Storage unavailable',
		)
		expect(onClose).not.toHaveBeenCalled()
		await user.keyboard('{Escape}')
		expect(onClose).toHaveBeenCalledOnce()
	})
})
