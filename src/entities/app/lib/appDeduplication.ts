import type { AppInfo } from '../model/app.types'

export function deduplicateVisibleApps(apps: AppInfo[]): AppInfo[] {
	const unique: AppInfo[] = []
	const byId = new Map<string, number>()
	const byPath = new Map<string, number>()

	const register = (entry: AppInfo, position: number, path: string) => {
		if (entry.id) byId.set(entry.id, position)
		byPath.set(path, position)
	}

	for (const app of apps) {
		const path = visiblePathKey(app)
		const index = byId.get(app.id) ?? byPath.get(path)
		if (index === undefined) {
			const position = unique.length
			unique.push(app)
			register(app, position, path)
			continue
		}

		const previous = unique[index]
		if ((previous.volumeId ?? null) !== (app.volumeId ?? null)) {
			const previousOffline =
				previous.targetAvailability ===
				'target.unverifiable.unmounted_volume'
			const incomingOffline =
				app.targetAvailability ===
				'target.unverifiable.unmounted_volume'
			if (
				(previousOffline && !incomingOffline) ||
				(!previous.volumeId && app.volumeId && !incomingOffline)
			) {
				const previousPath = visiblePathKey(previous)
				if (byPath.get(previousPath) === index)
					byPath.delete(previousPath)
				unique[index] = app
				register(app, index, path)
			}
			continue
		}
		unique[index] =
			visibleCandidateScore(app) > visibleCandidateScore(previous)
				? mergeVisibleApp(app, unique[index])
				: mergeVisibleApp(unique[index], app)
		register(unique[index], index, visiblePathKey(unique[index]))
	}

	return unique
}

function visiblePathKey(app: AppInfo): string {
	return (
		(app.volumeId ?? '') +
		'\0' +
		(app.preferenceIdentity ?? '') +
		'\0' +
		app.path
			.trim()
			.replace(/\//g, '\\')
			.replace(/\\+$/g, '')
			.toLocaleLowerCase()
	)
}

function mergeVisibleApp(primary: AppInfo, secondary: AppInfo): AppInfo {
	return {
		...primary,
		iconBase64: primary.iconBase64 ?? secondary.iconBase64,
		description: primary.description ?? secondary.description,
		version: primary.version ?? secondary.version,
		publisher: primary.publisher ?? secondary.publisher,
		productName: primary.productName ?? secondary.productName,
		originalFilename:
			primary.originalFilename ?? secondary.originalFilename,
		installLocation: primary.installLocation ?? secondary.installLocation,
		canonicalIdentity:
			primary.canonicalIdentity ?? secondary.canonicalIdentity,
		userPromoted:
			primary.userPromoted || secondary.userPromoted || undefined,
		userPlacedArtifact:
			primary.userPlacedArtifact ||
			secondary.userPlacedArtifact ||
			undefined,
		visibilityClass:
			primary.userPromoted || secondary.userPromoted
				? 'primary'
				: primary.visibilityClass,
		canUninstall: primary.canUninstall || secondary.canUninstall,
	}
}

function visibleCandidateScore(app: AppInfo): number {
	if (app.sourceKind === 'steam') return 5
	if (app.launchKind === 'shortcut') return 4
	if (app.launchKind === 'executable') return 3
	if (app.launchKind === 'app_user_model_id') return 2
	return 0
}
