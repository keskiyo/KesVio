import { lazy, Suspense, useMemo } from 'react'
import { catalogPublishers } from '../../entities/app'
import { AppInfoDialog } from '../../features/view-app-details'
import { CommandPalette } from '../../features/command-palette'
import { InstallerLaunchDialog } from '../../features/launch-app'
import { SavedFilterDialog } from '../../features/manage-filters'
import { ScenarioRunDialog } from '../../features/manage-scenarios'
import { AppErrorBoundary } from '../AppErrorBoundary'
import type { AppDialogsProps } from '../types'

const TrayPinsDialog = lazy(() =>
	import('../../features/manage-tray-pins').then(module => ({
		default: module.TrayPinsDialog,
	})),
)

export function AppDialogs({
	appsClient,
	categories,
	dialogs,
	trayPins,
	paletteApps,
	paletteSuggestions,
	appLaunchStats,
	moveApp,
	paletteIconHydration,
	onLaunchElevated,
	scenarioLauncher,
	onCreateScenario,
	savedFilterEditor,
	onError,
}: AppDialogsProps) {
	const { appInfo, installerLaunch, palette } = dialogs
	const editing = dialogs.savedFilterEditor.state
	const editingFilter = editing?.filter ?? null
	const editorApps = editing ? savedFilterEditor.apps : null
	const publishers = useMemo(
		() => (editorApps ? catalogPublishers(editorApps) : []),
		[editorApps],
	)
	return (
		<AppErrorBoundary fallback={null} onError={onError}>
			{trayPins && dialogs.trayPins.open && (
				<Suspense fallback={null}>
					<TrayPinsDialog
						{...trayPins}
						onClose={dialogs.trayPins.close}
					/>
				</Suspense>
			)}
			{editing && (
				<Suspense fallback={null}>
					<SavedFilterDialog
						filter={editingFilter}
						publishers={publishers}
						onSave={(name, criteria) =>
							editingFilter
								? savedFilterEditor.onUpdate(
										editingFilter.id,
										name,
										criteria,
									)
								: savedFilterEditor.onCreate(name, criteria)
						}
						onDelete={
							editingFilter
								? () => {
										savedFilterEditor.onDelete(
											editingFilter.id,
										)
										dialogs.savedFilterEditor.close()
									}
								: undefined
						}
						onClose={dialogs.savedFilterEditor.close}
					/>
				</Suspense>
			)}
			{palette.open && (
				<CommandPalette
					apps={paletteApps}
					suggestions={paletteSuggestions}
					appLaunchStats={appLaunchStats}
					iconHydration={paletteIconHydration}
					scenarioSearch={scenarioLauncher}
					onLaunch={installerLaunch.requestLaunch}
					onLaunchElevated={onLaunchElevated}
					onClose={palette.close}
				/>
			)}
			{dialogs.scenarioLauncher.open && (
				<ScenarioRunDialog
					{...scenarioLauncher}
					onCreateScenario={onCreateScenario}
					onClose={dialogs.scenarioLauncher.close}
				/>
			)}
			{appInfo.app && (
				<Suspense fallback={null}>
					<AppInfoDialog
						app={appInfo.app}
						onMove={
							paletteApps.some(app => app.id === appInfo.app?.id)
								? moveApp
								: undefined
						}
						categories={categories}
						appsClient={appsClient}
						onClose={appInfo.close}
					/>
				</Suspense>
			)}
			{installerLaunch.app && (
				<InstallerLaunchDialog
					app={installerLaunch.app}
					pending={installerLaunch.pending}
					onCancel={installerLaunch.cancel}
					onConfirm={installerLaunch.confirm}
				/>
			)}
		</AppErrorBoundary>
	)
}
