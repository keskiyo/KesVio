import { expect, it } from 'vitest'
import { normalizePreferences } from '../../../../src/app/store/preferences'

it('migrates existing preferences and keeps three valid unique tray pins in user order', () => {
	expect(normalizePreferences({ version: 24 }).trayPins).toEqual([])
	const first = { kind: 'app', identity: 'editor', label: 'Editor' }
	const second = { kind: 'scenario', identity: 'work', label: 'Work' }
	const third = { kind: 'app', identity: 'portable', label: 'Portable' }
	const upgraded = normalizePreferences({
		version: 25,
		trayPins: [
			null,
			first,
			first,
			second,
			third,
			{ ...third, identity: 'fourth' },
		],
	})
	expect(upgraded.version).toBe(25)
	expect(upgraded.trayPins).toEqual([first, second, third])
})
