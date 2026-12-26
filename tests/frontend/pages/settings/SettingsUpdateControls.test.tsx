import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SettingsUpdateControls } from '../../../../src/pages/settings/ui/sections/SettingsUpdateControls'
import type { UpdaterState } from '../../../../src/features/update-app/model/useUpdater'

function updater(overrides: Partial<UpdaterState> = {}): UpdaterState {
	return {
		update: null,
		installing: false,
		progress: null,
		phase: 'idle',
		error: null,
		status: 'idle',
		automaticChecks: true,
		checkNow: vi.fn().mockResolvedValue(undefined),
		install: vi.fn().mockResolvedValue(undefined),
		setAutomaticChecks: vi.fn(),
		...overrides,
	}
}

describe('SettingsUpdateControls', () => {
	it('does not allow a new check while installing', async () => {
		const state = updater({
			installing: true,
			phase: 'downloading',
			update: { version: '0.6.3' },
		})
		render(
			<SettingsUpdateControls
				updater={state}
				onOpenGithub={vi.fn()}
				onOpenTelegram={vi.fn()}
			/>,
		)
		const button = screen.getByRole('button', { name: 'Check updates' })
		expect(button).toBeDisabled()
		await userEvent.click(button)
		expect(state.checkNow).not.toHaveBeenCalled()
	})

	it('uses the shared updater and opens project links', async () => {
		const state = updater()
		const openGithub = vi.fn().mockResolvedValue(undefined)
		const openTelegram = vi.fn().mockResolvedValue(undefined)
		render(
			<SettingsUpdateControls
				updater={state}
				onOpenGithub={openGithub}
				onOpenTelegram={openTelegram}
			/>,
		)

		const links = screen.getByRole('group', { name: 'Project links' })
		expect(
			within(links).getByRole('button', {
				name: 'Open KesVio on GitHub',
			}),
		).toHaveTextContent('GitHub')
		expect(
			within(links).getByRole('button', {
				name: 'Open @keskiyo on Telegram',
			}),
		).toHaveTextContent('Telegram')
		await userEvent.click(
			screen.getByRole('button', { name: 'Check updates' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Open KesVio on GitHub' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Open @keskiyo on Telegram' }),
		)

		expect(state.checkNow).toHaveBeenCalledOnce()
		expect(openGithub).toHaveBeenCalledOnce()
		expect(openTelegram).toHaveBeenCalledOnce()
	})
})
