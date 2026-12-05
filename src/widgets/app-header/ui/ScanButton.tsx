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
			onPointerMove={scanSpotlight.onPointerMove}
			onPointerEnter={scanSpotlight.onPointerEnter}
			onPointerLeave={scanSpotlight.onPointerLeave}
			className={`icon-follows-color relative grid size-11 shrink-0 place-items-center rounded-xl focus-visible:outline-2 focus-visible:outline-(--accent) ${isRefreshing ? 'border border-(--border-neutral) bg-(--surface-raised) text-(--text-primary) hover:border-(--accent)' : 'utility-accent-button text-white'}`}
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
