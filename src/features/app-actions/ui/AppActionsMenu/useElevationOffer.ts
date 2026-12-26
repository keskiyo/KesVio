import { useEffect, useState } from 'react'
import { appTargetIdentity, type AppInfo } from '../../../../entities/app'
import { elevationOffer } from '../../lib/elevationOffer'
import type { AppFileActions } from '../../types'

export function useElevationOffer(
	app: AppInfo,
	isHidden: boolean,
	fileActions: AppFileActions,
): boolean {
	const offer = elevationOffer(app, isHidden, fileActions)
	const { canLaunchElevated } = fileActions
	const [answer, setAnswer] = useState<{ id: string; offered: boolean }>()
	const identity = JSON.stringify([app.id, appTargetIdentity(app)])

	useEffect(() => {
		if (offer !== 'ask-windows' || !canLaunchElevated) return
		let active = true
		canLaunchElevated(app).then(
			offered => {
				if (active) setAnswer({ id: identity, offered })
			},
			() => undefined,
		)
		return () => {
			active = false
		}
	}, [app, canLaunchElevated, offer, identity])

	if (offer === 'offered') return true
	return offer === 'ask-windows' && answer?.id === identity && answer.offered
}
