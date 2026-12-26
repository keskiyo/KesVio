import { FolderSearch, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useSpotlight } from '../../../../shared/hooks/useSpotlight'
import { DANGER_ICON_BUTTON } from '../../../../shared/ui/buttonVariants'
import { ConfirmDialog } from '../../../../shared/ui/ConfirmDialog'
import { SpotlightLayer } from '../../../../shared/ui/SpotlightLayer'
import type { PathEditorProps } from '../../types'

export function PathEditor(props: PathEditorProps) {
	const spotlight = useSpotlight()
	const [removingPath, setRemovingPath] = useState<string | null>(null)
	const [value, setValue] = useState('')
	const revision = useRef(0)
	const pending = useRef(false)
	const [busy, setBusy] = useState(false)
	const latest = useRef<PathEditorProps | null>(props)
	useLayoutEffect(() => {
		latest.current = props
		return () => {
			latest.current = null
		}
	}, [props])
	function change(next: string) {
		revision.current++
		setValue(next)
	}
	async function submit(path: string, version: number) {
		const current = latest.current
		if (
			current &&
			!current.disabled &&
			(await current.onAdd(path)) &&
			latest.current &&
			revision.current === version
		)
			change('')
	}
	async function add(pick?: () => Promise<string | null>) {
		if (props.disabled || pending.current || (!pick && !value.trim()))
			return
		pending.current = true
		setBusy(true)
		const version = revision.current
		try {
			const path = pick ? await pick() : value.trim()
			if (!path || !latest.current || revision.current !== version) return
			if (pick) change(path)
			await submit(path, revision.current)
		} finally {
			pending.current = false
			if (latest.current) setBusy(false)
		}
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
						value={value}
						disabled={props.disabled}
						onChange={event => change(event.target.value)}
						onKeyDown={event => {
							if (
								event.key !== 'Enter' ||
								event.repeat ||
								event.nativeEvent.isComposing
							)
								return
							event.preventDefault()
							void add()
						}}
						onDoubleClick={() => void add(props.onBrowse)}
						placeholder="D:\\Apps"
						title="Double-click to browse for a folder"
						className="h-10 w-full rounded-xl border border-slate-200 bg-white/75 px-3 text-sm text-slate-800 outline-none focus:border-violet-400/55 focus:ring-3 focus:ring-violet-500/10"
					/>
				</div>
				<button
					type="button"
					aria-label={props.buttonLabel}
					disabled={props.disabled || busy || !value.trim()}
					onClick={() => void add()}
					className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--control-border) bg-(--surface-inset) text-(--text-secondary) transition-colors focus-visible:outline-2 focus-visible:outline-(--accent-strong) enabled:hover:border-(--control-hover) enabled:hover:bg-(--surface-raised) disabled:opacity-40 motion-reduce:transition-none"
				>
					{props.icon}
				</button>
				<button
					type="button"
					aria-label={props.browseLabel}
					disabled={props.disabled || busy}
					onClick={() => void add(props.onBrowse)}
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
							disabled={props.disabled}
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
					confirmDisabled={props.disabled}
					onClose={() => setRemovingPath(null)}
					onConfirm={() => {
						if (props.disabled) return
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
