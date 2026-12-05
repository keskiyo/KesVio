import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const appInfo = readFileSync(
	'src/features/view-app-details/ui/AppInfoDialog/AppIdentityHeader.tsx',
	'utf8',
)
const publisher = readFileSync(
	'src/widgets/catalog-content/ui/CategorySection/GroupDialog.tsx',
	'utf8',
)
const submenu = readFileSync(
	'src/features/app-actions/ui/AppActionsMenu/CategorySubmenu.tsx',
	'utf8',
)
const trayPinPicker = readFileSync(
	'src/features/manage-tray-pins/ui/TrayPinPicker.tsx',
	'utf8',
)
const wrapsLongWords = /\b(?:wrap-anywhere|break-all)\b/

describe('long external labels in catalog overlays', () => {
	it('lets the app name and description wrap and constrains both metadata chips', () => {
		const title = appInfo.match(/<h2 className="([^"]+)"/)?.[1]
		const description = appInfo.match(/<p className="([^"]+)"/)?.[1]
		expect(title).toMatch(wrapsLongWords)
		expect(description).toMatch(wrapsLongWords)
		for (const text of [
			'v{displayVersion(app.version)}',
			'{categoryLabel(categories, app.category)}',
		]) {
			const start = appInfo.indexOf(text)
			const chip = appInfo.slice(
				appInfo.lastIndexOf('<span', start),
				start,
			)
			expect(chip).toMatch(/\bmax-w-full\b/)
			expect(chip).toMatch(wrapsLongWords)
		}
	})

	it('discloses the full publisher label and reserves room for Close', () => {
		const heading = publisher.match(/<h2[^>]+>/)?.[0]
		const close = publisher.match(/<button[\s\S]*?>/)?.[0]
		expect(heading).toContain('title={publisher}')
		expect(close).toMatch(/\bshrink-0\b/)
	})

	it('wraps an unbroken custom category within the Move to menu', () => {
		const label = submenu.match(
			/<span className="([^"]+)">\s*\{categoryLabel/,
		)?.[1]
		expect(label).toMatch(wrapsLongWords)
	})

	it('keeps focus inside the tray pin search field in forced colors', () => {
		const search = trayPinPicker.match(/<input\b[\s\S]*?\/>/)?.[0]
		expect(search).toContain('focus-visible:-outline-offset-2!')
	})
})
