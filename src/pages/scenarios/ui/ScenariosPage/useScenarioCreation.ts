import { useEffect, useRef, useState } from 'react'
import type { Scenario } from '../../../../entities/scenario'
import type { ScenariosPageProps } from './types'

interface Options extends Pick<
	ScenariosPageProps,
	'onCreate' | 'createRequested' | 'onCreateRequestHandled'
> {
	results: Scenario[]
	resetFilters(): void
}

export function useScenarioCreation({
	onCreate,
	createRequested,
	onCreateRequestHandled,
	results,
	resetFilters,
}: Options) {
	const [creating, setCreating] = useState(false)
	const [createdId, setCreatedId] = useState<string | null>(null)
	const createTrigger = useRef<HTMLButtonElement>(null)
	const restoreCreate = useRef(false)
	const createdCard = useRef<HTMLElement>(null)
	useEffect(() => {
		if (creating || !restoreCreate.current) return
		restoreCreate.current = false
		createTrigger.current?.focus()
	}, [creating])
	useEffect(() => {
		if (!createRequested) return
		setCreating(true)
		onCreateRequestHandled?.()
	}, [createRequested, onCreateRequestHandled])
	useEffect(() => {
		if (!createdId || !createdCard.current) return
		createdCard.current.focus({ preventScroll: true })
		createdCard.current.scrollIntoView?.({ block: 'nearest' })
		setCreatedId(null)
	}, [createdId, results])
	return {
		creating,
		createdId,
		createTrigger,
		createdCard,
		open: () => setCreating(true),
		clearReveal: () => setCreatedId(null),
		cancel() {
			restoreCreate.current = true
			setCreating(false)
		},
		save(value: string) {
			const result = onCreate(value)
			if (!result.ok) return result.error
			resetFilters()
			setCreatedId(result.id)
			setCreating(false)
			return null
		},
	}
}
