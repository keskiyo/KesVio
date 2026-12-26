import type { AppHydrationPatch, CatalogDelta } from '../../entities/app'
import type { GetAppState } from './types'

const MAX_PENDING_GENERATIONS = 8

interface PendingGeneration {
	delta?: CatalogDelta
	patches: Map<string, AppHydrationPatch>
}

export function createCatalogEventBuffer(
	get: GetAppState,
	adoptDelta: (delta: CatalogDelta) => void,
	adoptPatches: (patches: AppHydrationPatch[]) => void,
) {
	const pending = new Map<number, PendingGeneration>()
	let repairing = false
	let ready = false
	let highestObserved = -1

	function buffer(generation: number) {
		let event = pending.get(generation)
		if (!event) {
			event = { patches: new Map() }
			pending.set(generation, event)
			if (pending.size > MAX_PENDING_GENERATIONS)
				pending.delete(Math.min(...pending.keys()))
		}
		return event
	}

	function requestRepair() {
		if (repairing || get().isLoading) return
		repairing = true
		const target = highestObserved
		const startingGeneration = get().catalogGeneration
		void get()
			.load()
			.finally(() => {
				repairing = false
				if (
					highestObserved > target ||
					get().catalogGeneration > startingGeneration
				)
					flushCatalogEvents()
			})
	}

	function flushCatalogEvents(authoritative = false) {
		ready ||= authoritative
		if (get().isLoading) return
		if (!ready) {
			if (highestObserved >= 0) requestRepair()
			return
		}
		for (const generation of [...pending.keys()].sort((a, b) => a - b)) {
			const current = get().catalogGeneration
			if (generation < current) {
				pending.delete(generation)
				continue
			}
			const event = pending.get(generation)!
			if (generation > current) {
				if (!event.delta || generation !== current + 1) break
			}
			pending.delete(generation)
			if (event.delta) adoptDelta(event.delta)
			if (event.patches.size) adoptPatches([...event.patches.values()])
		}
		if (highestObserved > get().catalogGeneration) requestRepair()
	}

	return {
		applyDelta(delta: CatalogDelta) {
			if (delta.generation < get().catalogGeneration) return
			highestObserved = Math.max(highestObserved, delta.generation)
			buffer(delta.generation).delta = delta
			flushCatalogEvents()
		},
		applyPatches(patches: AppHydrationPatch[]) {
			for (const patch of patches) {
				if (patch.generation < get().catalogGeneration) continue
				highestObserved = Math.max(highestObserved, patch.generation)
				const event = buffer(patch.generation)
				event.patches.set(patch.id, {
					...event.patches.get(patch.id),
					...patch,
				})
			}
			flushCatalogEvents()
		},
		flushCatalogEvents,
		clearCatalogEvents() {
			pending.clear()
			highestObserved = -1
			ready = false
		},
	}
}
