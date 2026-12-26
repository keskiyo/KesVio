import { TriangleAlert } from 'lucide-react'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import type { ScenarioCloseWarningProps } from '../types'

export function ScenarioCloseWarning({
	appName,
	message,
	onConfirm,
	onCancel,
}: ScenarioCloseWarningProps) {
	return (
		<ConfirmDialog
			label={`Add ${appName} to the close list`}
			title={`Add ${appName} to the close list?`}
			description={message}
			confirmLabel="Add anyway"
			confirmIcon={TriangleAlert}
			closeLabel="Close app warning"
			onClose={onCancel}
			onConfirm={onConfirm}
		/>
	)
}
