import { useEffect, useRef } from 'react'
import type { SystemClient } from '../../entities/system'

interface TraySearchOptions {
	systemClient: Pick<SystemClient, 'onTraySearch' | 'takeTraySearchIntent'>
	onSearch(): void
}

export function useTraySearch({ systemClient, onSearch }: TraySearchOptions) {
	const latest = useRef(onSearch)
	latest.current = onSearch

	useEffect(() => {
		let active = true
		let stop: (() => void) | undefined
		const search = () => {
			latest.current()
			void systemClient.takeTraySearchIntent?.().catch(() => {})
		}
		void systemClient
			.onTraySearch?.(() => {
				if (active) search()
			})
			.then(unsubscribe => {
				if (active) stop = unsubscribe
				else unsubscribe()
			})
			.catch(() => {})
		void systemClient
			.takeTraySearchIntent?.()
			.then(pending => {
				if (active && pending) search()
			})
			.catch(() => {})
		return () => {
			active = false
			stop?.()
		}
	}, [systemClient])
}
