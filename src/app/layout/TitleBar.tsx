import { ArrowLeft, Copy, Minus, Square, X } from 'lucide-react'
import { UpdatePill, type UpdatePillProps } from '../../features/update-app'
import { useWindowControls } from '../../shared/platform/window/useWindowControls'

interface TitleBarProps {
	update?: UpdatePillProps | null
	installedVersion?: string | null
	onGoBack?: () => void
}

export function TitleBar({
	update,
	installedVersion,
	onGoBack,
}: TitleBarProps) {
	const controls = useWindowControls()
	return (
		<div
			data-tauri-drag-region
			className="app-titlebar flex h-9 shrink-0 items-center pr-0.5 select-none"
		>
			{onGoBack && (
				<button
					type="button"
					aria-label="Go back"
					title="Go back"
					onClick={onGoBack}
					className="ml-1 grid h-8 w-11 shrink-0 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-700/70 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent)"
				>
					<ArrowLeft size={17} aria-hidden="true" />
				</button>
			)}
			{update ? (
				<UpdatePill
					{...update}
					currentVersion={installedVersion}
					className="ml-2 max-w-[calc(100%-12rem)] min-w-0"
				/>
			) : installedVersion ? (
				<span
					data-tauri-drag-region
					title={`Installed version v${installedVersion}`}
					className="ml-2 max-w-[calc(100%-12rem)] min-w-0 truncate px-1 text-xs font-medium text-(--text-muted) tabular-nums"
				>
					v{installedVersion}
				</span>
			) : null}
			<div
				data-tauri-drag-region
				className="min-w-3 flex-1 self-stretch"
			/>
			<div className="flex items-center">
				<button
					type="button"
					aria-label="Minimize"
					onClick={controls.minimize}
					className="grid h-9 w-11 place-items-center text-slate-400 transition-colors hover:bg-slate-700/70 hover:text-white"
				>
					<Minus size={15} aria-hidden="true" />
				</button>
				<button
					type="button"
					aria-label={controls.maximized ? 'Restore' : 'Maximize'}
					onClick={controls.toggleMaximize}
					className="grid h-9 w-11 place-items-center text-slate-400 transition-colors hover:bg-slate-700/70 hover:text-white"
				>
					{controls.maximized ? (
						<Copy size={12} aria-hidden="true" />
					) : (
						<Square size={11} aria-hidden="true" />
					)}
				</button>
				<button
					type="button"
					aria-label="Close"
					onClick={controls.close}
					className="grid h-9 w-11 place-items-center text-slate-500 transition-colors hover:bg-red-500/65 hover:text-white"
				>
					<X size={16} aria-hidden="true" />
				</button>
			</div>
		</div>
	)
}
