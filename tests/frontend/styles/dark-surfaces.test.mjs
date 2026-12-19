import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readStylesheet } from './readStylesheet.mjs'

const css = readStylesheet()

it('centers desktop controls and respects reduced motion in disclosures', () => {
	expect(css).toMatch(/\.catalog-toolbar\s*\{[^}]*max-width: 68rem/)
	expect(css).toMatch(
		/prefers-reduced-motion: no-preference[^}]*details::details-content/,
	)
	expect(css).toContain('transition-behavior: allow-discrete')
})
describe('dark theme interaction states', () => {
	it('keeps the compact Settings heading accessible and four links in two columns', () => {
		const page = readFileSync(
			'src/pages/settings/ui/SettingsPage.tsx',
			'utf8',
		)
		const nav = readFileSync(
			'src/pages/settings/ui/components/SettingsNavigation.tsx',
			'utf8',
		)
		expect(page).toMatch(/<header[^>]*sr-only lg:not-sr-only/)
		expect(page).toContain('[overflow-anchor:none]')
		expect(nav).toMatch(/maintenance\s*\?\s*'grid-cols-2'/)
		expect(nav).toContain('sm:flex-wrap')
	})

	it('keeps both filter controls full size when a long name is clipped', () => {
		const chip = readFileSync(
			'src/widgets/app-header/ui/FilterChip.tsx',
			'utf8',
		)
		expect(chip).toMatch(/const CHIP_BUTTON\s*=\s*'[^']*shrink-0/)
		expect(chip).toContain('title={filter.name}')
		expect(css).toMatch(
			/@media \(min-width: 1024px\) and \(pointer: coarse\)\s*\{\s*\.catalog-toolbar\s*\{[^}]*100% - 25rem/,
		)
	})

	it('only aligns preview stacks when both columns are visible', () => {
		expect(css).toMatch(
			/@container \(min-width: 40rem\)\s*\{\s*\.more-preview-grid/,
		)
		expect(
			css.match(
				/margin-block-start: min\(\s*0px,\s*[^;]*--preview-height-difference/g,
			),
		).toHaveLength(2)
	})

	it('resolves secondary text and the error surface even without a shell', () => {
		const root = css.match(/:root\s*\{([^}]+)\}/)?.[1]
		expect(root).toMatch(/--text-secondary:\s*oklch\(/)
		expect(root).toMatch(/--surface-base:\s*var\(--surface-canvas\)/)
	})

	it('keeps focus visible without an idle glow at compact widths', () => {
		const search = css.match(/\.search-input\s*\{([^}]+)\}/)?.[1]
		expect(search).toBeTruthy()
		expect(search).not.toMatch(/gradient\(|box-shadow:/)
		expect(css).toMatch(/\.search-input:focus\s*\{[^}]*outline: 2px solid/)
	})

	it('keeps selected rows identifiable with system colours', () => {
		expect(css).toMatch(
			/@media \(forced-colors: active\)\s*\{\s*\.palette-result-selected[^}]*outline: 2px solid Highlight/,
		)
	})
})
