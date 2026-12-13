import { useCallback, useLayoutEffect, useRef } from 'react'
import type { AppView } from '../../entities/app'

interface SearchAccessOptions {
	isCatalogView: boolean
	setQuery(query: string): void
	selectView(view: AppView): void
}

export function useSearchAccess({
	isCatalogView,
	setQuery,
	selectView,
}: SearchAccessOptions) {
	const searchInputRef = useRef<HTMLInputElement>(null)
	const pendingFocus = useRef<'focus' | 'select' | null>(null)
	const activate = useCallback((mode: 'focus' | 'select') => {
		const input = searchInputRef.current
		if (!input) return
		input.focus({ preventScroll: true })
		if (mode === 'select') input.select()
	}, [])
	useLayoutEffect(() => {
		if (!isCatalogView || !pendingFocus.current) return
		const mode = pendingFocus.current
		pendingFocus.current = null
		activate(mode)
	}, [activate, isCatalogView])
	const requestFocus = useCallback(
		(mode: 'focus' | 'select') => {
			if (isCatalogView) {
				activate(mode)
				return
			}
			pendingFocus.current = mode
			selectView('all')
		},
		[activate, isCatalogView, selectView],
	)
	const focus = useCallback(() => requestFocus('focus'), [requestFocus])
	const select = useCallback(() => requestFocus('select'), [requestFocus])
	const changeQuery = useCallback(
		(value: string) => {
			setQuery(value)
			if (value.trim() && !isCatalogView) selectView('all')
		},
		[isCatalogView, selectView, setQuery],
	)
	return { searchInputRef, focus, select, changeQuery }
}
