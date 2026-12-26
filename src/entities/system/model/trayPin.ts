export const MAX_TRAY_PINS = 3

export interface TrayPin {
	kind: 'app' | 'scenario'
	identity: string
	label: string
}

export interface TrayPinEntry {
	kind: TrayPin['kind']
	id: string | null
	label: string
	expectedIdentity?: string
}

export function trayPinKey(pin: TrayPin): string {
	return `${pin.kind}:${pin.identity}`
}

export function normalizeTrayPins(value: unknown): TrayPin[] {
	if (!Array.isArray(value)) return []
	const result: TrayPin[] = []
	const seen = new Set<string>()
	for (const item of value) {
		if (!item || typeof item !== 'object') continue
		const { kind, identity, label } = item as Record<string, unknown>
		if (
			(kind !== 'app' && kind !== 'scenario') ||
			typeof identity !== 'string' ||
			!identity.trim() ||
			identity.length > 1024 ||
			typeof label !== 'string' ||
			!label.trim()
		)
			continue
		const pin: TrayPin = {
			kind,
			identity,
			label: Array.from(label.trim()).slice(0, 256).join(''),
		}
		const key = trayPinKey(pin)
		if (seen.has(key)) continue
		seen.add(key)
		result.push(pin)
		if (result.length === MAX_TRAY_PINS) break
	}
	return result
}
