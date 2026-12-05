import { useEffect, useRef, useState } from 'react'
import type { SystemClient, TrayView } from '../../entities/system'

export function useTrayView(
	client: Pick<SystemClient, 'onTrayView' | 'takeTrayViewIntent'>,
	onView: (view: TrayView) => void,
	canOpen?: (view: TrayView) => boolean,
) {
	const [pending, setPending] = useState<TrayView | null>(null)
	const latest = useRef(onView)
	latest.current = onView
	const allowed = pending !== null && (canOpen?.(pending) ?? true)

	useEffect(() => {
		if (!allowed || !pending) return
		setPending(null)
		latest.current(pending)
	}, [allowed, pending])

	useEffect(() => {
		let active = true
		let stop: (() => void) | undefined
		let reading = false
		let requested = false
		async function drain() {
			requested = true
			if (reading) return
			reading = true
			while (active && requested) {
				requested = false
				const view = await client
					.takeTrayViewIntent?.()
					.catch(() => null)
				if (active && view) setPending(view)
			}
			reading = false
		}
		void client
			.onTrayView?.(() => void drain())
			.then(unsubscribe => {
				if (!active) {
					unsubscribe()
					return
				}
				stop = unsubscribe
				void drain()
			})
			.catch(() => {})
		return () => {
			active = false
			stop?.()
		}
	}, [client])
}
