import { useMemo } from 'react'
import {
	appIdentity,
	appTargetIdentity,
	type AppInfo,
} from '../../entities/app'
import type { Scenario } from '../../entities/scenario'
import type { SystemClient, TrayPin, TrayPinEntry } from '../../entities/system'
import { useTrayMenuSync } from './useTrayMenuSync'

export function resolveTrayPins(
	pins: TrayPin[],
	apps: AppInfo[],
	scenarios: Scenario[],
): TrayPinEntry[] {
	return pins.map(pin => {
		if (pin.kind === 'scenario') {
			const scenario = scenarios.find(({ id }) => id === pin.identity)
			return {
				kind: pin.kind,
				id: scenario?.id ?? null,
				label: scenario?.name ?? pin.label,
			}
		}
		const matches = apps.filter(app => appIdentity(app) === pin.identity)
		const app = matches.length === 1 ? matches[0] : undefined
		const unavailable =
			app?.targetAvailability ===
				'target.unverifiable.unmounted_volume' ||
			app?.targetAvailability === 'target.missing'
		return {
			kind: pin.kind,
			id: unavailable ? null : (app?.id ?? null),
			label: app?.name ?? pin.label,
			...(app && !unavailable
				? { expectedIdentity: appTargetIdentity(app) }
				: {}),
		}
	})
}

export function useTrayPins(
	client: Pick<SystemClient, 'setTrayPins'>,
	pins: TrayPin[],
	apps: AppInfo[],
	scenarios: Scenario[],
) {
	const entries = useMemo(
		() => resolveTrayPins(pins, apps, scenarios),
		[apps, pins, scenarios],
	)
	useTrayMenuSync(entries, client.setTrayPins)
}
