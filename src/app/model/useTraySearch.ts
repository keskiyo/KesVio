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

interface SearchMailbox {
	reading: boolean
	requested: boolean
	pending: boolean
	deliver?: () => void
}

const mailboxes = new WeakMap<
	TraySearchOptions['systemClient'],
	SearchMailbox
>()

function mailboxFor(client: TraySearchOptions['systemClient']): SearchMailbox {
	const existing = mailboxes.get(client)
	if (existing) return existing
	const mailbox = { reading: false, requested: false, pending: false }
	mailboxes.set(client, mailbox)
	return mailbox
}

export function useTraySearch({ systemClient, onSearch }: TraySearchOptions) {
	const latest = useRef(onSearch)
	latest.current = onSearch

	useEffect(() => {
		let active = true
		const disposers: Array<() => void> = []
		const mailbox = mailboxFor(systemClient)
		const notifyRecorder = () =>
			window.dispatchEvent(new Event(SEARCH_INTENT, { cancelable: true }))
		const search = () => {
			if (notifyRecorder()) latest.current()
		}
		const deliver = () => {
			if (!active || !mailbox.pending) return
			mailbox.pending = false
			search()
		}
		mailbox.deliver = deliver
		deliver()

		async function drain() {
			if (!active || !systemClient.takeTraySearchIntent) return
			mailbox.requested = true
			if (mailbox.reading) return
			mailbox.reading = true
			try {
				while (mailbox.deliver && mailbox.requested) {
					mailbox.requested = false
					if (
						await systemClient
							.takeTraySearchIntent()
							.catch(() => false)
					)
						mailbox.pending = true
					mailbox.deliver?.()
				}
			} finally {
				mailbox.reading = false
			}
		}

		function subscribe(
			listen: TraySearchOptions['systemClient']['onTraySearch'],
			handler: () => void,
			ready?: () => void,
			retry = false,
		) {
			if (!listen) {
				ready?.()
				return
			}
			void listen(() => {
				if (active) handler()
			})
				.then(stop => {
					if (active) {
						disposers.push(stop)
						ready?.()
					} else stop()
				})
				.catch(() => {
					if (!active) return
					ready?.()
					if (retry) subscribe(listen, handler, ready)
				})
		}

		subscribe(
			systemClient.onTraySearch,
			systemClient.takeTraySearchIntent ? () => void drain() : search,
			() => void drain(),
			true,
		)
		subscribe(systemClient.onShortcutActivated, notifyRecorder)
		return () => {
			active = false
			if (mailbox.deliver === deliver) mailbox.deliver = undefined
			for (const stop of disposers) stop()
		}
	}, [systemClient])
}
