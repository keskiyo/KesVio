import type { AppInfo } from '../../../../entities/app'
import {
	filterFavoriteScenarios,
	rankScenariosByQuery,
} from '../../../../entities/scenario'
import type { PaletteResult, PaletteScenarioSearch } from './types'

export const MAX_RESULTS = 50

const SCENARIO_SUGGESTIONS = 3
const SCENARIO_MATCH_LIMIT = 5
const APPS_BEFORE_SCENARIOS = 3

export function paletteResults(
	apps: readonly AppInfo[],
	query: string,
	scenarioSearch: PaletteScenarioSearch | undefined,
): PaletteResult[] {
	const appResults = apps.map((app): PaletteResult => ({
		kind: 'app',
		key: `app-${app.id}`,
		app,
	}))
	if (!scenarioSearch) return appResults
	const {
		scenarios,
		apps: scenarioApps,
		favoriteScenarioIds,
	} = scenarioSearch
	const runnable = scenarios.filter(
		scenario =>
			scenario.launchIdentities.length || scenario.closeIdentities.length,
	)
	if (!runnable.length) return appResults
	const scenarioMatches = query
		? rankScenariosByQuery(runnable, scenarioApps, query)
		: filterFavoriteScenarios(runnable, favoriteScenarioIds)
	const scenarioResults = scenarioMatches
		.slice(0, query ? SCENARIO_MATCH_LIMIT : SCENARIO_SUGGESTIONS)
		.map((scenario): PaletteResult => ({
			kind: 'scenario',
			key: `scenario-${scenario.id}`,
			scenario,
		}))
	if (query) return [...appResults, ...scenarioResults]
	return [
		...appResults.slice(0, APPS_BEFORE_SCENARIOS),
		...scenarioResults,
		...appResults.slice(APPS_BEFORE_SCENARIOS),
	]
}

export const QUICK_LAUNCH_SHORTCUT_OWNER = 'quick-launch'
