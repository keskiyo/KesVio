import { SettingsToggle } from '../components/SettingsToggle'
import { FolderPlus, FolderX, HardDrive } from 'lucide-react'
import { PathEditor } from '../components/PathEditor'
import type { SettingsDiscoveryControlsProps } from '../../types'
import { SettingsSectionHeader } from '../components/SettingsSectionHeader'

export function SettingsDiscoveryControls({
	settings,
	saving,
	onSaveScanSettings,
	onAddPath,
	onRemovePath,
	onPickFolder,
}: SettingsDiscoveryControlsProps) {
	const disabled = !settings || saving

	return (
		<div className="border-b border-slate-200 p-5">
			<div className="flex items-start gap-4">
				<SettingsSectionHeader
					icon={HardDrive}
					title="Scan fixed drives"
					description="First scan and Force full scan. Refresh normally uses Windows sources and added folders."
				/>
				<SettingsToggle
					label="Scan fixed drives"
					checked={settings?.scanSettings.autoScanFixedDrives ?? true}
					disabled={disabled}
					onToggle={() =>
						settings &&
						void onSaveScanSettings({
							...settings.scanSettings,
							autoScanFixedDrives:
								!settings.scanSettings.autoScanFixedDrives,
						})
					}
				/>
			</div>

			<div className="mt-5">
				<p className="text-xs font-semibold tracking-[.14em] text-slate-500 uppercase">
					Fixed local drives
				</p>
				<div className="mt-2 flex flex-wrap gap-2">
					{settings?.fixedDrives.map(drive => (
						<code
							key={drive}
							className="rounded-lg border border-slate-200 bg-white/70 px-2.5 py-1 text-xs text-slate-600"
						>
							{drive}
						</code>
					))}
				</div>
			</div>

			<div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-2">
				<div className="min-w-0">
					<PathEditor
						label="Additional scan folder"
						buttonLabel="Add scan folder"
						browseLabel="Browse for scan folder"
						removeDialogTitle="Remove scan folder?"
						removeDialogDescription="KesVio will stop scanning this folder. The folder and its files stay on your computer."
						paths={settings?.scanSettings.includedPaths ?? []}
						icon={<FolderPlus size={16} aria-hidden="true" />}
						disabled={disabled}
						onAdd={value => onAddPath('includedPaths', value)}
						onBrowse={onPickFolder}
						onRemove={value => onRemovePath('includedPaths', value)}
					/>
					<p className="mt-2 text-xs leading-5 text-(--text-muted)">
						Drive replaced or reformatted? Remove and re-add its
						scan folder.
					</p>
				</div>
				<PathEditor
					label="Excluded folder"
					buttonLabel="Exclude folder"
					browseLabel="Browse for excluded folder"
					removeDialogTitle="Remove excluded folder?"
					removeDialogDescription="KesVio may scan this folder again. The folder and its files stay on your computer."
					paths={settings?.scanSettings.excludedPaths ?? []}
					icon={<FolderX size={16} aria-hidden="true" />}
					disabled={disabled}
					onAdd={value => onAddPath('excludedPaths', value)}
					onBrowse={onPickFolder}
					onRemove={value => onRemovePath('excludedPaths', value)}
				/>
			</div>
		</div>
	)
}
