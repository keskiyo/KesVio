import type { Scenario } from '../model/scenario.types'

export const MAX_TRAY_SCENARIOS = 5

export interface TrayScenarioEntry {
	id: string
	label: string
	favorite: boolean
}

export function pickTrayScenarios(
	scenarios: readonly Scenario[],
	favoriteIds: readonly string[],
	limit = MAX_TRAY_SCENARIOS,
): TrayScenarioEntry[] {
	if (limit <= 0) return []
	const byId = new Map(scenarios.map(scenario => [scenario.id, scenario]))
	return [...new Set(favoriteIds)]
		.map(id => byId.get(id))
		.filter((scenario): scenario is Scenario => scenario !== undefined)
		.slice(0, limit)
		.map(scenario => ({
			id: scenario.id,
			label: scenario.name,
			favorite: true,
		}))
}
