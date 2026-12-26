import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ROW_CHIP } from '../../../src/pages/settings/data'
import {
	ACTION_BUTTON,
	ACTION_BUTTON_NEUTRAL,
	ACTION_BUTTON_PRIMARY,
	ACTION_BUTTON_QUIET,
} from '../../../src/shared/ui/buttonVariants'

const read = file => readFileSync(file, 'utf8')

const general = read('src/pages/settings/ui/sections/GeneralSettings.tsx')
const shortcuts = read('src/pages/settings/ui/sections/KeyboardShortcuts.tsx')
const globalShortcut = read(
	'src/pages/settings/ui/sections/GlobalShortcutRow/GlobalShortcutRow.tsx',
)
const updates = read(
	'src/pages/settings/ui/sections/SettingsUpdateControls.tsx',
)
const density = read('src/pages/settings/ui/components/DensityControl.tsx')
const cardActions = [
	'src/pages/settings/ui/sections/CatalogMaintenance.tsx',
	'src/pages/settings/ui/sections/UnclassifiedApps/UnclassifiedApps.tsx',
	'src/pages/backup-restore/ui/ExportSettingsCard.tsx',
	'src/pages/backup-restore/ui/RecoverySettingsCard/ImportRecoveryMethod.tsx',
	'src/pages/backup-restore/ui/RecoverySettingsCard/LocalRecoveryMethod.tsx',
	'src/pages/catalog-health/ui/CatalogHealthSummary.tsx',
	'src/pages/catalog-health/ui/DiagnosticsLog/DiagnosticsLog.tsx',
].map(read)

/**
 * The trailing control of a settings row used to be written out at each call site, so the shortcut
 * chip stood 30px tall with an `lg` radius, `Open` 34px, and the density control 38px with an `xl`
 * radius — three heights and two corner radii down one column. Every one of them now derives from
 * `ACTION_BUTTON`, which is the shape the card actions below already used; the Catalog Health and
 * Backup & Restore pages under More reuse the same shared shape instead of a copy.
 */
describe('settings row controls', () => {
	it('lets dual controls wrap before squeezing the row description into a narrow column', () => {
		const row = read('src/pages/settings/ui/components/SettingsRow.tsx')
		expect(row).toContain('sm:flex-wrap')
		expect(row).toContain('sm:flex-[1_1_14rem]')
	})

	it('wraps long backup names and stacks the actions when both cannot fit', () => {
		const confirmation = read(
			'src/pages/backup-restore/ui/BackupConfirmation.tsx',
		)
		expect(confirmation).toContain('wrap-anywhere')
		expect(confirmation).toContain(
			'repeat(auto-fit,minmax(min(100%,8.5rem),1fr))',
		)
		expect(confirmation).toContain('ACTION_BUTTON_NEUTRAL')
		expect(confirmation).toContain('ACTION_BUTTON_PRIMARY')
	})

	it('keeps the neutral border distinct and limits the accent border to buttons', () => {
		const styles = read('src/app/styles/navigation.css')
		expect(ACTION_BUTTON_NEUTRAL).toContain('border-(--control-border)')
		expect(ACTION_BUTTON_NEUTRAL).toContain(
			'enabled:hover:border-(--control-hover)',
		)
		expect(styles).toMatch(
			/button\.utility-accent-button\s*\{[^}]*border: 1px solid var\(--utility-accent-border\)/,
		)
	})

	it('derives every variant from the one shared shape', () => {
		for (const [name, variant] of Object.entries({
			ACTION_BUTTON_PRIMARY,
			ACTION_BUTTON_QUIET,
			ACTION_BUTTON_NEUTRAL,
			ROW_CHIP,
		})) {
			expect(variant, `${name} extends ACTION_BUTTON`).toContain(
				ACTION_BUTTON,
			)
		}
	})

	it('gives each trailing control in a row that shape', () => {
		expect(shortcuts).toContain('ROW_CHIP')
		expect(globalShortcut).toContain('<ShortcutRow')
		expect(globalShortcut).toContain('ACTION_BUTTON')
		expect(general).toContain('ACTION_BUTTON_PRIMARY')
		expect(updates).toContain('ACTION_BUTTON_PRIMARY')
		expect(updates).toContain('ACTION_BUTTON_QUIET')
	})

	it('keeps the shortcut buttons focus ring inside the group that clips them', () => {
		// The group rounds its corners with overflow-hidden, so an outer ring was cut down to a
		// single violet stripe beside the pencil once a keystroke made focus visible.
		expect(globalShortcut).toContain('overflow-hidden')
		const buttons = [
			...globalShortcut.matchAll(/\$\{ACTION_BUTTON\}[^`]*/g),
		]
		expect(buttons.length).toBeGreaterThan(0)
		for (const [classes] of buttons)
			expect(classes).toContain('focus-visible:-outline-offset-2!')
	})

	it('lets the density choices fill the settings row', () => {
		expect(density).toContain('min-h-11 w-full grid-cols-3')
		expect(density).not.toMatch(/\b(?:ml-auto|w-80|max-w-full)\b/)
	})

	it('leaves no hand-written button geometry in those rows', () => {
		for (const source of [general, shortcuts, globalShortcut, updates]) {
			expect(source).not.toMatch(/rounded-(lg|xl) px-[\d.]+ py-[\d.]+/)
			expect(source).not.toMatch(/\bmin-h-\d/)
		}
	})

	// The Copy diagnostics row was a hand-written `flex justify-end`, so on a 446 px window the
	// button sat at its content width in the corner while every other card action filled the card.
	it('stacks the unrecognised-applications action on the shared action row', () => {
		const unrecognised = read(
			'src/pages/settings/ui/sections/UnclassifiedApps/UnclassifiedApps.tsx',
		)

		expect(unrecognised).toContain('ACTION_ROW')
		expect(unrecognised).not.toMatch(
			/className="flex items-center justify-end/,
		)
	})

	// Dialog confirmations keep their own smaller `CONFIRM_BUTTON` shape; this is only about the
	// full-size card action, which was the same string written out three times.
	it('keeps the card actions on the shared shape rather than a copy of it', () => {
		for (const source of cardActions) {
			expect(source).not.toContain(
				'${ACTION_BUTTON} utility-accent-button',
			)
			expect(source).not.toContain('border border-slate-300 bg-slate-100')
			expect(source).toMatch(/ACTION_BUTTON_(?:PRIMARY|NEUTRAL)/)
		}
	})
})
