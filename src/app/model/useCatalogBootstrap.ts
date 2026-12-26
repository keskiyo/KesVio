import { useEffect } from 'react'
import { toast } from 'sonner'
import { splitHydrationIds } from '../../entities/app'
import { toAppClientError } from '../../shared/api/tauri/errors'

interface BootstrapInput {
	initialize(): Promise<() => void>
	error: string | null
	isLoading: boolean
	catalogGeneration: number
	visibleHydrationIds: string
	hydrateVisibleIcons(ids: string[]): Promise<void>
}

export function useCatalogBootstrap({
	initialize,
	error,
	isLoading,
	catalogGeneration,
	visibleHydrationIds,
	hydrateVisibleIcons,
}: BootstrapInput) {
	useEffect(() => {
		let dispose: (() => void) | undefined
		let cancelled = false
		function connect() {
			void initialize()
				.then(value => {
					if (cancelled) value()
					else dispose = value
				})
				.catch(reason => {
					if (cancelled) return
					toast.error(toAppClientError(reason).message, {
						action: { label: 'Retry', onClick: () => connect() },
					})
				})
		}
		connect()
		return () => {
			cancelled = true
			dispose?.()
		}
	}, [initialize])

	useEffect(() => {
		if (error) toast.error(error)
	}, [error])

	useEffect(() => {
		const ids = isLoading ? [] : splitHydrationIds(visibleHydrationIds)
		void hydrateVisibleIcons(ids)
		return () => {
			void hydrateVisibleIcons([])
		}
	}, [catalogGeneration, hydrateVisibleIcons, isLoading, visibleHydrationIds])
}
