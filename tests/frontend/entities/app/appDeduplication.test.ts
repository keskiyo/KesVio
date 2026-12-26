import { describe, expect, it } from 'vitest'
import { deduplicateVisibleApps } from '../../../../src/entities/app/lib/appDeduplication'
import type { AppInfo } from '../../../../src/entities/app'

function app(
	value: Partial<AppInfo> & Pick<AppInfo, 'id' | 'name' | 'path'>,
): AppInfo {
	return {
		category: 'games',
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		...value,
	}
}

describe('deduplicateVisibleApps', () => {
	it('keeps distinct apps untouched', () => {
		const apps = [
			app({ id: 'steam', name: 'Steam', path: 'C:\\Steam\\steam.exe' }),
			app({
				id: 'chrome',
				name: 'Chrome',
				path: 'C:\\Chrome\\chrome.exe',
			}),
		]
		expect(deduplicateVisibleApps(apps)).toHaveLength(2)
	})

	it('collapses the same app found at the same path and merges metadata', () => {
		const apps = [
			app({
				id: 'a',
				name: 'Discord',
				path: 'C:\\Discord\\Discord.exe',
				iconBase64: null,
			}),
			app({
				id: 'b',
				name: 'Discord',
				path: 'C:\\Discord\\Discord.exe',
				launchKind: 'shortcut',
				iconBase64: 'data:image/png;base64,xxx',
				canUninstall: true,
			}),
		]
		const result = deduplicateVisibleApps(apps)
		expect(result).toHaveLength(1)
		// Shortcut scores higher, so it survives and absorbs the missing icon stays available.
		expect(result[0].iconBase64).toBe('data:image/png;base64,xxx')
		expect(result[0].canUninstall).toBe(true)
	})

	it('keeps distinct launch modes with the same executable path and separate durable identities', () => {
		const ordinary = app({
			id: 'target:office',
			name: 'LibreOffice',
			path: 'C:\\Apps\\LibreOffice\\soffice.exe',
			preferenceIdentity: 'preference:ordinary',
		})
		const safeMode = app({
			...ordinary,
			id: 'target:office|mode:safe',
			name: 'LibreOffice Safe Mode',
			preferenceIdentity: 'preference:safe',
		})
		expect(deduplicateVisibleApps([ordinary, safeMode])).toEqual([
			ordinary,
			safeMode,
		])
		expect(deduplicateVisibleApps([safeMode, ordinary])).toEqual([
			safeMode,
			ordinary,
		])
	})

	it('still merges same-path cards that share the same durable identity', () => {
		const ordinary = app({
			id: 'office-a',
			name: 'Office',
			path: 'C:\\Apps\\Office.exe',
			preferenceIdentity: 'preference:office',
		})
		const shortcut = app({
			...ordinary,
			id: 'office-b',
			launchKind: 'shortcut',
			iconBase64: 'data:image/png;base64,AAAA',
		})
		expect(deduplicateVisibleApps([ordinary, shortcut])).toMatchObject([
			{
				id: shortcut.id,
				iconBase64: shortcut.iconBase64,
				preferenceIdentity: ordinary.preferenceIdentity,
			},
		])
	})

	it('does not merge apps from conflicting publishers', () => {
		const apps = [
			app({
				id: 'a',
				name: 'Setup',
				path: 'C:\\One\\setup.exe',
				publisher: 'Acme Inc',
			}),
			app({
				id: 'b',
				name: 'Setup',
				path: 'C:\\Two\\setup.exe',
				publisher: 'Globex LLC',
			}),
		]
		expect(deduplicateVisibleApps(apps)).toHaveLength(2)
	})

	it('does not infer duplicates from name families in the UI', () => {
		const apps = [
			app({
				id: 'portable-a',
				name: 'TablePlus',
				path: 'D:\\Tools\\TablePlus\\TablePlus.exe',
			}),
			app({
				id: 'portable-b',
				name: 'TablePlus',
				path: 'E:\\Tools\\TablePlus\\TablePlus.exe',
			}),
		]

		expect(deduplicateVisibleApps(apps)).toHaveLength(2)
	})
	it('never merges metadata from two known volumes that had the same letter and path', () => {
		const old = app({
			id: 'older',
			name: 'Old Editor',
			path: 'F:\\Tools\\editor.exe',
			sourceKind: 'portable',
			volumeId: '11111111',
			publisher: 'Old publisher',
			iconBase64: 'data:image/png;base64,AAAA',
		})
		const current = app({
			id: 'current',
			name: 'New Editor',
			path: old.path,
			sourceKind: 'portable',
			volumeId: '22222222',
		})
		expect(deduplicateVisibleApps([old, current])).toEqual([old, current])
	})

	it('keeps the mounted record without importing an unmounted volume icon on a raw-id collision', () => {
		const old = app({
			id: 'same',
			name: 'Old Editor',
			path: 'F:\\Tools\\editor.exe',
			sourceKind: 'portable',
			launchKind: 'shortcut',
			volumeId: '11111111',
			targetAvailability: 'target.unverifiable.unmounted_volume',
			publisher: 'Old publisher',
			iconBase64: 'data:image/png;base64,AAAA',
		})
		const current = app({
			id: 'same',
			name: 'New Editor',
			path: old.path,
			sourceKind: 'portable',
			volumeId: '22222222',
		})
		expect(deduplicateVisibleApps([old, current])).toEqual([current])
		expect(deduplicateVisibleApps([current, old])).toEqual([current])
	})
})
