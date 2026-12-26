import {
	type AppInfo,
	type AppLaunchStats,
	appIdentity,
	rankByFrecency,
	selectRecentApps,
} from '../../../entities/app'

const PALETTE_SUGGESTIONS = 12

interface PaletteSuggestionInput {
	apps: AppInfo[]
	favoriteAppIds: string[]
	firstSeenAt: Record<string, number>
	appLaunchStats: AppLaunchStats
	now: number
}

export function buildPaletteSuggestions({
	apps,
	favoriteAppIds,
	firstSeenAt,
	appLaunchStats,
	now,
}: PaletteSuggestionInput): AppInfo[] {
	const favorites = new Set(favoriteAppIds)
	const suggestions: AppInfo[] = []
	const rest: AppInfo[] = []
	for (const app of apps) {
		if (favorites.has(app.id)) {
			suggestions.push(app)
			if (suggestions.length === PALETTE_SUGGESTIONS) return suggestions
		} else rest.push(app)
	}

	const habitual = rankByFrecency(rest, appLaunchStats, now)
	const remaining = PALETTE_SUGGESTIONS - suggestions.length
	if (habitual.length >= remaining)
		return suggestions.concat(habitual.slice(0, remaining))

	const launched = new Set(habitual)
	const recent = selectRecentApps(
		rest.filter(app => !launched.has(app)),
		app => firstSeenAt[appIdentity(app)] ?? 0,
		remaining - habitual.length,
	)
	return suggestions.concat(habitual, recent)
}
