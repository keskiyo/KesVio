import { FolderSearch, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSpotlight } from '../../../../shared/hooks/useSpotlight'
import { DANGER_ICON_BUTTON } from '../../../../shared/ui/buttonVariants'
import { ConfirmDialog } from '../../../../shared/ui/ConfirmDialog'
import { SpotlightLayer } from '../../../../shared/ui/SpotlightLayer'
import type { PathEditorProps } from '../../types'

export function PathEditor(props: PathEditorProps) {
	const spotlight = useSpotlight()
	const [removingPath, setRemovingPath] = useState<string | null>(null)
	function add() {
		const value = props.value.trim()
		if (!props.disabled && value) props.onAdd(value)
	}
	async function browse() {
		if (props.disabled) return
		const picked = await props.onBrowse()
		if (picked) props.onAdd(picked)
	}
	return (
		<div className="min-w-0">
			<label className="text-sm font-medium" htmlFor={props.label}>
				{props.label}
			</label>
			<div className="mt-2 flex gap-2">
				<div
					className="relative min-w-0 flex-1 rounded-xl"
					onPointerMove={spotlight.onPointerMove}
					onPointerEnter={spotlight.onPointerEnter}
					onPointerLeave={spotlight.onPointerLeave}
				>
					<SpotlightLayer size={150} />
					<input
						id={props.label}
						aria-label={props.label}
						value={props.value}
						disabled={props.disabled}
						onChange={event => props.onChange(event.target.value)}
						onKeyDown={event => {
							if (
								event.key !== 'Enter' ||
								event.repeat ||
								event.nativeEvent.isComposing
							)
								return
							event.preventDefault()
							add()
						}}
						onDoubleClick={() => void browse()}
						placeholder="D:\\Apps"
						title="Double-click to browse for a folder"
						className="h-10 w-full rounded-xl border border-slate-200 bg-white/75 px-3 text-sm text-slate-800 outline-none focus:border-violet-400/55 focus:ring-3 focus:ring-violet-500/10"
					/>
				</div>
				<button
					type="button"
					aria-label={props.buttonLabel}
					disabled={props.disabled || !props.value.trim()}
					onClick={add}
					className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--control-border) bg-(--surface-inset) text-(--text-secondary) transition-colors focus-visible:outline-2 focus-visible:outline-(--accent-strong) enabled:hover:border-(--control-hover) enabled:hover:bg-(--surface-raised) disabled:opacity-40 motion-reduce:transition-none"
				>
					{props.icon}
				</button>
				<button
					type="button"
					aria-label={props.browseLabel}
					disabled={props.disabled}
					onClick={() => void browse()}
					className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--control-border) bg-(--surface-inset) text-(--text-secondary) transition-colors focus-visible:outline-2 focus-visible:outline-(--accent-strong) enabled:hover:border-(--control-hover) enabled:hover:bg-(--surface-raised) disabled:opacity-40 motion-reduce:transition-none"
				>
					<FolderSearch size={16} aria-hidden="true" />
				</button>
			</div>
			<ul className="mt-2 space-y-1">
				{props.paths.map(path => (
					<li
						key={path}
						className="flex items-center gap-2 rounded-lg bg-slate-100/85 px-2.5 py-2 text-xs text-slate-600"
					>
						<code className="min-w-0 flex-1 truncate" title={path}>
							{path}
						</code>
						<button
							type="button"
							aria-label={`Remove ${path}`}
							onClick={() => setRemovingPath(path)}
							className={DANGER_ICON_BUTTON}
						>
							<Trash2 size={15} aria-hidden="true" />
						</button>
					</li>
				))}
			</ul>
			{removingPath && (
				<ConfirmDialog
					label={props.removeDialogTitle.replace(/\?$/, '')}
					title={props.removeDialogTitle}
					description={props.removeDialogDescription}
					confirmLabel="Remove folder"
					closeLabel="Close folder removal"
					onClose={() => setRemovingPath(null)}
					onConfirm={() => {
						const path = removingPath
						setRemovingPath(null)
						props.onRemove(path)
					}}
				>
					<code className="block text-xs break-all text-(--text-secondary)">
						{removingPath}
					</code>
				</ConfirmDialog>
			)}
		</div>
	)
}
