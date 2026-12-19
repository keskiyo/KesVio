import { RefreshCw, X } from 'lucide-react'
import type { ScanButtonProps } from '../types'

export function ScanButton({
	isRefreshing,
	onRefresh,
	onCancelScan,
}: ScanButtonProps) {
	return (
		<button
			type="button"
			onClick={() => void (isRefreshing ? onCancelScan() : onRefresh())}
			aria-label={isRefreshing ? 'Cancel scan' : 'Scan for apps'}
			data-scanning={isRefreshing}
			className="toolbar-icon-button icon-follows-color relative"
		>
			{isRefreshing ? (
				<X size={18} aria-hidden="true" />
			) : (
				<RefreshCw size={18} aria-hidden="true" />
			)}
		</button>
	)
}
