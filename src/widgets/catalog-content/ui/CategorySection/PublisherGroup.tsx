import { AppWindow } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GroupDialog } from './GroupDialog'
import { publisherGroupLabel } from './publisherGroups'
import type { PublisherGroupProps } from './types'

export function PublisherGroup({
	publisher,
	apps,
	revealAppId,
	renderApp,
}: PublisherGroupProps) {
	const target = apps.some(app => app.id === revealAppId)
		? revealAppId
		: undefined
	const [open, setOpen] = useState(Boolean(target))
	const [closing, setClosing] = useState(false)
	const trigger = useRef<HTMLButtonElement>(null)
	useEffect(() => {
		if (!target) return
		setOpen(true)
		setClosing(false)
	}, [target])
	const label = useMemo(
		() => publisherGroupLabel(publisher, apps),
		[publisher, apps],
	)
	const icons = useMemo(() => {
		const preview = new Set<string>()
		for (const { iconBase64 } of apps) {
			if (iconBase64) preview.add(iconBase64)
			if (preview.size === 4) break
		}
		return [...preview]
	}, [apps])
	const close = useCallback(() => {
		if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
			setOpen(false)
		else setClosing(true)
	}, [])
	useEffect(() => {
		if (!closing) return
		const timer = window.setTimeout(() => {
			setOpen(false)
			setClosing(false)
		}, 200)
		return () => window.clearTimeout(timer)
	}, [closing])
	return (
		<>
			<button
				type="button"
				ref={trigger}
				data-launch-target=""
				aria-label={`${label}, ${apps.length} apps`}
				onClick={() => setOpen(true)}
				className="app-card app-card-tile app-card-glass app-card-face flex flex-col items-center justify-center border border-(--border-neutral) text-center focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-(--accent-strong)"
			>
				<span
					aria-hidden="true"
					className={`publisher-preview app-card-icon relative grid shrink-0 place-items-center rounded-xl p-1.5 ${icons.length > 1 ? 'grid-cols-2 grid-rows-2 gap-1' : ''}`}
				>
					{icons.length ? (
						icons.map(icon => (
							<img
								key={icon}
								src={icon}
								alt=""
								className="size-full object-contain"
								draggable={false}
							/>
						))
					) : (
						<AppWindow
							className="app-card-icon-image"
							aria-hidden="true"
						/>
					)}
					<span className="publisher-count">{apps.length}</span>
				</span>
				<span className="app-card-name w-full font-semibold">
					{label}
				</span>
			</button>
			{open && (
				<GroupDialog
					publisher={label}
					apps={apps}
					revealAppId={target}
					closing={closing}
					restoreFocusTo={trigger}
					renderApp={renderApp}
					onClose={close}
				/>
			)}
		</>
	)
}
