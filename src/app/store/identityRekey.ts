import { type AppInfo, appIdentity } from '../../entities/app'

export type IdentityRekeys = Map<string, string> & {
	persistent?: ReadonlySet<string>
}

export function identityRekeys(
	previous: AppInfo[],
	next: AppInfo[],
	recordedVolumes: Record<string, string> = {},
): IdentityRekeys {
	const persistent = new Set<string>()
	const rekeys: IdentityRekeys = Object.assign(new Map<string, string>(), {
		persistent,
	})

	const before = new Map(previous.map(app => [app.id, app]))
	const currentIdentities = new Set(next.map(appIdentity))
	for (const app of next) {
		const earlier = before.get(app.id)
		if (!earlier || (earlier.volumeId && earlier.volumeId !== app.volumeId))
			continue
		const oldIdentity = appIdentity(earlier)
		const current = appIdentity(app)
		if (oldIdentity !== current && !currentIdentities.has(oldIdentity))
			rekeys.set(oldIdentity, current)
	}
	const occupied = new Set(
		next.flatMap(app => [
			appIdentity(app),
			app.isolatedPreferenceIdentity ? null : app.canonicalIdentity,
		]),
	)
	const counts = new Map<string, number>()
	for (const app of next)
		for (const alias of new Set(app.legacyPreferenceIdentities ?? []))
			counts.set(alias, (counts.get(alias) ?? 0) + 1)
	for (const app of next) {
		const aliases = app.legacyPreferenceIdentities ?? []
		if (
			!app.volumeId ||
			aliases.some(
				alias =>
					recordedVolumes[alias] &&
					recordedVolumes[alias] !== app.volumeId,
			)
		)
			continue
		for (const alias of aliases) {
			if (counts.get(alias) !== 1 || occupied.has(alias)) continue
			const current = appIdentity(app)
			const existing = rekeys.get(alias)
			if (existing && existing !== current) rekeys.delete(alias)
			else {
				rekeys.set(alias, current)
				persistent.add(alias)
			}
		}
	}
	return rekeys
}

export function rekeyRecord<T>(
	record: Record<string, T>,
	rekeys: IdentityRekeys,
): Record<string, T> {
	if (rekeys.size === 0) return record
	let changed = false
	const next = { ...record }
	for (const [earlier, current] of rekeys) {
		if (!(earlier in next)) continue
		if (current in next && !rekeys.persistent?.has(earlier)) continue
		if (!(current in next)) next[current] = next[earlier]
		delete next[earlier]
		changed = true
	}
	return changed ? next : record
}
