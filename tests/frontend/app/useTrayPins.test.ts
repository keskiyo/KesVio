import { expect, it } from 'vitest'
import { resolveTrayPins } from '../../../src/app/model/useTrayPins'
import type { AppInfo } from '../../../src/entities/app'
import type { TrayPin } from '../../../src/entities/system'

it('keeps an unavailable portable pin in its slot and resolves its new id on reconnect', () => {
	const portable: AppInfo = {
		id: 'editor-old',
		preferenceIdentity: 'portable-editor',
		name: 'Portable editor',
		path: 'F:\\Tools\\Editor.exe',
		category: 'utilities',
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'portable',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		targetAvailability: 'target.unverifiable.unmounted_volume',
	}
	const pins: TrayPin[] = [
		{ kind: 'app', identity: 'portable-editor', label: 'Portable editor' },
		{ kind: 'scenario', identity: 'missing-work', label: 'Work' },
	]
	expect(resolveTrayPins(pins, [portable], [])).toEqual([
		{ kind: 'app', id: null, label: 'Portable editor' },
		{ kind: 'scenario', id: null, label: 'Work' },
	])
	const reconnected = {
		...portable,
		id: 'editor-new',
		path: 'E:\\Tools\\Editor.exe',
		targetAvailability: undefined,
	}
	expect(resolveTrayPins(pins, [reconnected], [])).toEqual([
		{
			kind: 'app',
			id: 'editor-new',
			label: 'Portable editor',
			expectedIdentity: '|portable-editor',
		},
		{ kind: 'scenario', id: null, label: 'Work' },
	])
})
