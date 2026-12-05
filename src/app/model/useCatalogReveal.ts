import { useEffect, useState } from 'react'
import type { AppView } from '../../entities/app'
import type { useCatalogView } from '../../widgets/catalog-content'
import type { AppState } from '../store/types'

interface RevealRequest {
	id: string
	view: AppView
}

export function useCatalogReveal(
	state: AppState,
	catalog: ReturnType<typeof useCatalogView>,
	selectView: (view: AppView) => void,
) {
	const [request, setRequest] = useState<RevealRequest | null>(null)
	const active =
		!!request &&
		request.view === state.activeView &&
		!state.query &&
		!state.activeSavedFilterId &&
		state.apps.some(app => app.id === request.id)
	useEffect(() => {
		if (!active && request) setRequest(null)
	}, [active, request])

	function reveal(id: string) {
		const target = catalog.resolveCatalogTarget(id)
		if (!target) return
		const { app, view } = target
		if (view === 'all' && state.collapsedCategories.includes(app.category))
			state.toggleCategory(app.category)
		if (state.query) state.setQuery('')
		if (state.activeSavedFilterId) state.selectSavedFilter(null)
		setRequest({ id, view })
		selectView(view)
	}

	return {
		reveal,
		revealAppId:
			active &&
			!catalog.deferredQuery &&
			catalog.filteredApps.some(app => app.id === request.id)
				? request.id
				: undefined,
	}
}
