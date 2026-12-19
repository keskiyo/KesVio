import type { ReactNode } from 'react'
import type { MaintenanceConfirmation } from '../../features/edit-settings'
import type { UpdaterState } from '../../features/update-app'
import type { AppInfo, CatalogDensity } from '../../entities/app'
import type { AppCategory, CategoryDefinition } from '../../entities/category'
import type {
	GlobalShortcutBinding,
	GlobalShortcutStatus,
	ScanSettings,
	StartupEntryState,
	SystemClient,
	SystemSettings,
} from '../../entities/system'

export type ScanPathKind = 'includedPaths' | 'excludedPaths'

export type SettingsSectionIcon = (props: {
	size?: number
	'aria-hidden'?: boolean | 'true' | 'false'
}) => ReactNode

export interface SettingsSectionHeaderProps {
	icon: SettingsSectionIcon
	title: string
	description: ReactNode
}

export interface SettingsRowProps extends SettingsSectionHeaderProps {
	children: ReactNode
}

export interface DensityControlProps {
	density: CatalogDensity
	onSelect(density: CatalogDensity): void
}

export interface CatalogDensityRowProps {
	density: CatalogDensity
	onSetDensity(density: CatalogDensity): void
}

export interface SettingsPageProps {
	client: SystemClient
	onFocusCatalog?(): void
	density: CatalogDensity
	onSetDensity(density: CatalogDensity): void
	onForceFullScan?: () => Promise<void>
	onResetCatalogCache?: () => Promise<void>
	unclassifiedApps?: AppInfo[]
	categories?: CategoryDefinition[]
	categoryOrder?: AppCategory[]
	onMoveApp?(appId: string, category: AppCategory): void
	updater: UpdaterState
}

export interface GeneralSettingsProps {
	settings: SystemSettings | null
	updater: UpdaterState
	saving: boolean
	density: CatalogDensity
	onSetDensity(density: CatalogDensity): void
	onSetCloseBehavior(hideToTray: boolean): Promise<void>
	onOpenGithub: SystemClient['openGithub']
	onOpenTelegram: SystemClient['openTelegram']
	onOpenAppsSettings: SystemClient['openAppsSettings']
	onSetStartupEnabled(enabled: boolean): Promise<void>
}

export interface KeyboardShortcutsProps {
	shortcut: GlobalShortcutStatus | null
	saving: boolean
	error: string | null
	onSetGlobalShortcut(binding: GlobalShortcutBinding): Promise<void>
}

export interface GlobalShortcutRowProps {
	shortcut: GlobalShortcutStatus | null
	saving: boolean
	error: string | null
	onSetGlobalShortcut(binding: GlobalShortcutBinding): Promise<void>
}

export interface StartupSettingsRowProps {
	startupEntry: StartupEntryState | null
	saving: boolean
	onSetStartupEnabled(enabled: boolean): Promise<void>
}

export interface CatalogMaintenanceProps {
	forcing: boolean
	resetting: boolean
	confirming: MaintenanceConfirmation
	canReset: boolean
	setConfirming(value: MaintenanceConfirmation): void
	onForceFullScan(): Promise<void>
	onResetCatalogCache(): Promise<void>
}

export interface CatalogSettingsProps {
	measureBrowserCache?: SystemClient['measureBrowserCache']
	clearBrowserCache?: SystemClient['clearBrowserCache']
	discovery: SettingsDiscoveryControlsProps
	maintenance: CatalogMaintenanceProps | null
}

export interface SettingsDiscoveryControlsProps {
	settings: SystemSettings | null
	saving: boolean
	onSaveScanSettings(settings: ScanSettings): Promise<void>
	onAddPath(kind: ScanPathKind, value: string): void
	onRemovePath(kind: ScanPathKind, value: string): void
	onPickFolder(): Promise<string | null>
}

export interface SettingsUpdateControlsProps {
	updater: UpdaterState
	onOpenGithub(): Promise<void>
	onOpenTelegram(): Promise<void>
}

export interface PathEditorProps {
	label: string
	buttonLabel: string
	browseLabel: string
	removeDialogTitle: string
	removeDialogDescription: string
	value: string
	paths: string[]
	icon: ReactNode
	disabled: boolean
	onChange(value: string): void
	onAdd(value: string): void
	onBrowse(): Promise<string | null>
	onRemove(value: string): void
}

export interface SettingsToggleProps {
	label: string
	checked: boolean
	disabled?: boolean
	onToggle(): void
}
