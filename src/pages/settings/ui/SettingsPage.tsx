import { Settings } from 'lucide-react'
import { useEffect } from 'react'
import {
	type SettingsArea,
	useSystemSettings,
} from '../../../features/edit-settings'
import { SettingsNavigation } from './components/SettingsNavigation'
import { CatalogSettings } from './sections/CatalogSettings'
import { GeneralSettings } from './sections/GeneralSettings'
import { KeyboardShortcuts } from './sections/KeyboardShortcuts'
import { UnclassifiedApps } from './sections/UnclassifiedApps/UnclassifiedApps'
import type { SettingsPageProps } from '../types'

export function SettingsPage({
	client,
	onFocusCatalog,
	density,
	onSetDensity,
	onForceFullScan,
	onResetCatalogCache,
	unclassifiedApps,
	categories,
	categoryOrder,
	onMoveApp,
	updater,
}: SettingsPageProps) {
	const {
		settings,
		error,
		errorArea,
		saving,
		confirming,
		setConfirming,
		forcing,
		resetting,
		saveScanSettings,
		setCloseBehavior,
		setGlobalShortcut,
		setStartupEnabled,
		addPath,
		removePath,
		forceFullScan,
		resetCatalogCache,
	} = useSystemSettings({ client, onForceFullScan, onResetCatalogCache })
	useEffect(() => {
		if (!onFocusCatalog) return
		const section = document.getElementById('settings-catalog')
		section?.focus({ preventScroll: true })
		const viewport = section?.closest<HTMLElement>('#catalog-scroll')
		if (section && viewport)
			viewport.scrollTo({
				top:
					viewport.scrollTop +
					section.getBoundingClientRect().top -
					viewport.getBoundingClientRect().top,
				behavior: 'instant',
			})
		onFocusCatalog()
	}, [onFocusCatalog])
	const areaError = (area: SettingsArea) =>
		error && errorArea === area ? (
			<p role="alert" className="mt-3 text-sm text-(--text-danger)">
				{error}
			</p>
		) : null
	return (
		<section
			aria-labelledby="settings-title"
			className="mx-auto max-w-3xl [overflow-anchor:none]"
		>
			<header className="sr-only lg:not-sr-only">
				<div className="mb-6 flex items-start gap-3">
					<Settings
						aria-hidden="true"
						className="mt-0.5 shrink-0"
						size={28}
					/>
					<div>
						<h1
							id="settings-title"
							className="text-2xl font-semibold"
						>
							Settings
						</h1>
						<p className="mt-1 text-sm text-(--text-muted)">
							Appearance, startup, discovery and updates.
						</p>
					</div>
				</div>
			</header>
			<SettingsNavigation maintenance={Boolean(onForceFullScan)} />
			<GeneralSettings
				settings={settings}
				updater={updater}
				saving={saving}
				density={density}
				onSetDensity={onSetDensity}
				onSetCloseBehavior={setCloseBehavior}
				onOpenGithub={client.openGithub}
				onOpenTelegram={client.openTelegram}
				onOpenAppsSettings={client.openAppsSettings}
				onSetStartupEnabled={setStartupEnabled}
			/>
			{areaError('settings')}
			<KeyboardShortcuts
				shortcut={settings?.shortcut ?? null}
				saving={saving}
				error={errorArea === 'shortcut' ? error : null}
				onSetGlobalShortcut={setGlobalShortcut}
			/>
			<CatalogSettings
				measureBrowserCache={client.measureBrowserCache}
				clearBrowserCache={client.clearBrowserCache}
				discovery={{
					settings,
					saving,
					onSaveScanSettings: saveScanSettings,
					onAddPath: addPath,
					onRemovePath: removePath,
					onPickFolder: client.pickFolder,
				}}
				maintenance={
					onForceFullScan
						? {
								forcing,
								resetting,
								confirming,
								canReset: Boolean(onResetCatalogCache),
								setConfirming,
								onForceFullScan: forceFullScan,
								onResetCatalogCache: resetCatalogCache,
							}
						: null
				}
			/>
			{areaError('discovery')}
			{areaError('maintenance')}
			{unclassifiedApps && categories && categoryOrder && onMoveApp && (
				<UnclassifiedApps
					apps={unclassifiedApps}
					categories={categories}
					categoryOrder={categoryOrder}
					onMoveApp={onMoveApp}
				/>
			)}
		</section>
	)
}
