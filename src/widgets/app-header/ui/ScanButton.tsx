import { RefreshCw, X } from 'lucide-react'
import { useSpotlight } from '../../../shared/hooks/useSpotlight'
import { SpotlightLayer } from '../../../shared/ui/SpotlightLayer'
import type { ScanButtonProps } from '../types'

export function ScanButton({
	isRefreshing,
	onRefresh,
	onCancelScan,
}: ScanButtonProps) {
	const scanSpotlight = useSpotlight()

	return (
		<button
			type="button"
			onClick={() => void (isRefreshing ? onCancelScan() : onRefresh())}
			aria-label={isRefreshing ? 'Cancel scan' : 'Scan for apps'}
			data-scanning={isRefreshing}
			onPointerMove={scanSpotlight.onPointerMove}
			onPointerEnter={scanSpotlight.onPointerEnter}
			onPointerLeave={scanSpotlight.onPointerLeave}
			className="toolbar-icon-button icon-follows-color relative"
		>
			<SpotlightLayer size={70} />
			{isRefreshing ? (
				<X size={18} aria-hidden="true" />
			) : (
				<RefreshCw size={18} aria-hidden="true" />
			)}
		</button>
	)
}
