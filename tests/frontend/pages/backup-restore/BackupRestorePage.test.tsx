import {
	act,
	render,
	renderHook,
	screen,
	waitFor,
	within,
} from '@testing-library/react'
import type { ChangeEvent } from 'react'
import { usePreferencesBackup } from '../../../../src/pages/backup-restore/model/usePreferencesBackup'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
	BackupRestorePage,
	type BackupRestorePageProps,
} from '../../../../src/pages/backup-restore'

function renderPage(overrides: Partial<BackupRestorePageProps> = {}) {
	const props: BackupRestorePageProps = {
		onExport: () => JSON.stringify({ version: 14 }),
		onSaveExport: vi.fn().mockResolvedValue(true),
		onValidateImport: vi.fn(() => ({ ok: true }) as const),
		onImport: vi.fn(() => ({ ok: true }) as const),
		hasLocalBackup: vi.fn(() => true),
		onRestore: vi.fn(() => ({ ok: true }) as const),

		...overrides,
	}
	render(<BackupRestorePage {...props} />)
	return props
}

function backupFile(name: string, contents = '{"version":14}'): File {
	const file = new File([contents], name, { type: 'application/json' })
	Object.defineProperty(file, 'text', {
		value: () => Promise.resolve(contents),
	})
	return file
}

describe('BackupRestorePage', () => {
	it('keeps an independent late export failure and the current import error visible together', async () => {
		let failExport!: (reason: Error) => void
		renderPage({
			onSaveExport: () =>
				new Promise((_, reject) => {
					failExport = reject
				}),
			onValidateImport: () => ({ ok: false, error: 'Bad backup.' }),
		})
		await userEvent.click(
			screen.getByRole('button', { name: 'Export settings' }),
		)
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('bad.json'),
		)
		await act(async () => failExport(new Error('save failed')))
		expect(
			within(
				screen.getByRole('region', { name: 'Create backup' }),
			).getByRole('alert'),
		).toHaveTextContent('Settings could not be exported.')
		expect(
			within(
				screen.getByRole('region', { name: 'From a backup file' }),
			).getByRole('alert'),
		).toHaveTextContent('Bad backup.')
		expect(
			screen.queryByRole('button', { name: 'Import backup' }),
		).not.toBeInTheDocument()
	})

	it('shows a current read failure near the chooser without creating a confirmation', async () => {
		const props = renderPage()
		const file = new File(['{}'], 'bad.json', { type: 'application/json' })
		Object.defineProperty(file, 'text', {
			value: () => Promise.reject(new Error('read failed')),
		})
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			file,
		)
		const method = screen.getByRole('region', {
			name: 'From a backup file',
		})
		expect(within(method).getByRole('alert')).toHaveTextContent(
			'The selected file could not be read.',
		)
		expect(
			within(method).queryByText(/Reading backup/),
		).not.toBeInTheDocument()
		expect(props.onValidateImport).not.toHaveBeenCalled()
		expect(props.onImport).not.toHaveBeenCalled()
	})

	it('shows pending reads near the file action and keeps the latest read busy until it finishes', async () => {
		const props = renderPage()
		const input = screen.getByLabelText('Choose settings backup')
		const method = screen.getByRole('region', {
			name: 'From a backup file',
		})
		let finishOld!: (text: string) => void
		let finishNew!: (text: string) => void
		const old = new File(['{}'], 'old.json', { type: 'application/json' })
		const newer = new File(['{}'], 'new.json', { type: 'application/json' })
		Object.defineProperty(old, 'text', {
			value: () =>
				new Promise<string>(resolve => {
					finishOld = resolve
				}),
		})
		Object.defineProperty(newer, 'text', {
			value: () =>
				new Promise<string>(resolve => {
					finishNew = resolve
				}),
		})
		await userEvent.upload(input, old)
		expect(within(method).getByRole('status')).toHaveTextContent(
			'Reading backup',
		)
		expect(
			within(method).getByRole('button', { name: 'Choose backup' }),
		).toBeEnabled()
		await userEvent.upload(input, newer)
		await act(async () => finishOld('{"version":14}'))
		expect(within(method).getByRole('status')).toHaveTextContent(
			'Reading backup',
		)
		expect(props.onValidateImport).not.toHaveBeenCalled()
		await act(async () => finishNew('{"version":14}'))
		expect(
			within(method).queryByText(/Reading backup/),
		).not.toBeInTheDocument()
		expect(
			within(method).getByRole('group', { name: /new\.json/ }),
		).toBeVisible()
		expect(props.onValidateImport).toHaveBeenCalledOnce()
	})

	it('clears reading feedback for a newer local restore intent', async () => {
		renderPage()
		let finish!: (text: string) => void
		const old = new File(['{}'], 'old.json', { type: 'application/json' })
		Object.defineProperty(old, 'text', {
			value: () =>
				new Promise<string>(resolve => {
					finish = resolve
				}),
		})
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			old,
		)
		expect(screen.getByText(/Reading backup/)).toBeVisible()
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore local backup' }),
		)
		expect(screen.queryByText(/Reading backup/)).not.toBeInTheDocument()
		await act(async () => finish('{"version":14}'))
		expect(
			screen.getByRole('button', { name: 'Restore backup' }),
		).toBeVisible()
		expect(
			screen.queryByRole('button', { name: 'Import backup' }),
		).not.toBeInTheDocument()
	})

	it('keeps late export results separate from recovery feedback and shows both by their actions', async () => {
		let finishExport!: (saved: boolean) => void
		renderPage({
			onSaveExport: () =>
				new Promise(resolve => {
					finishExport = resolve
				}),
		})
		const creation = screen.getByRole('region', { name: 'Create backup' })
		const local = screen.getByRole('region', {
			name: 'From local recovery',
		})
		await userEvent.click(
			within(creation).getByRole('button', { name: 'Export settings' }),
		)
		await userEvent.click(
			within(local).getByRole('button', { name: 'Restore local backup' }),
		)
		await userEvent.click(
			within(local).getByRole('button', { name: 'Restore backup' }),
		)
		expect(within(local).getByRole('status')).toHaveTextContent(
			'Local backup restored.',
		)
		await act(async () => finishExport(true))
		expect(within(creation).getByRole('status')).toHaveTextContent(
			'Settings exported.',
		)
		expect(within(local).getByRole('status')).toHaveTextContent(
			'Local backup restored.',
		)
	})

	it('keeps the hidden file input out of the keyboard tab order', async () => {
		renderPage()
		const user = userEvent.setup()
		const choose = screen.getByRole('button', { name: 'Choose backup' })
		choose.focus()
		await user.tab()
		expect(
			screen.getByRole('button', { name: 'Restore local backup' }),
		).toHaveFocus()
	})

	it('returns focus to the file chooser after confirming an import, even on failure', async () => {
		const props = renderPage({
			onImport: vi.fn(() => ({ ok: false, error: 'Could not import.' })),
		})
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('settings.json'),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Import backup' }),
		)
		expect(props.onImport).toHaveBeenCalledOnce()
		expect(
			screen.getByRole('button', { name: 'Choose backup' }),
		).toHaveFocus()
		expect(
			within(
				screen.getByRole('region', { name: 'From a backup file' }),
			).getByRole('alert'),
		).toHaveTextContent('Could not import.')
	})

	it('returns focus to the local restore trigger after confirming', async () => {
		renderPage()
		const trigger = screen.getByRole('button', {
			name: 'Restore local backup',
		})
		await userEvent.click(trigger)
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore backup' }),
		)
		expect(trigger).toHaveFocus()
	})

	it('focuses a stable visible heading when the local backup becomes unavailable after restore', async () => {
		let available = true
		renderPage({
			hasLocalBackup: () => available,
			onRestore: () => {
				available = false
				return {
					ok: true,
					warning: 'The recovery copy could not be updated.',
				}
			},
		})
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore local backup' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore backup' }),
		)
		expect(
			screen.getByRole('button', { name: 'Restore local backup' }),
		).toBeDisabled()
		const local = screen.getByRole('region', {
			name: 'From local recovery',
		})
		expect(
			within(local).getByRole('heading', { name: 'From local recovery' }),
		).toHaveFocus()
		expect(within(local).getByRole('status')).toHaveTextContent(
			'Local backup restored.',
		)
		expect(within(local).getByRole('alert')).toHaveTextContent(
			'The recovery copy could not be updated.',
		)
	})

	it('places backup actions before the detailed contents and warns about exclusions next to recovery', () => {
		renderPage()
		const creation = screen.getByRole('region', { name: 'Create backup' })
		const recovery = screen.getByRole('region', {
			name: 'Recover settings',
		})
		const contents = screen.getByRole('region', {
			name: 'What a backup holds',
		})
		expect(
			creation.compareDocumentPosition(contents) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		expect(
			recovery.compareDocumentPosition(contents) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		expect(recovery).toHaveTextContent(
			/scan folders and tray behaviour.*Windows startup settings/,
		)
		const scopeNote = screen.getByText(
			'Settings only. Apps stay on your PC.',
		)
		expect(
			scopeNote.compareDocumentPosition(recovery) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		expect(recovery).toHaveTextContent('Choose a file or the local backup.')
	})

	it('ignores a file read that completes after a newer file was chosen', async () => {
		let finishOld!: (source: string) => void
		const old = new File(['{}'], 'old.json', { type: 'application/json' })
		Object.defineProperty(old, 'text', {
			value: () =>
				new Promise<string>(resolve => {
					finishOld = resolve
				}),
		})
		const { result } = renderHook(() =>
			usePreferencesBackup({
				onExport: () => '',
				onSaveExport: vi.fn(),
				onValidateImport: () => ({ ok: true }),
				onImport: () => ({ ok: true }),
				hasLocalBackup: () => true,
				onRestore: () => ({ ok: true }),
			}),
		)
		const event = (file: File) =>
			({
				target: { files: [file], value: '' },
			}) as unknown as ChangeEvent<HTMLInputElement>
		let pending!: Promise<void>
		act(() => {
			pending = result.current.selectImport(event(old))
		})
		await act(async () => {
			await result.current.selectImport(event(backupFile('new.json')))
		})
		expect(result.current.pending).toMatchObject({ name: 'new.json' })
		await act(async () => {
			finishOld('{"version":14}')
			await pending
		})
		expect(result.current.pending).toMatchObject({ name: 'new.json' })
	})

	it('ignores a late failure after requesting local recovery', async () => {
		let fail!: (reason: Error) => void
		const old = new File(['{}'], 'old.json', { type: 'application/json' })
		Object.defineProperty(old, 'text', {
			value: () =>
				new Promise<string>((_, reject) => {
					fail = reject
				}),
		})
		renderPage()
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			old,
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore local backup' }),
		)
		await act(async () => {
			fail(new Error('read failed'))
		})
		await waitFor(() =>
			expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
		)
		expect(
			screen.getByRole('button', { name: 'Restore backup' }),
		).toBeVisible()
	})

	it('accepts a synthetic history backup above the former one MiB limit', async () => {
		const source = JSON.stringify({
			version: 25,
			firstSeenAt: Object.fromEntries(
				Array.from({ length: 10000 }, (_, i) => [
					'preference:' + i.toString(16).padStart(64, '0'),
					1700000000000,
				]),
			),
			firstSeenVolumes: Object.fromEntries(
				Array.from({ length: 10000 }, (_, i) => [
					'preference:' + i.toString(16).padStart(64, '0'),
					'12345678',
				]),
			),
		})
		expect(source.length).toBeGreaterThan(1048576)
		const props = renderPage({ onExport: () => source })
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('large.json', source),
		)
		expect(
			await screen.findByRole('button', { name: 'Import backup' }),
		).toBeVisible()
		await userEvent.click(
			screen.getByRole('button', { name: 'Import backup' }),
		)
		expect(props.onImport).toHaveBeenCalledWith(source)
		await userEvent.click(
			screen.getByRole('button', { name: 'Export settings' }),
		)
		expect(props.onSaveExport).toHaveBeenCalledWith(source)
	})

	it('reports why an oversized export cannot be saved', async () => {
		const props = renderPage({ onExport: () => 'x'.repeat(8388609) })
		await userEvent.click(
			screen.getByRole('button', { name: 'Export settings' }),
		)
		expect(await screen.findByRole('alert')).toHaveTextContent('large')
		expect(props.onSaveExport).not.toHaveBeenCalled()
	})

	it('separates backup creation from recovery', () => {
		renderPage()

		expect(
			screen.getByRole('region', { name: 'Create backup' }),
		).toBeInTheDocument()
		const recovery = screen.getByRole('region', {
			name: 'Recover settings',
		})
		expect(within(recovery).getByText('From a backup file')).toBeVisible()
		expect(within(recovery).getByText('From local recovery')).toBeVisible()
		expect(
			screen.queryByRole('button', { name: 'Back to More' }),
		).not.toBeInTheDocument()
	})

	it('disables local recovery when no valid backup is available', () => {
		renderPage({ hasLocalBackup: () => false })

		expect(screen.getByText('Not available yet')).toBeVisible()
		expect(
			screen.getByRole('button', { name: 'Restore local backup' }),
		).toBeDisabled()
	})

	it('enables local recovery when a valid backup is available', () => {
		renderPage({ hasLocalBackup: () => true })

		expect(screen.getByText('Available')).toBeVisible()
		expect(
			screen.getByRole('button', { name: 'Restore local backup' }),
		).toBeEnabled()
	})

	// The file holds preferences only; naming what is inside is the one thing a reader needs
	// before pressing any of the three actions, and nothing here may claim data the store lacks.
	it('says what a backup holds and what it leaves out', () => {
		renderPage()

		const intro = screen.getByRole('region', {
			name: 'What a backup holds',
		})
		for (const item of [
			'Categories',
			'Favorites',
			'Hidden apps',
			'Scenarios',
			'Saved filters',
			'Catalog density',
		])
			expect(within(intro).getByText(item)).toBeInTheDocument()
		const recovery = screen.getByRole('region', {
			name: 'Recover settings',
		})
		const exclusions = within(recovery).getByText(
			/excludes.*Windows startup settings/i,
		)
		expect(
			exclusions.compareDocumentPosition(
				within(recovery).getByRole('button', { name: 'Choose backup' }),
			) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy()
		expect(screen.getAllByText(/Apps stay on your PC\./)).toHaveLength(1)
		expect(
			screen.getAllByText(/excludes.*Windows startup settings/i),
		).toHaveLength(1)
		// Scan folders and tray behaviour live in KesVio's own settings files, not in Windows; the
		// old copy sent people moving to a new PC to look for them in the wrong place.
		expect(recovery).toHaveTextContent(
			/scan folders and tray behaviour in KesVio/,
		)
		expect(recovery).not.toHaveTextContent(
			/tray behaviour are stored by Windows/,
		)
		expect(screen.queryByText(/Last backup/)).not.toBeInTheDocument()
	})

	it('uses the native Save as action and does not report a cancelled export as saved', async () => {
		let resolveExport: (saved: boolean) => void
		const onSaveExport = vi.fn(
			() =>
				new Promise<boolean>(resolve => {
					resolveExport = resolve
				}),
		)
		renderPage({ onSaveExport })

		const exportButton = screen.getByRole('button', {
			name: 'Export settings',
		})
		await userEvent.click(exportButton)

		expect(onSaveExport).toHaveBeenCalledWith('{"version":14}')
		expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
		resolveExport!(false)
		await waitFor(() => expect(exportButton).not.toBeDisabled())
		expect(screen.queryByText('Settings exported.')).not.toBeInTheDocument()
	})

	it('reports export success and failure only after the save action resolves', async () => {
		renderPage({
			onSaveExport: vi
				.fn<BackupRestorePageProps['onSaveExport']>()
				.mockResolvedValueOnce(true)
				.mockRejectedValueOnce(new Error('write failed')),
		})

		await userEvent.click(
			screen.getByRole('button', { name: 'Export settings' }),
		)
		expect(await screen.findByRole('status')).toHaveTextContent(
			'Settings exported.',
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Export settings' }),
		)
		expect(await screen.findByRole('alert')).toHaveTextContent(
			'Settings could not be exported.',
		)
	})

	it('validates a chosen backup and imports it only after confirmation', async () => {
		const props = renderPage()

		await userEvent.click(
			screen.getByRole('button', { name: 'Choose backup' }),
		)
		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('settings.json'),
		)

		expect(props.onValidateImport).toHaveBeenCalledWith('{"version":14}')
		expect(props.onImport).not.toHaveBeenCalled()
		expect(
			screen.getByText('Replace current settings with “settings.json”?'),
		).toBeInTheDocument()

		await userEvent.click(
			screen.getByRole('button', { name: 'Import backup' }),
		)

		expect(props.onImport).toHaveBeenCalledWith('{"version":14}')
		expect(await screen.findByRole('status')).toHaveTextContent(
			'Settings imported.',
		)
	})

	it('drops the import when the confirmation is cancelled', async () => {
		const props = renderPage()
		const trigger = screen.getByRole('button', { name: 'Choose backup' })

		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('settings.json'),
		)
		const confirmation = await screen.findByRole('group', {
			name: /Replace current settings with “settings\.json”/,
		})
		expect(confirmation).toHaveFocus()
		expect(
			within(confirmation).getByRole('button', { name: 'Cancel' }),
		).toHaveClass('border', 'hover:bg-(--surface-raised)')
		await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

		expect(props.onImport).not.toHaveBeenCalled()
		expect(trigger).toHaveFocus()
		expect(
			screen.queryByText(
				/^Replace current settings with “settings\.json”\?/,
			),
		).not.toBeInTheDocument()
	})

	it('shows the validation error and asks for nothing when the backup is invalid', async () => {
		const props = renderPage({
			onValidateImport: vi.fn(
				() => ({ ok: false, error: 'Not a KesVio backup.' }) as const,
			),
		})

		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('notes.json', '{"hello":1}'),
		)

		expect(await screen.findByRole('alert')).toHaveTextContent(
			'Not a KesVio backup.',
		)
		expect(
			screen.queryByRole('button', { name: 'Import backup' }),
		).not.toBeInTheDocument()
		expect(props.onImport).not.toHaveBeenCalled()
	})

	it('rejects an oversized backup before reading it', async () => {
		const readText = vi.fn(() => Promise.resolve('{"version":14}'))
		const props = renderPage()
		const file = new File(['{}'], 'oversized.json', {
			type: 'application/json',
		})
		Object.defineProperty(file, 'size', { value: 8_388_609 })
		Object.defineProperty(file, 'text', { value: readText })

		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			file,
		)

		expect(readText).not.toHaveBeenCalled()
		expect(props.onValidateImport).not.toHaveBeenCalled()
		expect(await screen.findByRole('alert')).toHaveTextContent(
			'The selected file is too large.',
		)
	})

	it('lets the same file be chosen again after a rejected pick', async () => {
		renderPage({
			onValidateImport: vi.fn(
				() => ({ ok: false, error: 'Bad.' }) as const,
			),
		})
		const input = screen.getByLabelText<HTMLInputElement>(
			'Choose settings backup',
		)

		await userEvent.upload(input, backupFile('settings.json'))

		expect(input.value).toBe('')
	})

	it('restores the local backup only after confirmation', async () => {
		const props = renderPage()
		const trigger = screen.getByRole('button', {
			name: 'Restore local backup',
		})

		await userEvent.click(trigger)
		expect(props.onRestore).not.toHaveBeenCalled()
		const confirmation = screen.getByRole('group', {
			name: /Replace current settings with the local backup/,
		})
		expect(confirmation).toHaveFocus()

		await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
		expect(trigger).toHaveFocus()

		await userEvent.click(trigger)

		await userEvent.click(
			screen.getByRole('button', { name: 'Restore backup' }),
		)

		expect(props.onRestore).toHaveBeenCalledOnce()
		expect(await screen.findByRole('status')).toHaveTextContent(
			'Local backup restored.',
		)
	})

	it('shows the restore error the store reports', async () => {
		renderPage({
			onRestore: vi.fn(
				() =>
					({
						ok: false,
						error: 'No local backup exists yet.',
					}) as const,
			),
		})

		await userEvent.click(
			screen.getByRole('button', { name: 'Restore local backup' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore backup' }),
		)

		expect(await screen.findByRole('alert')).toHaveTextContent(
			'No local backup exists yet.',
		)
	})

	// One question at a time: asking to restore while an import is waiting replaces it.
	it('keeps a single confirmation open', async () => {
		renderPage()

		await userEvent.upload(
			screen.getByLabelText('Choose settings backup'),
			backupFile('settings.json'),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Restore local backup' }),
		)

		expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(
			1,
		)
		expect(
			screen.queryByRole('button', { name: 'Import backup' }),
		).not.toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Restore backup' }),
		).toBeInTheDocument()
	})
})
