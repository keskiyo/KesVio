import { SEARCH_INTENT } from '../../shared/lib/searchIntent'
import { useEffect, useRef } from 'react'
import type { SystemClient } from '../../entities/system'

interface TraySearchOptions {
	systemClient: Pick<
		SystemClient,
		'onTraySearch' | 'takeTraySearchIntent' | 'onShortcutActivated'
	>
	onSearch(): void
}

export function useTraySearch({ systemClient, onSearch }: TraySearchOptions) {
	const latest = useRef(onSearch)
	latest.current = onSearch

	useEffect(() => {
		let active = true
		const disposers: Array<() => void> = []
		function subscribe(
			listen: TraySearchOptions['systemClient']['onTraySearch'],
			handler: () => void,
		) {
			void listen?.(() => {
				if (active) handler()
			})
				.then(stop => {
					if (active) disposers.push(stop)
					else stop()
				})
				.catch(() => {})
		}
		const notifyRecorder = () =>
			window.dispatchEvent(new Event(SEARCH_INTENT, { cancelable: true }))
		const search = () => {
			if (notifyRecorder()) latest.current()
			void systemClient.takeTraySearchIntent?.().catch(() => {})
		}
		subscribe(systemClient.onTraySearch, search)
		subscribe(systemClient.onShortcutActivated, notifyRecorder)
		void systemClient
			.takeTraySearchIntent?.()
			.then(pending => {
				if (active && pending) search()
			})
			.catch(() => {})
		return () => {
			active = false
			for (const stop of disposers) stop()
		}
	}, [systemClient])
}
