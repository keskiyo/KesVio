import type { AppInfo } from '../../app'
import {
	MAX_SCENARIO_ENTRIES,
	type Scenario,
	type ScenarioAppSnapshot,
} from '../model/scenario.types'
import { buildScenarioLookup, findScenarioApp } from './scenarioCatalogLookup'

export interface UnavailableScenarioApp {
	identity: string
	name: string
	iconBase64: string | null
	reason?: 'conflict'
}

export interface ResolvedScenarioList {
	apps: AppInfo[]
	unavailable: UnavailableScenarioApp[]
	missing: number
	identityByAppId: Map<string, string>
}

export function resolveScenarioApps(
	identities: string[],
	apps: AppInfo[],
	snapshots: Record<string, ScenarioAppSnapshot> = {},
	blockedIds: ReadonlySet<string> = new Set(),
): ResolvedScenarioList {
	const lookup = buildScenarioLookup(apps)
	const resolved: AppInfo[] = []
	const identityByAppId = new Map<string, string>()
	const unavailable: UnavailableScenarioApp[] = []
	for (const identity of new Set(identities)) {
		const snapshot = snapshots[identity]
		const app = findScenarioApp(lookup, identity)
		if (app && identityByAppId.has(app.id)) continue
		if (app && !blockedIds.has(app.id)) {
			resolved.push(app)
			identityByAppId.set(app.id, identity)
		} else {
			unavailable.push({
				identity,
				name: snapshot?.name ?? app?.name ?? 'Unavailable application',
				iconBase64: snapshot?.iconBase64 ?? null,
				...(app ? { reason: 'conflict' as const } : {}),
			})
		}
	}
	return {
		apps: resolved,
		unavailable,
		missing: unavailable.length,
		identityByAppId,
	}
}

export function resolveScenarioLists(scenario: Scenario, apps: AppInfo[]) {
	const launch = resolveScenarioApps(
		scenario.launchIdentities.slice(0, MAX_SCENARIO_ENTRIES),
		apps,
		scenario.launchAppSnapshots,
	)
	const close = resolveScenarioApps(
		scenario.closeIdentities.slice(0, MAX_SCENARIO_ENTRIES),
		apps,
		scenario.closeAppSnapshots,
		new Set(launch.apps.map(app => app.id)),
	)
	return { launch, close }
}
