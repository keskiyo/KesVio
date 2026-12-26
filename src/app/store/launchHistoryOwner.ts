import { appIdentity, recordLaunchStat } from '../../entities/app'
import type { AppState } from './types'

export interface LaunchHistoryOwner {
	identity: string
	volume: string | null
	firstSeenAt: number
}

export function ownedLaunchPatch(
	state: AppState,
	owner: LaunchHistoryOwner,
	now: number,
): Partial<AppState> | null {
	const recorded = state.firstSeenVolumes[owner.identity]
	if (
		(recorded && recorded !== owner.volume) ||
		state.apps.some(
			app =>
				appIdentity(app) === owner.identity &&
				(app.volumeId ?? null) !== owner.volume,
		)
	)
		return null
	return {
		appLaunchStats: recordLaunchStat(
			state.appLaunchStats,
			owner.identity,
			now,
		),
		...(owner.volume && !recorded
			? {
					firstSeenAt: {
						...state.firstSeenAt,
						[owner.identity]:
							state.firstSeenAt[owner.identity] ??
							owner.firstSeenAt,
					},
					firstSeenVolumes: {
						...state.firstSeenVolumes,
						[owner.identity]: owner.volume,
					},
				}
			: {}),
	}
}
