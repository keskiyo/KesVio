import { DatabaseBackup } from 'lucide-react'
import { CatalogViewHeader } from '../../../widgets/catalog-content'
import { usePreferencesBackup } from '../model/usePreferencesBackup'
import type { PreferencesBackupActions } from '../types'
import { BackupContents } from './BackupContents'
import { ExportSettingsCard } from './ExportSettingsCard'
import { RecoverySettingsCard } from './RecoverySettingsCard/RecoverySettingsCard'

export function BackupRestorePage(actions: PreferencesBackupActions) {
	const backup = usePreferencesBackup(actions)
	return (
		<section
			aria-labelledby="backup-restore-title"
			className="@container mx-auto w-full max-w-4xl"
		>
			<CatalogViewHeader
				icon={DatabaseBackup}
				title="Backup & Restore"
				titleId="backup-restore-title"
				description="Settings only. Apps stay on your PC."
			/>
			<div className="grid items-start gap-4 @min-[48rem]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] @min-[48rem]:grid-rows-[auto_1fr]">
				<ExportSettingsCard
					exporting={backup.exporting}
					feedback={backup.exportFeedback}
					onExport={backup.exportSettings}
				/>
				<div className="min-w-0 @min-[48rem]:col-start-2 @min-[48rem]:row-span-2 @min-[48rem]:row-start-1">
					<RecoverySettingsCard
						inputRef={backup.inputRef}
						pending={backup.pending}
						reading={backup.reading}
						feedback={backup.recoveryFeedback}
						localBackupAvailable={backup.localBackupAvailable}
						onSelect={backup.selectImport}
						onRequestRestore={backup.requestRestore}
						onCancel={backup.cancelPending}
						onConfirm={backup.confirmPending}
					/>
				</div>
				<div className="min-w-0 @min-[48rem]:col-start-1 @min-[48rem]:row-start-2">
					<BackupContents />
				</div>
			</div>
		</section>
	)
}
