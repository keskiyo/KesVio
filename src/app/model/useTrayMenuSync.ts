import { useEffect, useMemo } from 'react'

interface Update<T> {
	entries: T
	key: string
}

function createQueue<T>(send?: (entries: T) => Promise<void>) {
	let pending: Update<T> | null = null
	let installed: string | null = null
	let sent: string | null = null
	let enabled = true
	async function drain() {
		while (pending && send) {
			const entry = pending
			pending = null
			if (entry.key === installed) continue
			sent = entry.key
			for (let attempt = 0; attempt < 2; attempt++) {
				try {
					await send(entry.entries)
					installed = entry.key
					break
				} catch {
					if (pending || !enabled) break
				}
			}
			sent = null
		}
	}
	return {
		push(entries: T) {
			enabled = true
			const key = JSON.stringify(entries)
			if (key === (pending?.key ?? sent ?? installed)) return
			pending = { entries, key }
			if (sent === null) void drain()
		},
		clear() {
			enabled = false
			pending = null
		},
	}
}

export function useTrayMenuSync<T>(
	entries: T,
	send?: (entries: T) => Promise<void>,
) {
	const queue = useMemo(() => createQueue(send), [send])
	useEffect(() => {
		queue.push(entries)
	}, [entries, queue])
	useEffect(() => () => queue.clear(), [queue])
}
