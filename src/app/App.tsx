import { useCallback, useRef, useState } from 'react'
import { useStore } from 'zustand'
import {
	isCatalogView,
	joinHydrationIds,
	splitHydrationIds,
} from '../entities/app'
import {
	focusFirstLaunchTarget,
	useCardNavigation,
	useCatalogView,
} from '../widgets/catalog-content'
import {
	AppDrawer,
	AppSidebar,
	useCatalogNavigation,
	useDesktopNavigation,
} from '../widgets/sidebar-navigation'

import { AppShellChrome } from './layout/AppShellChrome'
import { AppToaster } from './layout/AppToaster'
import { Header, UtilityHeader } from '../widgets/app-header'
import { useAppFeedback } from './model/useAppFeedback'
import { useAppDerivations } from './model/useAppDerivations'
import { useCatalogDialogs } from './model/useCatalogDialogs'
import { useNavigationIdentity } from './model/useNavigationIdentity'
import { useNavigationProps } from './model/useNavigationProps'
import { usePreloadSecondaryPages } from './model/usePreloadSecondaryPages'
import { useRememberedView } from './model/useRememberedView'
import { AppDialogs } from './layout/AppDialogs'
import { AppViews } from './layout/AppViews'
import { useCatalogBootstrap } from './model/useCatalogBootstrap'
import { useDrawer } from './model/useDrawer'
import { useScenarioIntegration } from './model/useScenarioIntegration'
import { useSearchAccess } from './model/useSearchAccess'
import { useShortcutNotice } from './model/useShortcutNotice'
import { useTrayCatalogScan } from './model/useTrayCatalogScan'
import { useTrayFavorites } from './model/useTrayFavorites'
import { useTrayPins } from './model/useTrayPins'
import { useTraySearch } from './model/useTraySearch'
import { useTrayView } from './model/useTrayView'
import { useUpdateFailureNotice } from './model/useUpdateFailureNotice'
import { useWindowBackdrop } from './model/useWindowBackdrop'
import { useDriveScanOffers } from './model/useDriveScanOffers'

import { useGlobalShortcuts } from './model/useGlobalShortcuts'
import { useKeyboardLaunch } from './model/useKeyboardLaunch'
import { useStaleCopy } from '../features/stale-copy'
import { SavedFilters } from '../features/manage-filters'
import { useUpdater } from '../features/update-app'
import { AppStoreProvider } from './store/storeContext'
import type { AppProps } from './types'

const utilityTitles: Readonly<Record<string, string>> = {
	more: 'More',
	settings: 'Settings',
	scenarios: 'Scenarios',
	catalog_health: 'Catalog Health',
	backup_restore: 'Backup & Restore',
}

export function App({ store, systemClient, appsClient }: AppProps) {
	const state = useStore(store)
	const {
		activeView,
		error,
		hydrateVisibleIcons,
		initialize,
		isLoading,
		isRefreshing,
		preferencesPersisted,
	} = state
	const catalog = useCatalogView(state)
	const {
		catalogApps,
		counts,
		filteredApps,
		primaryApps,
		visibleHydrationIds,
	} = catalog
	const derivations = useAppDerivations({
		catalogApps,
		primaryApps,
		firstSeenAt: state.firstSeenAt,
		scenarios: state.scenarios,
		favoriteScenarioIds: state.favoriteScenarioIds,
	})
	const desktopNavigation = useDesktopNavigation()
	const drawer = useDrawer(desktopNavigation)
	const menuButtonRef = useRef<HTMLButtonElement>(null)
	const navigation = useCatalogNavigation({
		collapsedCategories: state.collapsedCategories,
		categoryOrder: state.categoryOrder,
		activeView,
		setActiveView: state.setActiveView,
		toggleCategory: state.toggleCategory,
		closeDrawer: drawer.close,
		isCatalogReady: !isLoading && isCatalogView(activeView),
	})
	const selectView = navigation.selectView
	const openCatalogHealth = useCallback(
		() => selectView('catalog_health'),
		[selectView],
	)
	const feedback = useAppFeedback({
		onLaunch: state.launch,
		onOpenFolder: appsClient.openAppFolder,
		onLaunchElevated: appsClient.launchAppElevated
			? state.launchElevated
			: undefined,
		onCanLaunchElevated: appsClient.canLaunchElevated,
		onRefresh: state.refresh,
		onFullScan: state.forceFullScan,
		onOpenCatalogHealth: openCatalogHealth,
		onUndo: state.undo,
	})
	const dialogs = useCatalogDialogs({
		systemClient,
		onLaunch: feedback.launch,
	})
	useRememberedView({ activeView, setActiveView: state.setActiveView })
	useShortcutNotice({ systemClient, selectView: navigation.selectView })
	usePreloadSecondaryPages(!isLoading)
	useWindowBackdrop(systemClient)
	useDriveScanOffers(systemClient, state.refresh)

	useCatalogBootstrap({
		initialize,
		error,
		isLoading,
		catalogGeneration: state.catalogGeneration,
		visibleHydrationIds:
			activeView === 'more'
				? joinHydrationIds([
						...splitHydrationIds(visibleHydrationIds),
						...derivations.recentApps.map(entry => entry.app.id),
					])
				: visibleHydrationIds,
		hydrateVisibleIcons,
	})

	const catalogActive = isCatalogView(activeView)
	const search = useSearchAccess({
		isCatalogView: catalogActive,
		setQuery: state.setQuery,
		selectView: navigation.selectView,
	})
	const catalogScrollRef = useRef<HTMLDivElement>(null)
	const [scrolled, setScrolled] = useState(false)
	const scrollToTop = () =>
		catalogScrollRef.current?.scrollTo({
			top: 0,
			behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)')
				.matches
				? 'instant'
				: 'smooth',
		})
	const focusResults = useCallback(
		() => focusFirstLaunchTarget(catalogScrollRef.current),
		[],
	)
	const keyboard = useKeyboardLaunch({
		query: state.query,
		deferredQuery: catalog.deferredQuery,
		results: filteredApps,
		catalogApps,
		hiddenAppIds: state.hiddenAppIds,
		hiddenAppIdentities: state.hiddenAppIdentities,
		fileActions: feedback.fileActions,
		onLaunch: dialogs.installerLaunch.requestLaunch,
		onFocusResults: focusResults,
	})
	useCardNavigation({
		containerRef: catalogScrollRef,
		onLeaveTop: search.focus,
		onElevate: keyboard.elevateById,
	})
	useGlobalShortcuts({
		onBack: navigation.canGoBack ? navigation.goBack : undefined,
		onToggleQuickLaunch: dialogs.palette.toggle,
		onToggleScenarios: dialogs.scenarioLauncher.toggle,
		onSearchFromShortcut: search.select,
		onFocusSearch: search.focus,
		onUndo: state.undoable ? feedback.undo : undefined,
	})

	const scenarios = useScenarioIntegration({
		state,
		catalogApps,
		appsClient,
		systemClient,
		onFinished: feedback.reportScenarioRun,
	})
	useTrayCatalogScan({
		systemClient,
		busy: isLoading || isRefreshing,
		onForceFullScan: state.forceFullScan,
		onOpenCatalogHealth: openCatalogHealth,
	})
	useTrayFavorites({
		systemClient,
		apps: state.apps,
		favoriteAppIds: state.favoriteAppIds,
		onLaunch: feedback.launch,
		selectView: navigation.selectView,
	})
	useTraySearch({
		systemClient,
		onSearch: search.select,
	})
	useTrayPins(systemClient, state.trayPins, primaryApps, state.scenarios)
	useTrayView(
		systemClient,
		view => {
			if (view !== 'quickLaunch') dialogs.palette.close()
			if (view !== 'scenarios') dialogs.scenarioLauncher.close()
			if (view === 'managePins') dialogs.trayPins.show()
			else if (view === 'quickLaunch') dialogs.palette.show()
			else if (view === 'scenarios') dialogs.scenarioLauncher.show()
			else openCatalogHealth()
		},
		view =>
			!dialogs.appInfo.app &&
			!dialogs.installerLaunch.app &&
			!dialogs.savedFilterEditor.state &&
			(!dialogs.trayPins.open || view === 'managePins'),
	)

	const { navigationProps, activeFilterChip } = useNavigationProps({
		state,
		catalog,
		derivations,
		navigation,
		dialogs,
	})

	const updater = useUpdater()
	const identity = useNavigationIdentity({ systemClient, updater })
	useUpdateFailureNotice({ systemClient, updater })
	const { dismiss: dismissStaleCopy, staleCopy } = useStaleCopy(systemClient)
	const showFilters =
		state.savedFilters.length > 0 || state.query.trim().length > 0
	function deleteFilter(id: string) {
		state.deleteSavedFilter(id)
		if (state.savedFilters.length === 1 && !state.query.trim()) {
			queueMicrotask(() =>
				search.searchInputRef.current?.focus({ preventScroll: true }),
			)
		}
	}

	return (
		<AppStoreProvider store={store}>
			<div
				data-density={state.catalogDensity}
				className="app-shell theme-graphite-surface flex h-screen flex-col overflow-hidden"
			>
				<AppShellChrome
					activityActive={state.isRefreshing}
					preferencesPersisted={preferencesPersisted}
					staleCopy={staleCopy}
					update={identity.update}
					installedVersion={identity.version}
					onGoBack={
						navigation.canGoBack ? navigation.goBack : undefined
					}
					onGoHome={navigation.goHome}
					systemClient={systemClient}
					onDismissStaleCopy={dismissStaleCopy}
				/>
				<div className="catalog-layout grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)]">
					{desktopNavigation && (
						<AppSidebar
							{...navigationProps}
							onOpenQuickLaunch={dialogs.palette.show}
						/>
					)}
					<div className="catalog-canvas row-span-2 grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-subgrid overflow-hidden">
						{catalogActive || desktopNavigation ? (
							<Header
								showCatalogTotal={activeView === 'all'}
								primaryAppCount={navigationProps.appCount}
								auxiliaryToolCount={counts.auxiliaryCount}
								visibleCount={filteredApps.length}
								query={catalogActive ? state.query : ''}
								isRefreshing={state.isRefreshing}
								scanProgress={state.scanProgress}
								activeFilter={
									catalogActive ? activeFilterChip : undefined
								}
								filterControl={
									catalogActive &&
									showFilters && (
										<SavedFilters
											filters={state.savedFilters}
											activeId={state.activeSavedFilterId}
											onSelect={id => {
												state.selectSavedFilter(id)
												navigation.selectView('all')
											}}
											onCreate={
												dialogs.savedFilterEditor.create
											}
											onDelete={deleteFilter}
										/>
									)
								}
								onQueryChange={value => {
									if (
										catalogActive &&
										catalogScrollRef.current?.scrollTop
									)
										catalogScrollRef.current.scrollTo({
											top: 0,
											behavior: 'instant',
										})
									search.changeQuery(value)
								}}
								onRefresh={feedback.refresh}
								onCancelScan={state.cancelScan}
								menuButtonRef={menuButtonRef}
								searchInputRef={search.searchInputRef}
								onOpenNavigation={drawer.onOpen}
								showMenu={!desktopNavigation}
								searchLaunch={
									catalogActive
										? keyboard.searchLaunch
										: undefined
								}
								onScrollToTop={
									scrolled ? scrollToTop : undefined
								}
							/>
						) : (
							<UtilityHeader
								title={utilityTitles[activeView]}
								menuButtonRef={menuButtonRef}
								showMenu={!desktopNavigation}
								onOpenNavigation={drawer.onOpen}
								onSearch={search.select}
								isRefreshing={state.isRefreshing}
								scanProgress={state.scanProgress}
								onRefresh={feedback.refresh}
								onCancelScan={state.cancelScan}
								onScrollToTop={
									scrolled ? scrollToTop : undefined
								}
							/>
						)}
						<div
							ref={catalogScrollRef}
							id="catalog-scroll"
							onScroll={event =>
								setScrolled(event.currentTarget.scrollTop > 200)
							}
							className="min-h-0 overflow-x-hidden overflow-y-auto"
						>
							<AppViews
								state={state}
								bestMatch={keyboard.bestMatch}
								catalog={catalog}
								derivations={derivations}
								navigation={navigation}
								scenarioRunner={scenarios.runner}
								dialogs={dialogs}
								updater={updater}
								systemClient={systemClient}
								onFirstScan={feedback.fullScan}
								onForceFullScan={feedback.confirmedFullScan}
								onRefreshCatalog={feedback.refresh}
								onOpenFolder={feedback.openFolder}
								fileActions={feedback.fileActions}
							/>
						</div>
					</div>
				</div>
				{drawer.mounted && !desktopNavigation && (
					<AppDrawer
						{...navigationProps}
						open={drawer.open}
						triggerRef={menuButtonRef}
						identity={{ version: identity.version, update: null }}
						onGoHome={navigation.goHome}
						onClose={drawer.close}
						onExited={drawer.onExited}
					/>
				)}
				<AppDialogs
					appsClient={appsClient}
					categories={state.categories}
					dialogs={dialogs}
					trayPins={{
						pins: state.trayPins,
						apps: primaryApps,
						scenarios: state.scenarios,
						onSave: state.setTrayPins,
					}}
					paletteApps={primaryApps}
					onLaunchElevated={app => void keyboard.elevate(app)}
					paletteSuggestions={catalog.paletteSuggestions}
					appLaunchStats={state.appLaunchStats}
					moveApp={state.moveApp}
					paletteIconHydration={{
						generation: state.catalogGeneration,
						request: hydrateVisibleIcons,
					}}
					scenarioLauncher={scenarios.launcher}
					onCreateScenario={() => {
						navigation.selectView('scenarios')
						dialogs.scenarioLauncher.requestCreation()
					}}
					savedFilterEditor={{
						apps: catalogApps,
						onCreate: state.createSavedFilter,
						onUpdate: state.updateSavedFilter,
						onDelete: deleteFilter,
					}}
					onError={dialogs.reportFailure}
				/>
				<AppToaster />
			</div>
		</AppStoreProvider>
	)
}
