import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CatalogRevealContext } from '../../../../src/widgets/catalog-content/model/catalogRevealContext'
import { useRevealCardFocus } from '../../../../src/widgets/catalog-content/model/useRevealCardFocus'
import { InstallersDocsGrid } from '../../../../src/widgets/catalog-content/ui/InstallersDocsGrid/InstallersDocsGrid'
import type { AppInfo } from '../../../../src/entities/app'

vi.mock('../../../../src/features/launch-app/model/useIsLaunching', () => ({
	useIsLaunching: () => false,
}))

function entry(id: string, extra: Partial<AppInfo>): AppInfo {
	return {
		id,
		name: id,
		path: `E:\\Shared\\Programs\\Downloads\\${id}.exe`,
		iconBase64: null,
		artifactKind: 'installer',
		category: 'installers_docs',
		launchKind: 'executable',
		sourceKind: 'portable',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		...extra,
	}
}

function viewProps(apps: AppInfo[], installedApps: AppInfo[] = []) {
	return {
		apps,
		installedApps,
		hasQuery: false,
		categoryOrder: ['installers_docs'],
		categories: [
			{
				id: 'installers_docs',
				label: 'Installers & Docs',
				builtIn: true,
			},
		],

		onLaunch: vi.fn().mockResolvedValue(undefined),
		onMoveApp: vi.fn(),
		onInfo: vi.fn(),
		onManageInWindows: vi.fn(),
		fileActions: {
			openFolder: vi.fn().mockResolvedValue(undefined),
			copyPath: vi.fn(),
		},
		onHide: vi.fn(),
		onRestore: vi.fn(),
		onDemoteAuxiliary: vi.fn(),
	}
}

function view(apps: AppInfo[], installedApps: AppInfo[] = []) {
	const props = viewProps(apps, installedApps)
	render(<InstallersDocsGrid {...props} />)
	return props
}

function ScanReveal({
	id,
	...props
}: ReturnType<typeof viewProps> & { id?: string }) {
	useRevealCardFocus(id)
	return (
		<CatalogRevealContext.Provider value={id}>
			<InstallersDocsGrid {...props} />
		</CatalogRevealContext.Provider>
	)
}

describe('Installers & Docs rows', () => {
	it('names opening a document separately from running an installer and keeps offline targets disabled', async () => {
		const props = view([
			entry('Setup', {}),
			entry('Manual', {
				artifactKind: 'documentation',
				path: 'E:\\Docs\\Manual.pdf',
			}),
			entry('Offline manual', {
				artifactKind: 'documentation',
				path: 'F:\\Offline.pdf',
				targetAvailability: 'target.unverifiable.unmounted_volume',
			}),
		])
		await userEvent.click(
			screen.getByRole('button', { name: 'Run installer Setup' }),
		)
		await userEvent.click(
			screen.getByRole('button', { name: 'Open document Manual' }),
		)
		const offline = screen.getByRole('button', {
			name: 'Offline manual: drive not connected',
		})
		expect(offline).toBeDisabled()
		await userEvent.click(offline)
		expect(props.onLaunch.mock.calls).toEqual([
			[props.apps[0]],
			[props.apps[1]],
		])
	})
	it('reveals an older version beyond the first batch and preserves collapse and expansion', async () => {
		const entries = Array.from({ length: 61 }, (_, i) =>
			entry('editor-' + (i + 1), {
				name: 'Editor ' + (i + 1) + '.0',
				version: i + 1 + '.0',
			}),
		)
		const props = viewProps(entries)
		render(<ScanReveal {...props} id="editor-1" />)
		await waitFor(() =>
			expect(
				screen.getByRole('button', {
					name: 'Run installer Editor 1.0',
				}),
			).toHaveFocus(),
		)
		expect(screen.getAllByRole('article')).toHaveLength(50)
		expect(
			screen.getByRole('button', { name: 'Show 11 more' }),
		).toBeVisible()
		const toggle = screen.getByRole('button', {
			name: 'Hide 60 older versions of Editor 61.0',
		})
		await userEvent.click(toggle)
		expect(toggle).toHaveAttribute('aria-expanded', 'false')
		expect(toggle).toHaveFocus()
		await userEvent.click(toggle)
		expect(toggle).toHaveAttribute('aria-expanded', 'true')
		expect(
			screen.getByRole('button', { name: 'Run installer Editor 1.0' }),
		).toBeVisible()
	})

	// The full path in a monospace line was the loudest part of every row and still cut off
	// the folder that mattered; the row names the folder and keeps the path in its tooltip.
	it('names the folder instead of printing the full path', () => {
		view([entry('7-Zip Setup', { publisher: 'Igor Pavlov' })])

		const folder = screen.getByTitle(
			'E:\\Shared\\Programs\\Downloads\\7-Zip Setup.exe',
		)
		expect(folder).toHaveTextContent('Downloads')
		expect(screen.getByRole('article')).not.toHaveTextContent('E:\\Shared')
	})

	it('opens the folder from a visible action on the row', async () => {
		const props = view([entry('Editor Setup', {})])

		await userEvent.click(
			screen.getByRole('button', {
				name: 'Open the folder of Editor Setup',
			}),
		)

		expect(props.fileActions.openFolder).toHaveBeenCalledWith(props.apps[0])
	})

	// An installer for a version older than the one installed is safe to delete, which is the
	// question someone cleaning Downloads is asking.
	it('marks an installer that is older than the installed program', () => {
		view(
			[
				entry('7-Zip', { version: '23.01', publisher: 'Igor Pavlov' }),
				entry('Fresh Tool', { version: '2.0', publisher: 'Maker' }),
			],
			[
				entry('7-Zip installed', {
					name: '7-Zip',
					artifactKind: 'application',
					version: '25.01',
					publisher: 'Igor Pavlov',
				}),
				entry('Fresh installed', {
					name: 'Fresh Tool',
					artifactKind: 'application',
					version: '1.0',
					publisher: 'Maker',
				}),
			],
		)

		const [sevenZip, fresh] = screen.getAllByRole('article')
		expect(sevenZip).toHaveTextContent('Installed 25.01 is newer')
		expect(fresh).not.toHaveTextContent('is newer')
	})

	it('does not compare an installer whose publisher is unknown', () => {
		view(
			[entry('7-Zip', { version: '23.01' })],
			[
				entry('7-Zip installed', {
					name: '7-Zip',
					artifactKind: 'application',
					version: '25.01',
					publisher: 'Igor Pavlov',
				}),
			],
		)

		expect(screen.getByRole('article')).not.toHaveTextContent('is newer')
	})

	it('launches and opens the folder of the selected installer version', async () => {
		const props = view([
			entry('Shark 1', {
				name: 'Attack Shark Software 1.0',
				publisher: 'Shark',
				version: '1.0',
			}),
			entry('Shark 2', {
				name: 'Attack Shark Software 1.2',
				publisher: 'Shark',
				version: '1.2',
			}),
		])

		expect(screen.getAllByRole('article')).toHaveLength(1)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Show 1 older version of Attack Shark Software 1.2',
			}),
		)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Run installer Attack Shark Software 1.0',
			}),
		)
		await userEvent.click(
			screen.getByRole('button', {
				name: 'Open the folder of Attack Shark Software 1.0',
			}),
		)
		expect(props.onLaunch).toHaveBeenCalledWith(props.apps[0])
		expect(props.fileActions.openFolder).toHaveBeenCalledWith(props.apps[0])
	})

	it('reopens the correct branch and focuses the requested version for each scan reveal', async () => {
		const props = viewProps([
			entry('editor-1', { name: 'Editor 1.0', version: '1.0' }),
			entry('editor-2', { name: 'Editor 2.0', version: '2.0' }),
			entry('editor-3', { name: 'Editor 3.0', version: '3.0' }),
			entry('reader-1', { name: 'Reader 1.0', version: '1.0' }),
			entry('reader-2', { name: 'Reader 2.0', version: '2.0' }),
		])
		const { rerender } = render(<ScanReveal {...props} id="editor-1" />)
		await waitFor(() =>
			expect(
				screen.getByRole('button', {
					name: 'Run installer Editor 1.0',
				}),
			).toHaveFocus(),
		)
		const toggle = screen.getByRole('button', {
			name: 'Hide 2 older versions of Editor 3.0',
		})
		await userEvent.click(toggle)
		expect(toggle).toHaveAttribute('aria-expanded', 'false')

		rerender(<ScanReveal {...props} id="editor-2" />)
		await waitFor(() =>
			expect(
				screen.getByRole('button', {
					name: 'Run installer Editor 2.0',
				}),
			).toHaveFocus(),
		)
		expect(toggle).toHaveAttribute('aria-expanded', 'true')
		expect(
			screen.getByRole('button', {
				name: 'Show 1 older version of Reader 2.0',
			}),
		).toHaveAttribute('aria-expanded', 'false')
	})
})
