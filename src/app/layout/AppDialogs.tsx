import { lazy, Suspense, useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { appTargetIdentity, catalogPublishers } from '../../entities/app'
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
	catalogRecords,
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
	const { app: selected, close: closeAppInfo } = appInfo
	const stillCurrent =
		selected !== null &&
		catalogRecords.some(
			app =>
				app.id === selected.id &&
				appTargetIdentity(app) === appTargetIdentity(selected),
		)
	useEffect(() => {
		if (selected && !stillCurrent) {
			closeAppInfo()
			toast.info(
				'The application changed or is no longer in the catalog. Open its information again.',
			)
		}
	}, [selected, stillCurrent, closeAppInfo])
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
				<AppErrorBoundary
					fallback={null}
					onError={(kind, detail) => {
						onError?.(kind, detail)
						dialogs.scenarioLauncher.close()
						toast.error(
							'Could not open scenarios. Reload KesVio and try again.',
						)
					}}
				>
					<Suspense
						fallback={
							<p
								role="status"
								className="fixed right-4 bottom-4 z-500 rounded-lg border border-(--border-neutral) bg-(--surface-panel) px-4 py-2 text-sm text-(--text-primary)"
							>
								Opening scenarios…
							</p>
						}
					>
						<ScenarioRunDialog
							{...scenarioLauncher}
							onCreateScenario={onCreateScenario}
							onClose={dialogs.scenarioLauncher.close}
						/>
					</Suspense>
				</AppErrorBoundary>
			)}
			{selected && stillCurrent && (
				<Suspense fallback={null}>
					<AppInfoDialog
						app={selected}
						onMove={
							paletteApps.some(
								app =>
									app.id === selected.id &&
									appTargetIdentity(app) ===
										appTargetIdentity(selected),
							)
								? moveApp
								: undefined
						}
						categories={categories}
						appsClient={appsClient}
						onClose={closeAppInfo}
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
