import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { GroupDialog } from '../../../../src/widgets/catalog-content/ui/CategorySection/GroupDialog'
import type { AppInfo } from '../../../../src/entities/app'

const apps: AppInfo[] = Array.from({ length: 49 }, (_, index) => ({
	id: `app-${index}`,
	name: `Test app ${index}`,
	path: `C:\\Test${index}.exe`,
	category: 'other',
	iconBase64: null,
	launchKind: 'executable',
	sourceKind: 'registry',
	platformKind: null,
	description: null,
	version: null,
	publisher: 'Test publisher',
	installLocation: null,
	canUninstall: false,
}))

describe('GroupDialog', () => {
	it('offers keyboard access to the rest of a publisher group and focuses the revealed app', async () => {
		render(
			<GroupDialog
				publisher="Test publisher"
				apps={apps}
				renderApp={app => <button type="button">{app.name}</button>}
				onClose={vi.fn()}
				closing={false}
				restoreFocusTo={createRef<HTMLButtonElement>()}
			/>,
		)
		const dialog = within(
			screen.getByRole('dialog', { name: 'Test publisher' }),
		)
		expect(
			dialog.getAllByRole('button', { name: /^Test app / }),
		).toHaveLength(48)
		expect(dialog.queryByRole('button', { name: 'Test app 48' })).toBeNull()
		dialog.getByRole('button', { name: 'Test app 47' }).focus()
		await userEvent.tab()
		expect(
			dialog.getByRole('button', { name: 'Show 1 more' }),
		).toHaveFocus()
		await userEvent.keyboard('{Enter}')
		const revealed = dialog.getByRole('button', { name: 'Test app 48' })
		await waitFor(() => expect(revealed).toHaveFocus())
		expect(dialog.queryByRole('button', { name: 'Show 1 more' })).toBeNull()
	})
})
