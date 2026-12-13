import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { TitleBar } from '../../../../src/app/layout/TitleBar'

it('keeps Back in the same slot and disables it without history', async () => {
	const goBack = vi.fn()
	const goHome = vi.fn()
	const { rerender } = render(<TitleBar onGoHome={goHome} />)
	const back = screen.getByRole('button', { name: 'Go back' })
	expect(back).toBeDisabled()

	rerender(<TitleBar onGoBack={goBack} onGoHome={goHome} />)
	expect(screen.getByRole('button', { name: 'Go back' })).toBe(back)
	await userEvent.click(back)
	expect(goBack).toHaveBeenCalledOnce()
	await userEvent.click(
		screen.getByRole('button', { name: 'Go to All Apps' }),
	)
	expect(goHome).toHaveBeenCalledOnce()
	expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
})

it('replaces the installed version with the update action in the compact title bar', async () => {
	const onInstall = vi.fn()
	const goHome = vi.fn()
	const update = {
		version: '0.6.0',
		phase: 'idle' as const,
		progress: null,
		onInstall,
	}
	const { rerender } = render(
		<TitleBar installedVersion="0.5.9" onGoHome={goHome} />,
	)
	expect(screen.getByText('v0.5.9')).toBeInTheDocument()
	rerender(
		<TitleBar installedVersion="0.5.9" update={update} onGoHome={goHome} />,
	)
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
