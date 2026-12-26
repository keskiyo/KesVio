import { useCallback, useEffect, useRef, useState } from 'react'
import {
	appIdentity,
	appTargetIdentity,
	type AppInfo,
	type CloseAppsResult,
	type CloseProgress,
} from '../../../entities/app'
import { resolveScenarioLists, type Scenario } from '../../../entities/scenario'
import { closeStageLabel } from '../lib/closeStageLabel'
import type { ScenarioRunProgress, ScenarioRunSummary } from '../types'

interface RunnerOptions {
	apps: AppInfo[]
	readApps?(): AppInfo[]
	scenarios: Scenario[]
	launch(app: AppInfo): Promise<void>
	closeApps(
		ids: string[],
		allowForce?: boolean,
		expectedIdentities?: Record<string, string>,
		protectedLaunches?: Record<string, string>,
	): Promise<CloseAppsResult>
	onCloseProgress?(
		handler: (progress: CloseProgress) => void,
	): Promise<() => void>
	onStarted?(id: string): void
	onFinished?(summary: ScenarioRunSummary): void
}

export function useScenarioRunner({
	apps,
	readApps,
	scenarios,
	launch,
	closeApps,
	onCloseProgress,
	onStarted,
	onFinished,
}: RunnerOptions) {
	const [runningId, setRunningId] = useState<string | null>(null)
	const [progress, setProgress] = useState<ScenarioRunProgress | null>(null)
	const activeRef = useRef(false)

	useEffect(() => {
		if (!onCloseProgress) return
		let active = true
		let stop: (() => void) | undefined
		void onCloseProgress(stage => {
			if (!active || !activeRef.current) return
			setProgress(current =>
				current?.phase === 'closing'
					? { ...current, detail: closeStageLabel(stage) }
					: current,
			)
		})
			.then(unsubscribe => {
				if (active) stop = unsubscribe
				else unsubscribe()
			})
			.catch(() => {})
		return () => {
			active = false
			stop?.()
		}
	}, [onCloseProgress])

	const run = useCallback(
		async (scenario: Scenario) => {
			if (activeRef.current) return
			activeRef.current = true
			setRunningId(scenario.id)
			onStarted?.(scenario.id)
			const currentApps = () => readApps?.() ?? apps
			const { launch: toLaunch, close: toClose } = resolveScenarioLists(
				scenario,
				currentApps(),
			)
			const liveTarget = (app: AppInfo): AppInfo | undefined => {
				const matches = currentApps().filter(
					candidate =>
						appIdentity(candidate) === appIdentity(app) &&
						(candidate.volumeId ?? null) === (app.volumeId ?? null),
				)
				return matches.length === 1 ? matches[0] : undefined
			}
			const launchedTargets = new Map<string, string>()
			const summary: ScenarioRunSummary = {
				scenarioName: scenario.name,
				launched: 0,
				launchFailed: 0,
				...(toLaunch.missing
					? { missingLaunch: toLaunch.missing }
					: {}),
				...(toClose.missing ? { missingClose: toClose.missing } : {}),
				closed: 0,
				notRunning: 0,
				blocked: 0,
				closeFailed: 0,
				unavailable: 0,
				closeUnavailable: false,
			}
			setProgress({
				phase: 'launching',
				completed: 0,
				total: toLaunch.apps.length,
			})
			try {
				for (const [index, app] of toLaunch.apps.entries()) {
					try {
						const current = liveTarget(app)
						if (!current) {
							summary.missingLaunch =
								(summary.missingLaunch ?? 0) + 1
						} else {
							launchedTargets.set(
								current.id,
								appTargetIdentity(current),
							)
							await launch(current)
							summary.launched += 1
						}
					} catch {
						summary.launchFailed += 1
					}
					setProgress({
						phase: 'launching',
						completed: index + 1,
						total: toLaunch.apps.length,
					})
				}
				const closeTargets = toClose.apps.flatMap(app => {
					const current = liveTarget(app)
					if (current && !launchedTargets.has(current.id))
						return [current]
					summary.missingClose = (summary.missingClose ?? 0) + 1
					return []
				})
				if (closeTargets.length) {
					setProgress({
						phase: 'closing',
						completed: 0,
						total: closeTargets.length,
					})
					try {
						const result = await closeApps(
							closeTargets.map(app => app.id),
							scenario.forceClose ?? true,
							Object.fromEntries(
								closeTargets.map(app => [
									app.id,
									appTargetIdentity(app),
								]),
							),
							Object.fromEntries(launchedTargets),
						)
						summary.closed = result.closed
						summary.notRunning = result.notRunning
						summary.blocked = result.blocked ?? 0
						summary.closeFailed = result.failed
						summary.unavailable = result.unavailable
					} catch {
						summary.closeUnavailable = true
					}
					setProgress({
						phase: 'closing',
						completed: closeTargets.length,
						total: closeTargets.length,
					})
				}
			} finally {
				activeRef.current = false
				setRunningId(null)
				setProgress(null)
				onFinished?.(summary)
			}
		},
		[apps, readApps, closeApps, launch, onFinished, onStarted],
	)

	const runById = useCallback(
		(id: string) => {
			const scenario = scenarios.find(entry => entry.id === id)
			if (scenario) void run(scenario)
		},
		[run, scenarios],
	)

	return {
		run,
		runById,
		runningId,
		runningName:
			scenarios.find(entry => entry.id === runningId)?.name ?? null,
		isRunning: runningId !== null,
		progress,
	}
}
