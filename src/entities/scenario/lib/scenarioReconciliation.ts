import { type AppInfo, appIdentity } from '../../app'
import type { Scenario, ScenarioAppSnapshot } from '../model/scenario.types'
import {
	buildScenarioLookup,
	findScenarioApp,
	type ScenarioCatalogLookup,
} from './scenarioCatalogLookup'
import { scenarioAppSnapshot } from './scenarioSnapshots'

interface ReconciledList {
	identities: string[]
	snapshots: Record<string, ScenarioAppSnapshot>
	changed: boolean
}

function reconcileList(
	identities: string[],
	snapshots: Record<string, ScenarioAppSnapshot>,
	lookup: ScenarioCatalogLookup,
	rekeys: ReadonlyMap<string, string>,
	conflicts: ReadonlySet<string>,
): ReconciledList {
	const nextIdentities: string[] = []
	const nextSnapshots = { ...snapshots }
	const taken = new Set<string>()
	const exact = new Set(
		identities.filter(identity => {
			const app = findScenarioApp(lookup, identity)
			return app && appIdentity(app) === identity
		}),
	)
	let changed = false
	for (const identity of identities) {
		const target = findScenarioApp(lookup, rekeys.get(identity) ?? identity)
		if (!target) {
			nextIdentities.push(identity)
			continue
		}
		const current = appIdentity(target)
		if (
			(current !== identity && exact.has(current)) ||
			taken.has(target.id)
		) {
			if (!nextIdentities.includes(identity))
				delete nextSnapshots[identity]
			changed = true
			continue
		}
		taken.add(target.id)
		if (current === identity || conflicts.has(target.id)) {
			nextIdentities.push(identity)
			continue
		}
		delete nextSnapshots[identity]
		nextSnapshots[current] =
			snapshots[identity] ?? scenarioAppSnapshot(target)
		nextIdentities.push(current)
		changed = true
	}
	return { identities: nextIdentities, snapshots: nextSnapshots, changed }
}

export function reconcileScenarios(
	scenarios: Scenario[],
	apps: AppInfo[],
	rekeys: ReadonlyMap<string, string> = new Map(),
): Scenario[] | null {
	if (apps.length === 0) return null
	const lookup = buildScenarioLookup(apps)
	const targetIds = (identities: string[]) =>
		new Set(
			identities.flatMap(identity => {
				const target = findScenarioApp(
					lookup,
					rekeys.get(identity) ?? identity,
				)
				return target ? [target.id] : []
			}),
		)
	let changed = false
	const next = scenarios.map(scenario => {
		const launches = targetIds(scenario.launchIdentities)
		const closes = targetIds(scenario.closeIdentities)
		const conflicts = new Set([...launches].filter(id => closes.has(id)))
		const launch = reconcileList(
			scenario.launchIdentities,
			scenario.launchAppSnapshots ?? {},
			lookup,
			rekeys,
			conflicts,
		)
		const close = reconcileList(
			scenario.closeIdentities,
			scenario.closeAppSnapshots ?? {},
			lookup,
			rekeys,
			conflicts,
		)
		if (!launch.changed && !close.changed) return scenario
		changed = true
		return {
			...scenario,
			launchIdentities: launch.identities,
			launchAppSnapshots: launch.snapshots,
			closeIdentities: close.identities,
			closeAppSnapshots: close.snapshots,
		}
	})
	return changed ? next : null
}
