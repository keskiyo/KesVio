import { AppWindow, X } from 'lucide-react'
import type { AppInfo } from '../../../entities/app'
import type { ScenarioTileRemoval } from '../types'

interface ScenarioTileContentProps {
	app: Pick<AppInfo, 'name' | 'iconBase64'>
	status?: 'Conflict' | 'Unavailable'
	remove?: ScenarioTileRemoval
}

export function ScenarioTileContent({
	app,
	status,
	remove,
}: ScenarioTileContentProps) {
	return (
		<>
			<span className="grid size-8 place-items-center">
				{app.iconBase64 ? (
					<img
						src={app.iconBase64}
						alt=""
						className={
							status
								? 'size-7 object-contain grayscale'
								: 'size-7 object-contain'
						}
						draggable={false}
					/>
				) : (
					<AppWindow
						size={20}
						aria-hidden="true"
						className="text-(--text-muted)"
					/>
				)}
			</span>
			<span className="w-full truncate text-center text-[0.6875rem] leading-4 text-(--text-primary)">
				{app.name}
			</span>
			{status && (
				<span className="text-[0.5625rem] leading-3 text-(--text-muted)">
					{status}
				</span>
			)}
			{remove && (
				<button
					type="button"
					aria-label={remove.label}
					disabled={remove.disabled}
					onClick={remove.onRemove}
					className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border border-(--border-neutral) bg-(--surface-raised) opacity-0 transition-opacity group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--accent-strong) disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
				>
					<X size={12} aria-hidden="true" />
				</button>
			)}
		</>
	)
}
