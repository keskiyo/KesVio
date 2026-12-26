import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CategoryNameEditor } from '../../../../src/features/manage-category/ui/CategoryNameEditor'
import { ScenarioNameEditor } from '../../../../src/features/manage-scenarios/ui/ScenarioNameEditor'

describe('name editor composition', () => {
	it.each([
		[CategoryNameEditor, 'Save category name', 'Cancel category editing'],
		[ScenarioNameEditor, 'Save scenario name', 'Cancel scenario renaming'],
	] as const)(
		'returns focus and describes a rejected name for %s',
		async (Editor, save, cancel) => {
			const user = userEvent.setup()
			const onCancel = vi.fn()
			const onSave = vi
				.fn()
				.mockReturnValueOnce('Already taken')
				.mockReturnValue(null)
			render(
				<Editor
					label="Name"
					initialValue="One"
					onSave={onSave}
					onCancel={onCancel}
				/>,
			)
			const input = screen.getByRole('textbox', { name: 'Name' })
			expect(input).toHaveFocus()
			await user.click(screen.getByRole('button', { name: save }))
			expect(input).toHaveFocus()
			expect(input).toBeInvalid()
			expect(input).toHaveAccessibleDescription('Already taken')
			await user.clear(input)
			await user.type(input, 'Two{Enter}')
			expect(onSave.mock.calls).toEqual([['One'], ['Two']])
			expect(input).toBeValid()
			expect(screen.queryByRole('alert')).not.toBeInTheDocument()
			await user.click(screen.getByRole('button', { name: cancel }))
			expect(onCancel).toHaveBeenCalledOnce()
		},
	)

	it.each([CategoryNameEditor, ScenarioNameEditor])(
		'does not save or cancel a composing name',
		Editor => {
			const onSave = vi.fn(() => null)
			const onCancel = vi.fn()
			render(
				<Editor
					label="Name"
					initialValue="Name"
					onSave={onSave}
					onCancel={onCancel}
				/>,
			)
			const input = screen.getByRole('textbox', { name: 'Name' })
			fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
			fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
			expect(onSave).not.toHaveBeenCalled()
			expect(onCancel).not.toHaveBeenCalled()
			fireEvent.keyDown(input, { key: 'Enter' })
			fireEvent.keyDown(input, { key: 'Escape' })
			expect(onSave).toHaveBeenCalledWith('Name')
			expect(onCancel).toHaveBeenCalledOnce()
		},
	)
})
