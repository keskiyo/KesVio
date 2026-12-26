import { appIdentity } from '../../entities/app'
import { reconcileScenarios } from '../../entities/scenario'
import { normalizeTrayPins } from '../../entities/system'
import { reconcileDriveCategories } from './driveCategories'
import { identityRekeys, rekeyRecord } from './identityRekey'
import {
	isolateForeignIdentities,
	reconcileFirstSeen,
	rekeyFirstSeen,
} from './firstSeen'
import { reconcileMarks } from './reconciliation'
import { undoUsesChangedKey, undoUsesRemovedCategory } from './undoApply'
import type { AppState } from './types'

export function adoptCatalog(
	state: AppState,
	apps: AppState['apps'],
	removeMissingCategories = true,
) {
	apps = isolateForeignIdentities(apps, state)
	const rekeys = identityRekeys(state.apps, apps, state.firstSeenVolumes)
	const volumes = new Map(apps.map(app => [appIdentity(app), app.volumeId]))
	for (const [old, next] of rekeys) {
		const recorded = state.firstSeenVolumes[old]
		if (recorded && volumes.get(next) !== recorded) rekeys.delete(old)
	}
	const changedKeys = new Set(rekeys.keys())
	if (state.undoable) {
		const ids = new Map(apps.map(app => [app.id, appIdentity(app)]))
		for (const app of state.apps)
			if (
				ids.get(app.id) !== appIdentity(app) &&
				volumes.has(appIdentity(app))
			)
				changedKeys.add(app.id)
	}
	const firstSeen = reconcileFirstSeen(
		apps,
		rekeyFirstSeen(
			{
				firstSeenAt: state.firstSeenAt,
				firstSeenVolumes: state.firstSeenVolumes,
			},
			rekeys,
		),
		Date.now(),
	)
	const appLaunchStats = rekeyRecord(state.appLaunchStats, rekeys)
	const marks = reconcileMarks(state, apps, rekeys)
	const scenarios = reconcileScenarios(state.scenarios, apps, rekeys)
	const trayPins = state.trayPins.some(
		pin => pin.kind === 'app' && rekeys.has(pin.identity),
	)
		? normalizeTrayPins(
				state.trayPins
					.filter(
						pin =>
							pin.kind !== 'app' ||
							!rekeys.persistent?.has(pin.identity) ||
							!state.trayPins.some(
								other =>
									other.kind === 'app' &&
									other.identity === rekeys.get(pin.identity),
							),
					)
					.map(pin =>
						pin.kind === 'app'
							? {
									...pin,
									identity:
										rekeys.get(pin.identity) ??
										pin.identity,
								}
							: pin,
					),
			)
		: state.trayPins
	const drives = reconcileDriveCategories(
		marks ? { ...state, ...marks } : state,
		apps,
		removeMissingCategories,
	)
	return {
		rekeys,
		patch: {
			apps,
			...(undoUsesChangedKey(state.undoable?.patch, changedKeys) ||
			(drives &&
				undoUsesRemovedCategory(
					state.undoable?.patch,
					state.categories,
					drives.categories,
				))
				? { undoable: null }
				: {}),
			...firstSeen,
			appLaunchStats,
			trayPins,
			...marks,
			...(scenarios ? { scenarios } : {}),
			...(drives ?? {}),
		},
		changed:
			firstSeen.firstSeenAt !== state.firstSeenAt ||
			firstSeen.firstSeenVolumes !== state.firstSeenVolumes ||
			appLaunchStats !== state.appLaunchStats ||
			trayPins !== state.trayPins ||
			Boolean(marks || scenarios || drives),
	}
}
