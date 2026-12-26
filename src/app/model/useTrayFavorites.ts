import { useEffect, useMemo, useRef } from 'react'
import { toast } from 'sonner'
import {
	appTargetIdentity,
	isCatalogArtifact,
	type AppInfo,
	type AppView,
} from '../../entities/app'
import type { SystemClient, TrayFavoriteEntry } from '../../entities/system'

import { useTrayMenuSync } from './useTrayMenuSync'

const MAX_TRAY_FAVORITES = 5

interface TrayFavoritesOptions {
	systemClient: Pick<
		SystemClient,
		'setTrayFavorites' | 'onTrayLaunchApp' | 'onTrayShowFavorites'
	>
	apps: AppInfo[]
	favoriteAppIds: string[]
	onLaunch(app: AppInfo): Promise<void>
	selectView(view: AppView): void
}

function isTrayLaunchable(app: AppInfo): boolean {
	return (
		!isCatalogArtifact(app) &&
		app.visibilityClass !== 'auxiliary' &&
		app.visibilityClass !== 'rejected' &&
		app.targetAvailability !== 'target.unverifiable.unmounted_volume' &&
		app.targetAvailability !== 'target.missing'
	)
}
export function pickTrayFavorites(
	apps: AppInfo[],
	favoriteAppIds: string[],
): { entries: TrayFavoriteEntry[]; more: boolean } {
	const byId = new Map(apps.map(app => [app.id, app]))
	const favorites = favoriteAppIds
		.map(id => byId.get(id))
		.filter(
			(app): app is AppInfo => app !== undefined && isTrayLaunchable(app),
		)
	return {
		entries: favorites.slice(0, MAX_TRAY_FAVORITES).map(app => ({
			id: app.id,
			label: app.name,
			expectedIdentity: appTargetIdentity(app),
		})),
		more: favorites.length > MAX_TRAY_FAVORITES,
	}
}

export function useTrayFavorites({
	systemClient,
	apps,
	favoriteAppIds,
	onLaunch,
	selectView,
}: TrayFavoritesOptions) {
	const latest = useRef({ apps, onLaunch, selectView })
	latest.current = { apps, onLaunch, selectView }
	const { setTrayFavorites } = systemClient
	const picked = useMemo(
		() => pickTrayFavorites(apps, favoriteAppIds),
		[apps, favoriteAppIds],
	)
	const send = useMemo(
		() =>
			setTrayFavorites &&
			((value: ReturnType<typeof pickTrayFavorites>) =>
				setTrayFavorites(value.entries, value.more)),
		[setTrayFavorites],
	)
	useTrayMenuSync(picked, send)

	useEffect(() => {
		let active = true
		const stops: Array<() => void> = []
		const hold = (registration: Promise<() => void> | undefined) => {
			registration
				?.then(stop => {
					if (active) stops.push(stop)
					else stop()
				})
				.catch(() => {})
		}
		hold(
			systemClient.onTrayLaunchApp?.((id, expectedIdentity) => {
				if (!active) return
				const app = latest.current.apps.find(
					candidate =>
						candidate.id === id &&
						isTrayLaunchable(candidate) &&
						appTargetIdentity(candidate) === expectedIdentity,
				)
				if (app) void latest.current.onLaunch(app)
				else toast.error('This app is no longer in the catalog')
			}),
		)
		hold(
			systemClient.onTrayShowFavorites?.(() => {
				if (active) latest.current.selectView('favorites')
			}),
		)
		return () => {
			active = false
			stops.splice(0).forEach(stop => stop())
		}
	}, [systemClient])
}
