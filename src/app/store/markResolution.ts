import { type AppInfo, appIdentity } from '../../entities/app'
import type { AppCategory } from '../../entities/category'
import { rekeyRecord, type IdentityRekeys } from './identityRekey'

function uniqueMatches(
	apps: AppInfo[],
	keyOf: (app: AppInfo) => string | null | undefined,
) {
	const matches = new Map<string, AppInfo | null>()
	for (const app of apps) {
		const key = keyOf(app)
		if (key) matches.set(key, matches.has(key) ? null : app)
	}
	return matches
}

export function indexMarks(apps: AppInfo[], rekeys: IdentityRekeys) {
	const byId = new Map<string, AppInfo>()
	for (const app of apps) byId.set(app.id, app)
	let canonical: Map<string, AppInfo | null> | undefined
	let migrated: Map<string, AppInfo | null> | undefined

	function legacyMatch(identity: string) {
		const next = rekeys.get(identity)
		if (next) {
			migrated ??= uniqueMatches(apps, appIdentity)
			return migrated.get(next)
		}
		canonical ??= uniqueMatches(apps, app =>
			app.isolatedPreferenceIdentity ? null : app.canonicalIdentity,
		)
		return canonical.get(identity)
	}

	function idMatch(id: string, durable: ReadonlySet<string>) {
		const app = byId.get(id)
		if (!app) return
		if (
			(durable.size || app.isolatedPreferenceIdentity) &&
			!durable.has(appIdentity(app))
		)
			return
		return app
	}

	return { apps, rekeys, legacyMatch, idMatch }
}

function migratableIdentities(
	identities: string[],
	rekeys: IdentityRekeys,
): Set<string> {
	const durable = new Set(identities)
	for (const identity of identities) {
		const next = rekeys.get(identity)
		if (next !== undefined) durable.add(next)
	}
	return durable
}

export function reconcileSelection(
	index: ReturnType<typeof indexMarks>,
	ids: string[],
	identities: string[],
	legacyCanonicalIdentities: string[],
): { ids: string[]; identities: string[]; unresolvedLegacy: string[] } {
	const { apps, rekeys } = index
	const durableIdentities = migratableIdentities(identities, rekeys)
	const mergedIdentities = new Set(
		identities.map(identity => rekeys.get(identity) ?? identity),
	)
	const unresolvedLegacy = new Set(legacyCanonicalIdentities)
	for (const legacyId of ids) {
		const app = index.idMatch(legacyId, durableIdentities)
		if (!app) continue
		mergedIdentities.add(appIdentity(app))
		if (app.canonicalIdentity)
			unresolvedLegacy.delete(app.canonicalIdentity)
	}
	for (const legacyIdentity of unresolvedLegacy) {
		const match = index.legacyMatch(legacyIdentity)
		if (!match) continue
		mergedIdentities.add(appIdentity(match))
		unresolvedLegacy.delete(legacyIdentity)
	}
	const currentIds: string[] = []
	if (mergedIdentities.size) {
		for (const app of apps)
			if (mergedIdentities.has(appIdentity(app))) currentIds.push(app.id)
	}
	return {
		ids: currentIds,
		identities: [...mergedIdentities],
		unresolvedLegacy: [...unresolvedLegacy],
	}
}

export function reconcileOverrides(
	index: ReturnType<typeof indexMarks>,
	idOverrides: Record<string, AppCategory>,
	identityOverrides: Record<string, AppCategory>,
	legacyCanonicalOverrides: Record<string, AppCategory>,
): {
	overrides: Record<string, AppCategory>
	overrideIdentities: Record<string, AppCategory>
	unresolvedLegacy: Record<string, AppCategory>
} {
	const { apps, rekeys } = index
	const mergedIdentities: Record<string, AppCategory> = {
		...rekeyRecord(identityOverrides, rekeys),
	}
	const durableIdentities = migratableIdentities(
		Object.keys(identityOverrides),
		rekeys,
	)
	const unresolvedLegacy = { ...legacyCanonicalOverrides }
	for (const [legacyId, category] of Object.entries(idOverrides)) {
		const app = index.idMatch(legacyId, durableIdentities)
		if (!app) continue
		if (!(appIdentity(app) in mergedIdentities))
			mergedIdentities[appIdentity(app)] = category
		if (app.canonicalIdentity)
			delete unresolvedLegacy[app.canonicalIdentity]
	}
	for (const [legacyIdentity, category] of Object.entries(unresolvedLegacy)) {
		const match = index.legacyMatch(legacyIdentity)
		if (!match) continue
		if (!(appIdentity(match) in mergedIdentities))
			mergedIdentities[appIdentity(match)] = category
		delete unresolvedLegacy[legacyIdentity]
	}
	const overrides: Record<string, AppCategory> = {}
	for (const app of apps) {
		const category = mergedIdentities[appIdentity(app)]
		if (category) overrides[app.id] = category
	}
	return {
		overrides,
		overrideIdentities: mergedIdentities,
		unresolvedLegacy,
	}
}
