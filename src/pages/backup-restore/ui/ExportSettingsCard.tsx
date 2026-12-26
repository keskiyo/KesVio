import { Download } from 'lucide-react'
import { ACTION_BUTTON_PRIMARY } from '../../../shared/ui/buttonVariants'
import { PanelHeader } from '../../../shared/ui/PanelHeader'
import { BACKUP_ACTIONS, BACKUP_SURFACE } from '../data'
import type { ExportSettingsCardProps } from '../types'
import { BackupFeedback } from './BackupFeedback'

export function ExportSettingsCard({
	exporting,
	feedback,
	onExport,
}: ExportSettingsCardProps) {
	return (
		<section aria-label="Create backup" className={BACKUP_SURFACE}>
			<PanelHeader
				icon={Download}
				title="Create backup"
				description="Save your settings as a JSON file."
			/>

			<div className={BACKUP_ACTIONS}>
				<button
					type="button"
					disabled={exporting}
					aria-busy={exporting}
					onClick={() => void onExport()}
					className={ACTION_BUTTON_PRIMARY}
				>
					<Download size={16} aria-hidden="true" />
					{exporting ? 'Saving…' : 'Export settings'}
				</button>
			</div>
			<BackupFeedback feedback={feedback} />
		</section>
	)
}
