import { History } from 'lucide-react'
import { PanelHeader } from '../../../../shared/ui/PanelHeader'
import { RECOVERY_SURFACE } from '../../data'
import { ImportRecoveryMethod } from './ImportRecoveryMethod'
import { LocalRecoveryMethod } from './LocalRecoveryMethod'
import type { RecoverySettingsCardProps } from './types'

export function RecoverySettingsCard({
	inputRef,
	pending,
	reading,
	feedback,
	localBackupAvailable,
	onSelect,
	onRequestRestore,
	onCancel,
	onConfirm,
}: RecoverySettingsCardProps) {
	return (
		<section aria-label="Recover settings" className={RECOVERY_SURFACE}>
			<PanelHeader
				icon={History}
				title="Recover settings"
				description="Choose a file or the local backup."
			/>
			<p className="mt-3 text-xs leading-5 text-(--text-muted)">
				Excludes scan folders and tray behaviour in KesVio, plus Windows
				startup settings.
			</p>
			<div className="mt-5 divide-y divide-(--border-neutral)">
				<ImportRecoveryMethod
					inputRef={inputRef}
					pending={pending}
					reading={reading}
					feedback={feedback}
					onSelect={onSelect}
					onCancel={onCancel}
					onConfirm={onConfirm}
				/>
				<LocalRecoveryMethod
					pending={pending}
					localBackupAvailable={localBackupAvailable}
					feedback={feedback}
					onRequestRestore={onRequestRestore}
					onCancel={onCancel}
					onConfirm={onConfirm}
				/>
			</div>
		</section>
	)
}
