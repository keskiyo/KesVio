import {
	type AppsClient,
	appIdentity,
	appTargetIdentity,
} from '../../../entities/app'
import {
	ownedLaunchPatch,
	type LaunchHistoryOwner,
} from '../launchHistoryOwner'
import type {
	AppState,
	GetAppState,
	PersistPreferences,
	RekeyPendingLaunches,
	SetAppState,
} from '../types'

const LAUNCH_CEILING_MS = 3000
let sequence = 0

interface LaunchActionOptions {
	set: SetAppState
	get: GetAppState
	client: AppsClient
	persist: PersistPreferences
}

type LaunchActions = Pick<
	AppState,
	| 'markLaunching'
	| 'clearLaunching'
	| 'launch'
	| 'launchElevated'
	| 'closeApps'
>

export function createLaunchActions({
	set,
	get,
	client,
	persist,
}: LaunchActionOptions): LaunchActions & {
	rekeyPendingLaunches: RekeyPendingLaunches
} {
	const launchTimers = new Map<
		string,
		{ requestId: number; timer: ReturnType<typeof setTimeout> }
	>()
	const pendingLaunches = new Map<
		string,
		{
			elevated: boolean
			identity: string
			historyOwner: LaunchHistoryOwner
			result: Promise<void>
		}
	>()

	function recordSuccessfulLaunch(owner: LaunchHistoryOwner) {
		const patch = ownedLaunchPatch(get(), owner, Date.now())
		if (!patch) return
		set(patch)
		persist()
	}
	async function launch(
		app: Parameters<AppState['launch']>[0],
		elevated: boolean,
		run: (requestId: number) => Promise<void>,
	) {
		const pending = pendingLaunches.get(app.id)
		const identity = appTargetIdentity(app)
		if (pending?.elevated === elevated && pending.identity === identity)
			return pending.result
		if (pending || get().launchingIds.includes(app.id))
			throw new Error('Application is already launching.')
		set({ error: null })
		get().markLaunching(app.id)
		const requestId = ++sequence
		launchTimers.set(app.id, {
			requestId,
			timer: setTimeout(
				() => get().clearLaunching(app.id, requestId),
				LAUNCH_CEILING_MS,
			),
		})
		const statKey = appIdentity(app)
		const historyOwner: LaunchHistoryOwner = {
			identity: statKey,
			volume: app.volumeId ?? null,
			firstSeenAt: get().firstSeenAt[statKey] ?? Date.now(),
		}
		const result = Promise.resolve()
			.then(() => run(requestId))
			.then(() => recordSuccessfulLaunch(historyOwner))
			.catch((error: unknown) => {
				get().clearLaunching(app.id)
				throw error
			})
			.finally(() => pendingLaunches.delete(app.id))
		pendingLaunches.set(app.id, {
			elevated,
			identity,
			historyOwner,
			result,
		})
		return result
	}

	return {
		rekeyPendingLaunches(rekeys, apps) {
			const pendingIdentities = new Set<string>()
			for (const { historyOwner } of pendingLaunches.values()) {
				const next = rekeys.get(historyOwner.identity)
				if (next) {
					const matches = apps.filter(
						app => appIdentity(app) === next,
					)
					if (
						matches.length === 1 &&
						(matches[0].volumeId ?? null) === historyOwner.volume
					)
						historyOwner.identity = next
				}
				pendingIdentities.add(historyOwner.identity)
			}
			return pendingIdentities
		},
		markLaunching(id) {
			set(state =>
				state.launchingIds.includes(id)
					? state
					: { launchingIds: [...state.launchingIds, id] },
			)
		},
		clearLaunching(id, requestId) {
			const entry = launchTimers.get(id)
			if (requestId !== undefined && requestId !== entry?.requestId)
				return
			const timer = entry?.timer
			if (timer) {
				clearTimeout(timer)
				launchTimers.delete(id)
			}
			set(state =>
				state.launchingIds.includes(id)
					? {
							launchingIds: state.launchingIds.filter(
								appId => appId !== id,
							),
						}
					: state,
			)
		},
		launch(app) {
			return launch(app, false, requestId =>
				client.launchApp({
					id: app.id,
					requestId,
					expectedIdentity: appTargetIdentity(app),
				}),
			)
		},
		async launchElevated(app) {
			if (!client.launchAppElevated)
				throw new Error('Elevated launch is unavailable.')
			const run = client.launchAppElevated
			await launch(app, true, requestId =>
				run.call(client, {
					id: app.id,
					requestId,
					expectedIdentity: appTargetIdentity(app),
				}),
			)
		},
		async closeApps(
			ids,
			allowForce = false,
			expectedIdentities,
			protectedLaunches,
		) {
			set({ error: null })
			return client.closeApps(
				ids,
				allowForce,
				expectedIdentities,
				protectedLaunches,
			)
		},
	}
}
