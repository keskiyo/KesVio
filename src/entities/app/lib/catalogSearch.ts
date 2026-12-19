import type { AppInfo } from '../model/app.types'
import { appIdentity } from './appIdentity'
import type { AppLaunchStats } from './launchHistory'
import type { CategoryDefinition } from '../../category'
import { prepareQuery } from './search/query'
import { fieldsFor } from './search/searchFields'
import { scoreApp } from './search/scoring'

export function filterAppsByQuery(apps: AppInfo[], query: string): AppInfo[] {
	const prepared = prepareQuery(query)
	if (prepared.tokens.length === 0) return apps
	return apps.filter(app => scoreApp(fieldsFor(app), prepared) > 0)
}

interface ScoredApp {
	app: AppInfo
	score: number
	uses: number
}

function compareRanked(left: ScoredApp, right: ScoredApp): number {
	return (
		right.score - left.score ||
		right.uses - left.uses ||
		left.app.name.length - right.app.name.length ||
		left.app.name.localeCompare(right.app.name)
	)
}

function ranked(
	app: AppInfo,
	score: number,
	stats?: AppLaunchStats,
): ScoredApp {
	const uses = score > 0 && stats ? (stats[appIdentity(app)]?.count ?? 0) : 0
	return { app, score, uses: Math.min(uses, 20) }
}

export function rankAppsByQuery(
	apps: AppInfo[],
	query: string,
	stats?: AppLaunchStats,
): AppInfo[] {
	const prepared = prepareQuery(query)
	if (prepared.tokens.length === 0) return apps
	return apps
		.map(app => ranked(app, scoreApp(fieldsFor(app), prepared), stats))
		.filter(entry => entry.score > 0)
		.sort(compareRanked)
		.map(entry => entry.app)
}

export function rankAppsByQueryAndCategory(
	apps: AppInfo[],
	query: string,
	categories: CategoryDefinition[],
	stats?: AppLaunchStats,
): AppInfo[] {
	const ranked = rankAppsByQuery(apps, query, stats)
	const needle = query.trim().toLocaleLowerCase()
	if (!needle) return ranked
	const named = new Set(
		categories
			.filter(category =>
				category.label.toLocaleLowerCase().includes(needle),
			)
			.map(category => category.id),
	)
	if (named.size === 0) return ranked
	const alreadyRanked = new Set(ranked.map(app => app.id))
	return [
		...ranked,
		...apps.filter(
			app => named.has(app.category) && !alreadyRanked.has(app.id),
		),
	]
}

export function rankAppsByQueryTop(
	apps: AppInfo[],
	query: string,
	limit: number,
	stats?: AppLaunchStats,
): AppInfo[] {
	if (limit <= 0) return []
	const prepared = prepareQuery(query)
	if (prepared.tokens.length === 0) return apps.slice(0, limit)
	const top: ScoredApp[] = []
	for (const app of apps) {
		const score = scoreApp(fieldsFor(app), prepared)
		if (score === 0) continue
		const entry = ranked(app, score, stats)
		if (top.length === limit && compareRanked(entry, top[limit - 1]) >= 0)
			continue
		let low = 0
		let high = top.length
		while (low < high) {
			const middle = (low + high) >>> 1
			if (compareRanked(entry, top[middle]) < 0) high = middle
			else low = middle + 1
		}
		top.splice(low, 0, entry)
		if (top.length > limit) top.pop()
	}
	return top.map(entry => entry.app)
}
