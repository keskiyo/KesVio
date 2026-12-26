import type { CategoryDefinition } from '../../entities/category'
import {
	type EntityReversal,
	LIST_KEYS,
	type ListReversal,
	type RecordValue,
	type UndoPatch,
	type UndoSnapshot,
} from './undo'

function reverseList(
	current: readonly string[],
	reversal: ListReversal,
): string[] {
	const kept = current.filter(item => !reversal.drop.includes(item))
	return [...kept, ...reversal.restore.filter(item => !kept.includes(item))]
}

function reverseRecord<T extends RecordValue>(
	current: Record<string, T>,
	reversal: Record<string, T | null>,
): Record<string, T> {
	const next = { ...current }
	for (const [key, previous] of Object.entries(reversal))
		if (previous === null) delete next[key]
		else next[key] = previous
	return next
}

function reverseEntities<T extends { id: string }>(
	current: readonly T[],
	reversals: EntityReversal<T>[],
): T[] {
	let next = [...current]
	for (const { id, previous } of reversals) {
		if (previous === null) next = next.filter(item => item.id !== id)
		else if (next.some(item => item.id === id))
			next = next.map(item => (item.id === id ? previous : item))
		else next.push(previous)
	}
	return next
}

export function applyUndoPatch(
	state: UndoSnapshot,
	patch: UndoPatch,
): Partial<UndoSnapshot> {
	const next: Partial<UndoSnapshot> = {}
	for (const key of LIST_KEYS) {
		const reversal = patch.lists[key]
		if (reversal) next[key] = reverseList(state[key], reversal)
	}
	if (patch.records.categoryOverrides)
		next.categoryOverrides = reverseRecord(
			state.categoryOverrides,
			patch.records.categoryOverrides,
		)
	if (patch.records.categoryOverrideIdentities)
		next.categoryOverrideIdentities = reverseRecord(
			state.categoryOverrideIdentities,
			patch.records.categoryOverrideIdentities,
		)
	if (patch.categories.length)
		next.categories = reverseEntities(state.categories, patch.categories)
	if (patch.scenarios.length) {
		const scenarios = new Map(
			state.scenarios.map(scenario => [scenario.id, scenario]),
		)
		next.scenarios = reverseEntities(state.scenarios, patch.scenarios).map(
			scenario => {
				const current = scenarios.get(scenario.id)
				return current && current.lastRunAt !== scenario.lastRunAt
					? { ...scenario, lastRunAt: current.lastRunAt }
					: scenario
			},
		)
	}
	if (patch.savedFilters.length)
		next.savedFilters = reverseEntities(
			state.savedFilters,
			patch.savedFilters,
		)
	return next
}

export function undoUsesChangedKey(
	patch: UndoPatch | undefined,
	keys: ReadonlySet<string>,
): boolean {
	if (!patch || keys.size === 0) return false
	return [...keys].some(
		identity =>
			Object.values(patch.lists).some(
				reversal =>
					reversal.restore.includes(identity) ||
					reversal.drop.includes(identity),
			) ||
			Object.prototype.hasOwnProperty.call(
				patch.records.categoryOverrideIdentities ?? {},
				identity,
			) ||
			Object.prototype.hasOwnProperty.call(
				patch.records.categoryOverrides ?? {},
				identity,
			) ||
			patch.scenarios.some(
				({ previous }) =>
					previous?.launchIdentities.includes(identity) ||
					previous?.closeIdentities.includes(identity),
			),
	)
}

export function undoUsesRemovedCategory(
	patch: UndoPatch | undefined,
	before: readonly CategoryDefinition[],
	after: readonly CategoryDefinition[],
): boolean {
	if (!patch) return false
	const current = new Set(after.map(category => category.id))
	const removed = new Set(
		before
			.filter(category => !current.has(category.id))
			.map(category => category.id),
	)
	return (
		patch.categories.some(({ id }) => removed.has(id)) ||
		[
			...Object.values(patch.records.categoryOverrides ?? {}),
			...Object.values(patch.records.categoryOverrideIdentities ?? {}),
		].some(category => category !== null && removed.has(category))
	)
}

export function restoredCategoryCollision(
	categories: readonly CategoryDefinition[],
	patch: UndoPatch,
): string | null {
	for (const { id, previous } of patch.categories) {
		if (!previous) continue
		const label = previous.label.toLocaleLowerCase()
		const taken = categories.some(
			category =>
				category.id !== id &&
				category.label.toLocaleLowerCase() === label,
		)
		if (taken) return previous.label
	}
	return null
}
