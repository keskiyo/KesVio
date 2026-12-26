import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { app, prepareAppTest, renderTestApp } from './renderTestApp'

const apps = [
	app({
		id: 'steam',
		name: 'Steam',
		path: 'C:\\Steam.exe',
		category: 'games',
		preferenceIdentity: 'identity:steam',
	}),
	app({
		id: 'code',
		name: 'Visual Studio Code',
		path: 'C:\\Code.exe',
		category: 'development',
		preferenceIdentity: 'identity:code',
	}),
]

function renderApp() {
	return renderTestApp(
		apps,
		{},
		{
			setGlobalShortcut: vi.fn().mockImplementation(async binding => ({
				available: true,
				label: binding.key,
				error: null,
			})),
		},
	)
}

// The flows this audit cycle added each open a modal from a control that may itself go away
// (a menu item, a drawer button). A keyboard user must land inside the dialog and come back to
// where they were; a screen-reader user must hear the dialog's name and its fields.
describe('accessibility audit — audit-cycle flows', () => {
	beforeEach(prepareAppTest)

	it('opens the filter editor from Filters and returns focus to the catalog trigger', async () => {
		renderApp()
		await screen.findByText('Steam')
		await userEvent.type(
			screen.getByPlaceholderText('Search apps…'),
			'steam',
		)
		const trigger = screen.getByRole('button', { name: 'Filters' })
		await userEvent.click(trigger)
		const filters = screen.getByRole('dialog', {
			name: 'Filters',
		})
		const create = within(filters).getByRole('button', {
			name: 'New filter',
		})
		await userEvent.click(create)

		const dialog = await screen.findByRole('dialog', { name: 'New filter' })
		expect(dialog).toHaveAttribute('aria-modal', 'true')
		expect(
			within(dialog).getByRole('textbox', { name: 'Name' }),
		).toHaveFocus()
		await userEvent.tab()
		expect(dialog.contains(document.activeElement)).toBe(true)
		await userEvent.tab({ shift: true })
		await userEvent.tab({ shift: true })
		expect(dialog.contains(document.activeElement)).toBe(true)

		await userEvent.keyboard('{Escape}')

		expect(
			screen.queryByRole('dialog', { name: 'New filter' }),
		).not.toBeInTheDocument()
		expect(
			screen.queryByRole('dialog', { name: 'Filters' }),
		).not.toBeInTheDocument()
		expect(trigger).toHaveFocus()

		await userEvent.keyboard('{Escape}')
		expect(
			screen.queryByRole('dialog', { name: 'App navigation' }),
		).not.toBeInTheDocument()
	})

	it('undoes a hidden app from the keyboard without raising a toast', async () => {
		renderApp()
		await userEvent.click(
			await screen.findByRole('button', { name: 'Manage Steam' }),
		)
		await userEvent.click(
			await screen.findByRole('menuitem', { name: 'Hide from catalog' }),
		)
		await waitFor(() =>
			expect(
				screen.queryByRole('button', { name: 'Launch Steam' }),
			).not.toBeInTheDocument(),
		)
		expect(
			screen.queryByRole('button', { name: 'Undo' }),
		).not.toBeInTheDocument()

		await userEvent.keyboard('{Control>}z{/Control}')

		expect(
			await screen.findByRole('button', { name: 'Launch Steam' }),
		).toBeInTheDocument()
	})
})
