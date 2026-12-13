import {
	useEffect,
	useState,
	type ReactNode,
	type TransitionEvent,
} from 'react'

interface CollapsiblePanelProps {
	open: boolean
	animated?: boolean
	id?: string
	children: ReactNode
	className?: string
}

export function CollapsiblePanel({
	open,
	animated = true,
	id,
	children,
	className = '',
}: CollapsiblePanelProps) {
	const [present, setPresent] = useState(open)
	const [visible, setVisible] = useState(open)
	const shouldAnimate =
		animated &&
		!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

	useEffect(() => {
		if (!shouldAnimate) {
			setPresent(open)
			setVisible(open)
			return
		}
		if (open) {
			setPresent(true)
			let visibleFrame: number | undefined
			const mountFrame = requestAnimationFrame(() => {
				visibleFrame = requestAnimationFrame(() => setVisible(true))
			})
			return () => {
				cancelAnimationFrame(mountFrame)
				if (visibleFrame !== undefined)
					cancelAnimationFrame(visibleFrame)
			}
		}
		setVisible(false)
		const timeout = window.setTimeout(() => setPresent(false), 250)
		return () => window.clearTimeout(timeout)
	}, [open, shouldAnimate])

	function onTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
		if (
			!open &&
			event.target === event.currentTarget &&
			event.propertyName === 'grid-template-rows'
		)
			setPresent(false)
	}

	if (!(shouldAnimate ? present : open)) return null
	const shown = shouldAnimate ? visible : open
	return (
		<div
			ref={panel => panel?.toggleAttribute('inert', !open)}
			id={id}
			aria-hidden={!open}
			onTransitionEnd={onTransitionEnd}
			className={`grid ${animated ? 'transition-[grid-template-rows,opacity] duration-(--motion-medium) ease-(--motion-ease-out) motion-reduce:transition-none' : ''} ${shown ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
		>
			<div
				className={`min-h-0 overflow-clip ${animated ? 'transition-transform duration-(--motion-medium) ease-(--motion-ease-out) motion-reduce:transition-none' : ''} ${shown ? 'translate-y-0' : '-translate-y-2'}${className ? ` ${className}` : ''}`}
			>
				{children}
			</div>
		</div>
	)
}
