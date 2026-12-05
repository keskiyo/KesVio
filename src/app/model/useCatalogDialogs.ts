import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { useInstallerLaunch } from '../../features/launch-app'
import { useAppInfoDialog } from '../../features/view-app-details'
import type { AppInfo, SavedFilter } from '../../entities/app'
import type { SystemClient } from '../../entities/system'

type SavedFilterEditorState = { filter: SavedFilter | null } | null

interface DialogOptions {
	systemClient: Pick<SystemClient, 'logClientError'>
	onLaunch(app: AppInfo): Promise<void>
}

export function useCatalogDialogs({ systemClient, onLaunch }: DialogOptions) {
	const [paletteOpen, setPaletteOpen] = useState(false)
	const [scenariosOpen, setScenariosOpen] = useState(false)
	const [scenarioCreationRequested, setScenarioCreationRequested] =
		useState(false)
	const [trayPinsOpen, setTrayPinsOpen] = useState(false)
	const [filterEditor, setFilterEditor] =
		useState<SavedFilterEditorState>(null)
	const appInfo = useAppInfoDialog()
	const installerLaunch = useInstallerLaunch(onLaunch)

	const reportFailure = useCallback(
		(kind: string, detail: string) => {
			toast.error('That panel could not be shown. Try again.')
			void systemClient
				.logClientError?.(kind, detail)
				.catch(() => undefined)
		},
		[systemClient],
	)

	return {
		appInfo,
		installerLaunch,
		palette: {
			open: paletteOpen,
			show: useCallback(() => setPaletteOpen(true), []),
			toggle: useCallback(() => setPaletteOpen(value => !value), []),
			close: useCallback(() => setPaletteOpen(false), []),
		},
		scenarioLauncher: {
			open: scenariosOpen,
			toggle: useCallback(() => setScenariosOpen(value => !value), []),
			show: useCallback(() => setScenariosOpen(true), []),
			close: useCallback(() => setScenariosOpen(false), []),
			creationRequested: scenarioCreationRequested,
			requestCreation: useCallback(() => {
				setScenariosOpen(false)
				setScenarioCreationRequested(true)
			}, []),
			clearCreationRequest: useCallback(
				() => setScenarioCreationRequested(false),
				[],
			),
		},
		trayPins: {
			open: trayPinsOpen,
			show: useCallback(() => setTrayPinsOpen(true), []),
			close: useCallback(() => setTrayPinsOpen(false), []),
		},
		savedFilterEditor: {
			state: filterEditor,
			create: useCallback(() => setFilterEditor({ filter: null }), []),
			edit: useCallback(
				(filter: SavedFilter) => setFilterEditor({ filter }),
				[],
			),
			close: useCallback(() => setFilterEditor(null), []),
		},
		reportFailure,
	}
}
