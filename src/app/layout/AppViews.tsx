import { Suspense, useEffect, useMemo, useState } from 'react'
import { INSTALLERS_DOCS_CATEGORY, isCatalogView } from '../../entities/app'
import { CatalogPage } from '../../pages/catalog'
import { withDriveAvailability } from '../../entities/category'
import type { AppViewsProps } from '../types'
import { useDiscoveryNavigation } from '../model/useDiscoveryNavigation'
import { useCatalogReveal } from '../model/useCatalogReveal'
import {
	BackupRestorePage,
	CatalogHealthPage,
	MorePage,
	ScenariosPage,
	SettingsPage,
} from './lazyPages'

export function AppViews({
	state,
	bestMatch,
	catalog,
	derivations,
	navigation,
	scenarioRunner,
	dialogs,
	updater,
	systemClient,
	onFirstScan,
	onForceFullScan,
	onRefreshCatalog,
	onOpenFolder,
	fileActions,
}: AppViewsProps) {
	const [scanPromptDismissed, setScanPromptDismissed] = useState(false)
	const [setupScenarioId, setSetupScenarioId] = useState<string | null>(null)
	const { creationRequested, clearCreationRequest } = dialogs.scenarioLauncher
	useEffect(() => {
		if (state.activeView === 'scenarios') return
		clearCreationRequest()
		setSetupScenarioId(null)
	}, [state.activeView, clearCreationRequest])
	const { focusDiscovery, clearDiscoveryFocus, configureFolders } =
		useDiscoveryNavigation(() => navigation.selectView('settings'))
	const { reveal, revealAppId } = useCatalogReveal(
		state,
		catalog,
		navigation.selectView,
	)
	const moveCategories = useMemo(
		() => withDriveAvailability(state.categories, state.apps),
		[state.apps, state.categories],
	)
	const { catalogApps, counts, deferredQuery, filteredApps, morePreview } =
		catalog
	const { auxiliaryCount, hiddenCount, navigationCounts } = counts

	return (
		<main className="mx-auto w-full max-w-375 px-5 pt-7 pb-12 sm:px-8">
			<Suspense fallback={null}>
				{state.activeView === 'more' && (
					<MorePage
						auxiliaryCount={auxiliaryCount}
						hiddenCount={hiddenCount}
						installersDocsCount={
							navigationCounts.get(INSTALLERS_DOCS_CATEGORY) ?? 0
						}
						scenarioCount={state.scenarios.length}
						catalogDiagnostics={state.catalogDiagnostics}
						isRefreshing={state.isRefreshing}
						recentApps={derivations.recentApps}
						preview={morePreview}
						scenarioRun={{
							runningId: scenarioRunner.runningId,
							isScenarioRunning: scenarioRunner.isRunning,
							onRun: scenarioRunner.runById,
							onSetup: id => {
								setSetupScenarioId(id)
								navigation.selectView('scenarios')
							},
							onViewAll: dialogs.scenarioLauncher.show,
						}}
						onSelectView={navigation.selectView}
					/>
				)}
				{state.activeView === 'scenarios' && (
					<ScenariosPage
						scenarios={state.scenarios}
						apps={catalogApps}
						selectableApps={catalog.primaryApps}
						categories={state.categories}
						runningId={scenarioRunner.runningId}
						isScenarioRunning={scenarioRunner.isRunning}
						runProgress={scenarioRunner.progress}
						favoriteScenarioIds={state.favoriteScenarioIds}
						onBack={() => navigation.returnTo('more')}
						onCreate={state.createScenario}
						createRequested={creationRequested}
						setupScenarioId={setupScenarioId}
						onCreateRequestHandled={clearCreationRequest}
						onRename={state.renameScenario}
						onSetForceClose={state.setScenarioForceClose}
						onSetDriveTrigger={state.setScenarioDriveTrigger}
						onDelete={state.deleteScenario}
						onAddApp={state.addScenarioApp}
						onRemoveApp={state.removeScenarioApp}
						onRun={scenarioRunner.run}
						onToggleFavorite={state.toggleFavoriteScenario}
					/>
				)}
				{state.activeView === 'catalog_health' && (
					<CatalogHealthPage
						lastScanChanges={state.lastScanChanges}
						availableChangeIds={state.apps.map(app => app.id)}
						onOpenChangedApp={id => {
							const app = state.apps.find(
								entry => entry.id === id,
							)
							if (app) dialogs.appInfo.open(app)
						}}
						onRevealChangedApp={reveal}
						diagnostics={state.catalogDiagnostics}
						isRefreshing={state.isRefreshing}
						onRefresh={onRefreshCatalog}
						onPreviewDiagnostics={
							systemClient.previewDiagnosticsLog
						}
						onExportDiagnostics={systemClient.exportDiagnosticsLog}
						onBack={() => navigation.returnTo('more')}
					/>
				)}
				{state.activeView === 'backup_restore' && (
					<BackupRestorePage
						onExport={state.exportPreferences}
						onSaveExport={systemClient.savePreferencesBackup}
						onValidateImport={state.validatePreferencesImport}
						onImport={state.importPreferences}
						hasLocalBackup={state.hasPreferencesBackup}
						onRestore={state.restorePreferencesBackup}
						onBack={() => navigation.returnTo('more')}
					/>
				)}
				{state.activeView === 'settings' && (
					<SettingsPage
						client={systemClient}
						onFocusCatalog={
							focusDiscovery ? clearDiscoveryFocus : undefined
						}
						density={state.catalogDensity}
						onSetDensity={state.setCatalogDensity}
						onForceFullScan={onForceFullScan}
						onResetCatalogCache={state.resetCatalogCache}
						unclassifiedApps={derivations.unclassifiedApps}
						categories={state.categories}
						categoryOrder={state.categoryOrder}
						onMoveApp={state.moveApp}
						updater={updater}
					/>
				)}
				{isCatalogView(state.activeView) && (
					<CatalogPage
						showScanPrompt={
							!state.isLoading &&
							!state.hasCache &&
							!state.apps.length &&
							!scanPromptDismissed
						}
						scanPrompt={{
							isScanning: state.isRefreshing,
							onDismiss: () => setScanPromptDismissed(true),
							onScan: onFirstScan,
							onConfigureFolders: configureFolders,
						}}
						grid={{
							apps: filteredApps,
							installedApps: catalog.primaryApps,
							isLoading: state.isLoading,
							hasQuery: deferredQuery.trim().length > 0,
							searchQuery: state.query,
							bestMatch,
							diagnostics: state.catalogDiagnostics,
							isRefreshing: state.isRefreshing,
							activeView: state.activeView,
							searchScopeCounts: catalog.searchScopeCounts,
							onSelectView: navigation.selectView,
							onConfigureFolders: configureFolders,
							onCheckMissingApp: state.refresh,
							revealAppId,
							onClearFilter: state.activeSavedFilterId
								? () => state.selectSavedFilter(null)
								: undefined,
							onBack: () => navigation.returnTo('more'),
							categoryOrder: state.categoryOrder,
							categories: moveCategories,
							collapsedCategories: state.collapsedCategories,
							favoriteAppIds: state.favoriteAppIds,
							favoriteScenarios: {
								scenarios: derivations.favoriteScenarios,
								apps: catalogApps,
								runningId: scenarioRunner.runningId,
								isScenarioRunning: scenarioRunner.isRunning,
								onRun: scenarioRunner.runById,
								onToggleFavorite: state.toggleFavoriteScenario,
							},
							onToggleCategory: state.toggleCategory,
							onToggleFavorite: state.toggleFavorite,
							onMoveApp: state.moveApp,
							onLaunch: dialogs.installerLaunch.requestLaunch,
							onInfo: dialogs.appInfo.open,
							onOpenFolder,
							onManageInWindows: systemClient.openAppsSettings,
							fileActions,
							onHide: state.hideApp,
							onRestore: state.restoreApp,
							onRestoreAll: state.restoreApps,
							onPromoteAuxiliary: state.promoteAuxiliary,
							onDemoteAuxiliary: state.demoteAuxiliary,
							onRenameCategory: state.renameCategory,
							onDeleteCategory: state.deleteCategory,
						}}
					/>
				)}
			</Suspense>
		</main>
	)
}
