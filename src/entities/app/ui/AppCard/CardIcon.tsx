import { AppWindow, Loader2 } from 'lucide-react'
import type { CardIconProps } from './types'

export function CardIcon({ iconBase64, launching, badge }: CardIconProps) {
	return (
		<span className="app-card-icon relative grid shrink-0 place-items-center rounded-xl">
			<span>
				{iconBase64 ? (
					<img
						src={iconBase64}
						alt=""
						className="app-card-icon-image object-contain"
						draggable={false}
					/>
				) : (
					<AppWindow
						className="app-card-icon-image text-(--text-muted) transition-colors group-hover:text-(--accent-strong)"
						aria-hidden="true"
					/>
				)}
			</span>
			{launching && (
				<Loader2
					size={16}
					className="launch-indicator absolute -bottom-1 -left-1 rounded-full bg-(--surface-raised) text-(--accent-strong)"
					aria-hidden="true"
				/>
			)}
			{badge}
		</span>
	)
}
