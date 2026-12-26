import { type AppInfo, appIdentity, appTargetIdentity } from '../../app'

export interface ScenarioCatalogLookup {
	byIdentity: Map<string, AppInfo>
}

const lookups = new WeakMap<AppInfo[], ScenarioCatalogLookup>()

export function buildScenarioLookup(apps: AppInfo[]): ScenarioCatalogLookup {
	const cached = lookups.get(apps)
	if (cached) return cached
	const lookup = indexCatalog(apps)
	lookups.set(apps, lookup)
	return lookup
}

function indexCatalog(apps: AppInfo[]): ScenarioCatalogLookup {
	const byIdentity = new Map<string, AppInfo>()
	const primary = new Set<string>()
	const ambiguous = new Set<string>()
	function add(identity: string, app: AppInfo) {
		const existing = byIdentity.get(identity)
		if (
			existing &&
			(existing.id !== app.id ||
				appTargetIdentity(existing) !== appTargetIdentity(app))
		) {
			ambiguous.add(identity)
			byIdentity.delete(identity)
		}
		if (!ambiguous.has(identity)) byIdentity.set(identity, app)
	}
	for (const app of apps) {
		if (app.volumeId && !app.preferenceIdentity) continue
		const identity = appIdentity(app)
		primary.add(identity)
		add(identity, app)
	}
	for (const app of apps) {
		if (app.volumeId || app.isolatedPreferenceIdentity) continue
		for (const alias of [app.canonicalIdentity, app.id])
			if (alias && !primary.has(alias)) add(alias, app)
	}
	return { byIdentity }
}

export function findScenarioApp(
	lookup: ScenarioCatalogLookup,
	identity: string,
): AppInfo | null {
	return lookup.byIdentity.get(identity) ?? null
}
