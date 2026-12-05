import { useEffect, useRef, useState } from 'react'
import { toAppClientError } from '../../../shared/api/tauri/errors'
import {
	assessCatalogHealth,
	type CatalogDiagnostics,
} from '../../../entities/app'

function checkResult(diagnostics: CatalogDiagnostics | null): string {
	const health = assessCatalogHealth(diagnostics, false)
	if (health.state === 'healthy')
		return 'No matches in the refreshed catalog.'
	if (health.state === 'attention')
		return 'No matches yet. Some sources need attention in Catalog Health.'
	return 'No matches yet. Source status is unavailable.'
}

function checkFailure(error: unknown): string {
	switch (toAppClientError(error).code) {
		case 'SCAN_CANCELLED':
			return 'Catalog check cancelled.'
		case 'SCAN_COALESCED':
			return 'A catalog scan is already in progress.'
		case 'DESKTOP_RUNTIME_UNAVAILABLE':
			return 'Catalog checks need the desktop app.'
		default:
			return 'Could not check the catalog. Try again.'
	}
}

export function useMissingAppCheck(
	check: (() => Promise<CatalogDiagnostics | null>) | undefined,
	refreshing: boolean,
) {
	const inFlight = useRef(false)
	const [message, setMessage] = useState('')
	const [pending, setPending] = useState(false)
	useEffect(
		() => () => {
			inFlight.current = false
		},
		[],
	)

	async function run() {
		if (!check || refreshing || inFlight.current) return
		inFlight.current = true
		setPending(true)
		setMessage('')
		try {
			const diagnostics = await check()
			if (inFlight.current) setMessage(checkResult(diagnostics))
		} catch (error) {
			if (inFlight.current) setMessage(checkFailure(error))
		} finally {
			if (inFlight.current) {
				inFlight.current = false
				setPending(false)
			}
		}
	}

	return { message, pending, run }
}
