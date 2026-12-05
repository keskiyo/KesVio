import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { TitleBar } from '../../../../src/app/layout/TitleBar'

it('shows Back in the title bar only when there is a section to return to', async () => {
	const goBack = vi.fn()
	const { rerender } = render(<TitleBar />)
	expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull()

	rerender(<TitleBar onGoBack={goBack} />)
	await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
	expect(goBack).toHaveBeenCalledOnce()
	expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
})

it('replaces the installed version with the update action in the compact title bar', async () => {
	const onInstall = vi.fn()
	const update = {
		version: '0.6.0',
		phase: 'idle' as const,
		progress: null,
		onInstall,
	}
	const { rerender } = render(<TitleBar installedVersion="0.5.9" />)
	expect(screen.getByText('v0.5.9')).toBeInTheDocument()
	rerender(<TitleBar installedVersion="0.5.9" update={update} />)
	expect(screen.queryByText('v0.5.9')).toBeNull()
	expect(screen.getByTitle(/Installed version v0.5.9/)).toHaveTextContent(
		'Update 0.6.0 available',
	)
	await userEvent.click(
		screen.getByRole('button', { name: 'Update 0.6.0 available' }),
	)
	expect(onInstall).toHaveBeenCalledOnce()
	expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
})
