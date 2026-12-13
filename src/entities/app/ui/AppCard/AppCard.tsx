import { EllipsisVertical } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { useSpotlight } from '../../../../shared/hooks/useSpotlight'
import { keepFocusNearRemovedItem } from '../../../../shared/lib/focus'
import { isCatalogArtifact } from '../../lib/catalogArtifacts'
import { launchSourceLabel } from '../../lib/appPlatform'
import { SpotlightLayer } from '../../../../shared/ui/SpotlightLayer'
import { CardIcon } from './CardIcon'
import { CardLabel } from './CardLabel'
import { FavoriteButton } from './FavoriteButton'
import { PlatformBadge } from './PlatformBadge'
import type { AppCardProps } from './types'

export function AppCard({
	app,
	isFavorite,
	launching,
	onToggleFavorite,
	onLaunch,
	isAuxiliary = false,
	showOfflineLabel = true,
	renderActions,
}: AppCardProps) {
	const [menuOpen, setMenuOpen] = useState(false)
	const menuTriggerRef = useRef<HTMLButtonElement | null>(null)
	const closeMenu = useCallback(() => {
		setMenuOpen(false)
		const trigger = menuTriggerRef.current
		trigger?.focus()
		keepFocusNearRemovedItem(trigger?.closest('article'))
	}, [])
	const spotlight = useSpotlight()
	const artifact = isCatalogArtifact(app)
	const offline =
		app.targetAvailability === 'target.unverifiable.unmounted_volume'
	const launchSource = launchSourceLabel(app.platformKind)
	return (
		<article
			data-menu-open={menuOpen || undefined}
			onPointerMove={spotlight.onPointerMove}
			onPointerEnter={spotlight.onPointerEnter}
			onPointerLeave={spotlight.onPointerLeave}
			data-launching={launching || undefined}
			className={`app-card app-card-tile app-card-glass cv-card group relative border border-(--border-neutral) transition-[transform,border-color,box-shadow,opacity] duration-200 ease-out hover:-translate-y-0.5 ${menuOpen ? 'z-100' : ''}`}
		>
			<SpotlightLayer size={110} />
			<button
				type="button"
				onClick={() => {
					if (launching || offline) return
					void onLaunch(app)
				}}
				data-launch-target=""
				data-app-id={app.id}
				aria-label={
					offline
						? `${app.name}: drive not connected`
						: `Launch ${app.name}${launchSource ? ` from ${launchSource}` : ''}`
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
				className="app-card-face relative z-1 flex size-full flex-col items-center justify-center rounded-[inherit] text-center focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-(--accent-strong) disabled:cursor-progress"
			>
				<CardIcon
					iconBase64={app.iconBase64}
					launching={launching}
					tone="neutral"
					badge={<PlatformBadge platformKind={app.platformKind} />}
				/>
				<CardLabel
					name={app.name}
					version={app.version}
					launching={launching}
					offline={offline}
					showOfflineLabel={showOfflineLabel}
				/>
			</button>
			<button
				type="button"
				ref={menuTriggerRef}
				aria-label={`Manage ${app.name}`}
				aria-expanded={menuOpen}
				aria-haspopup="menu"
				onClick={event => {
					event.stopPropagation()
					setMenuOpen(value => !value)
				}}
				className="app-card-action app-card-action-menu absolute z-2 grid place-items-center rounded-lg border border-(--border-neutral) bg-(--surface-raised) text-(--text-muted) shadow-sm transition hover:text-(--accent-strong) focus-visible:outline-2 focus-visible:outline-(--accent-strong)"
			>
				<EllipsisVertical size={16} aria-hidden="true" />
			</button>
			{!isAuxiliary && !artifact && (
				<FavoriteButton
					appName={app.name}
					isFavorite={isFavorite}
					onToggle={() => onToggleFavorite(app.id)}
				/>
			)}
			{menuOpen &&
				renderActions({ close: closeMenu, anchorRef: menuTriggerRef })}
		</article>
	)
}
