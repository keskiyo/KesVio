import {
	appTargetIdentity,
	type AppInfo,
	type CatalogDiagnostics,
} from '../../entities/app'

export type CatalogGenerationOrder = 'stale' | 'same' | 'newer'

export function catalogGenerationOrder(
	incoming: number | null | undefined,
	current: number,
): CatalogGenerationOrder {
	const generation = incoming ?? 0
	if (generation < current) return 'stale'
	return generation === current ? 'same' : 'newer'
}

export function newerDiagnostics(
	current: CatalogDiagnostics | null,
	incoming: CatalogDiagnostics | null | undefined,
): CatalogDiagnostics | null {
	if (!incoming) return current
	if (current && incoming.completedAt < current.completedAt) return current
	return incoming
}

export function mergeIcon(
	previous: AppInfo | undefined,
	next: AppInfo,
): AppInfo {
	return previous?.iconBase64 &&
		!next.iconBase64 &&
		(previous.volumeId ?? null) === (next.volumeId ?? null)
		? { ...next, iconBase64: previous.iconBase64 }
		: next
}

function sameRecord(left: AppInfo, right: AppInfo): boolean {
	if (left === right) return true
	const keys = Object.keys(right) as Array<keyof AppInfo>
	return (
		keys.length === Object.keys(left).length &&
		keys.every(key => {
			if (!Object.prototype.hasOwnProperty.call(left, key)) return false
			const a = left[key]
			const b = right[key]
			return (
				a === b ||
				(Array.isArray(a) &&
					Array.isArray(b) &&
					a.length === b.length &&
					a.every((value, index) => value === b[index]))
			)
		})
	)
}

export function keepHeldRecords(
	held: AppInfo[],
	incoming: AppInfo[],
	order: CatalogGenerationOrder,
	observedSnapshot = false,
): AppInfo[] {
	const previous = new Map(held.map(app => [app.id, app]))
	return [
		...new Map(
			incoming.map(app => {
				const earlier = previous.get(app.id)
				if (
					order === 'same' &&
					earlier &&
					appTargetIdentity(earlier) === appTargetIdentity(app)
				) {
					const refreshed =
						observedSnapshot &&
						app.volumeId &&
						(earlier.targetAvailability ?? null) !==
							(app.targetAvailability ?? null)
							? {
									...earlier,
									targetAvailability: app.targetAvailability,
								}
							: earlier
					return [app.id, refreshed]
				}
				const next = mergeIcon(earlier, app)
				return [
					app.id,
					observedSnapshot && earlier && sameRecord(earlier, next)
						? earlier
						: next,
				]
			}),
		).values(),
	]
}
