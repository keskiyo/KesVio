import { useEffect, useRef, useState } from 'react'
import { toAppClientError } from '../../../shared/api/tauri/errors'
import { useCatalogMaintenance } from './useCatalogMaintenance'
import { useSettingsFeedback } from './useSettingsFeedback'
import type { SettingsArea } from './useSettingsFeedback'
import type {
	GlobalShortcutBinding,
	ScanSettings,
	SystemClient,
	SystemSettings,
} from '../../../entities/system'

interface Options {
	client: SystemClient
	onForceFullScan?: () => Promise<void>
	onResetCatalogCache?: () => Promise<void>
}

type PathKind = 'includedPaths' | 'excludedPaths'

export function useSystemSettings({
	client,
	onForceFullScan,
	onResetCatalogCache,
}: Options) {
	const [settings, setSettings] = useState<SystemSettings | null>(null)
	const [saving, setSaving] = useState(false)
	const savingRef = useRef(false)
	const { error, errorArea, reportError, clearError } = useSettingsFeedback()
	const maintenance = useCatalogMaintenance({
		reporter: { reportError, clearError },
		onForceFullScan,
		onResetCatalogCache,
	})

	useEffect(() => {
		let active = true
		let latestScanSettings: ScanSettings | undefined
		const stop = client.onScanSettingsChanged?.(scanSettings => {
			if (!active) return
			latestScanSettings = scanSettings
			setSettings(current =>
				current ? { ...current, scanSettings } : current,
			)
		})
		client
			.getSettings()
			.then(value => {
				if (active)
					setSettings(
						value && latestScanSettings
							? { ...value, scanSettings: latestScanSettings }
							: value,
					)
			})
			.catch(reason => {
				if (active)
					reportError('settings', toAppClientError(reason).message)
			})
		return () => {
			active = false
			stop?.()
		}
	}, [client, reportError])

	async function persist(
		area: SettingsArea,
		apply: () => Promise<Partial<SystemSettings>>,
	) {
		if (!settings || savingRef.current) return false
		savingRef.current = true
		setSaving(true)
		clearError()
		try {
			const patch = await apply()
			setSettings(current =>
				current ? { ...current, ...patch } : current,
			)
			return true
		} catch (reason) {
			reportError(area, toAppClientError(reason).message)
			return false
		} finally {
			savingRef.current = false
			setSaving(false)
		}
	}

	async function saveScanSettings(next: ScanSettings) {
		return persist('discovery', async () => ({
			scanSettings: await client.setScanSettings(next),
		}))
	}

	async function setCloseBehavior(hideToTray: boolean) {
		await persist('settings', async () => ({
			hideToTrayOnClose: await client.setCloseBehavior(hideToTray),
		}))
	}

	async function setGlobalShortcut(binding: GlobalShortcutBinding) {
		await persist('shortcut', async () => ({
			shortcut: await client.setGlobalShortcut(binding),
		}))
	}

	async function setStartupEnabled(enabled: boolean) {
		await persist('settings', async () => ({
			startupEntry: await client.setStartupEnabled(enabled),
		}))
	}

	async function addPath(kind: PathKind, value: string) {
		const trimmed = value.trim()
		if (!settings || !trimmed || savingRef.current) return false
		if (
			settings.scanSettings[kind].some(
				path => path.toLowerCase() === trimmed.toLowerCase(),
			)
		)
			return true
		return saveScanSettings({
			...settings.scanSettings,
			[kind]: [...settings.scanSettings[kind], trimmed],
		})
	}

	function removePath(kind: PathKind, value: string) {
		if (!settings) return
		void saveScanSettings({
			...settings.scanSettings,
			[kind]: settings.scanSettings[kind].filter(path => path !== value),
		})
	}

	return {
		settings,
		error,
		errorArea,
		saving,
		saveScanSettings,
		setCloseBehavior,
		setGlobalShortcut,
		setStartupEnabled,
		addPath,
		removePath,
		...maintenance,
	}
}
