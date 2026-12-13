import { displayVersion } from '../../lib/appMetadata'
import type { CardLabelProps } from './types'

export function CardLabel({
	name,
	version,
	launching,
	offline,
	showOfflineLabel = true,
}: CardLabelProps) {
	return (
		<span className="flex w-full flex-col items-center gap-0.5">
			<span
				title={name}
				data-offline={(offline && showOfflineLabel) || undefined}
				className={`app-card-name w-full font-semibold ${launching ? 'text-(--accent-strong)' : 'text-(--text-primary)'}`}
			>
				{launching ? 'Launching…' : name}
			</span>
			{offline && showOfflineLabel && (
				<span className="text-xs text-(--text-muted)">
					Drive not connected
				</span>
			)}
			{!offline && !launching && version && (
				<span
					title={`Version ${displayVersion(version)}`}
					className="app-card-version w-full truncate text-xs text-(--text-muted)"
				>
					v{displayVersion(version)}
				</span>
			)}
		</span>
	)
}
