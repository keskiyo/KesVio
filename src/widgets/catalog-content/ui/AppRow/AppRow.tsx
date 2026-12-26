import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { EllipsisVertical, Folder } from 'lucide-react'
import { memo, useCallback, useRef, useState } from 'react'
import { useIsLaunching } from '../../../../features/launch-app'
import { AppActionsMenu } from '../../../../features/app-actions'
import { CardIcon, isCatalogArtifact } from '../../../../entities/app'
import { keepFocusNearRemovedItem } from '../../../../shared/lib/focus'
import { parentFolderName } from '../../../../shared/lib/paths'
import { rowMenuButtonClass } from './data'
import type { AppRowProps } from './types'

function ignoreHide() {}

function AppRowComponent({
	app,
	categories,
	categoryOrder,
	isHidden,
	onLaunch,
	onMove,
	onInfo,
	onManageInWindows,
	fileActions,
	onHide = ignoreHide,
	onDemote,
	chips,
	actions,
}: AppRowProps) {
	const [menuOpen, setMenuOpen] = useState(false)
	const launching = useIsLaunching(app.id)
	const manageRef = useRef<HTMLButtonElement | null>(null)
	const closeMenu = useCallback(() => {
		setMenuOpen(false)
		const trigger = manageRef.current
		trigger?.focus()
		const row = trigger?.closest('article')
		keepFocusNearRemovedItem(row, row?.closest('.app-version-group'))
	}, [])
	const artifact = isCatalogArtifact(app)
	const launchAction =
		app.artifactKind === 'installer'
			? 'Run installer'
			: app.artifactKind === 'documentation'
				? 'Open document'
				: 'Launch'
	const offline =
		app.targetAvailability === 'target.unverifiable.unmounted_volume'
	const draggable = useDraggable({
		id: `app:${app.id}`,
		data: { type: 'app', appId: app.id, category: app.category },
		disabled: artifact,
	})
	const metadata = [app.publisher?.trim(), app.version?.trim()]
		.filter(Boolean)
		.join(' · ')
	const location = artifact ? app.path.trim() : ''
	const folder = location ? parentFolderName(location) : null

	return (
		<article
			ref={draggable.setNodeRef}
			data-menu-open={menuOpen || undefined}
			data-launching={launching || undefined}
			style={{ transform: CSS.Translate.toString(draggable.transform) }}
			className={`app-card app-card-row group relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-stretch rounded-xl border border-(--border-neutral) bg-(--surface-panel) transition-[border-color,background-color,opacity] duration-200 ease-out focus-within:border-(--accent)/60 hover:border-(--accent)/60 hover:bg-(--surface-raised) data-[menu-open]:border-(--accent)/60 data-[menu-open]:bg-(--surface-raised) motion-reduce:transition-none ${menuOpen ? 'z-100' : ''} ${draggable.isDragging ? 'z-40 opacity-60' : ''}`}
		>
			<button
				type="button"
				onClick={() => {
					if (!launching && !offline) void onLaunch(app)
				}}
				data-launch-target=""
				data-app-id={app.id}
				aria-label={
					offline
						? `${app.name}: drive not connected`
						: `${launchAction} ${app.name}`
				}
				aria-busy={launching}
				disabled={launching || offline}
				title={
					offline
						? 'Drive not connected'
						: launching
							? 'Launching…'
							: app.name
				}
				className="relative z-1 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-l-xl px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-(--accent-strong) disabled:cursor-progress"
			>
				<CardIcon iconBase64={app.iconBase64} launching={launching} />
				<span className="min-w-0">
					<span
						className="block truncate text-sm leading-5 font-semibold text-(--text-primary)"
						title={app.name}
					>
						{app.name}
					</span>
					{offline && (
						<span className="block text-xs text-(--text-muted)">
							Drive not connected
						</span>
					)}
					{metadata && (
						<span
							className="mt-0.5 block truncate text-xs leading-4 text-(--text-muted)"
							title={metadata}
						>
							{metadata}
						</span>
					)}
					{folder && (
						<span
							className="mt-0.5 flex min-w-0 items-center gap-1 text-xs leading-4 text-(--text-subtle)"
							title={location}
						>
							<Folder
								size={12}
								aria-hidden="true"
								className="shrink-0"
							/>
							<span className="truncate">{folder}</span>
						</span>
					)}
					{chips && (
						<span className="mt-1 flex min-w-0 flex-wrap gap-1">
							{chips}
						</span>
					)}
				</span>
			</button>
			<span className="app-row-actions relative z-2 mr-2 flex items-center gap-1.5 self-center">
				{actions}
				<button
					type="button"
					ref={node => {
						draggable.setActivatorNodeRef(node)
						manageRef.current = node
					}}
					{...draggable.listeners}
					{...draggable.attributes}
					aria-label={`Manage ${app.name}`}
					aria-expanded={menuOpen}
					aria-haspopup="menu"
					onClick={event => {
						event.stopPropagation()
						setMenuOpen(value => !value)
					}}
					className={`${rowMenuButtonClass(menuOpen)} ${artifact ? '' : 'cursor-grab active:cursor-grabbing'}`}
				>
					<EllipsisVertical size={16} aria-hidden="true" />
				</button>
			</span>
			{menuOpen && (
				<AppActionsMenu
					app={app}
					categories={categories}
					categoryOrder={categoryOrder}
					onClose={closeMenu}
					onMove={onMove}
					onInfo={onInfo}
					onManageInWindows={onManageInWindows}
					fileActions={fileActions}
					isHidden={isHidden}
					isUserPromoted={app.userPromoted}
					onHide={onHide}
					onDemote={onDemote}
					anchorRef={manageRef}
				/>
			)}
		</article>
	)
}

export const AppRow = memo(AppRowComponent)
