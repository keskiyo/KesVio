import { useEffect, useRef } from 'react'
import type { PaletteIconHydration, PaletteResult } from './types'

const HYDRATION_DELAY_MS = 80

export function usePaletteIcons(
	hydration: PaletteIconHydration | undefined,
	results: PaletteResult[],
) {
	const requested = useRef({ generation: -1, ids: new Set<string>() })
	const generation = hydration?.generation
	const request = hydration?.request

	useEffect(() => {
		if (!request || generation === undefined) return

		const timer = window.setTimeout(() => {
			if (requested.current.generation !== generation)
				requested.current = { generation, ids: new Set<string>() }

			const seen = requested.current.ids
			const missing: string[] = []
			for (const result of results) {
				if (result.kind !== 'app' || result.app.iconBase64) continue
				const id = result.app.id
				if (seen.has(id)) continue
				seen.add(id)
				missing.push(id)
			}
			if (missing.length) void request(missing)
		}, HYDRATION_DELAY_MS)
		return () => window.clearTimeout(timer)
	}, [generation, request, results])
}
