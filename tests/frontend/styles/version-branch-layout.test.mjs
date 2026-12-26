import { describe, expect, it } from 'vitest'
import { readStylesheet } from './readStylesheet.mjs'

const stylesheet = readStylesheet(
	'src/widgets/catalog-content/ui/AppRow/versions.css',
)

describe('version branch layout', () => {
	it('keeps primary rows and version branches in separate shared tracks while expanding', () => {
		expect(stylesheet).toMatch(
			/\.app-version-group\s*\{[^}]*grid-row: span 2;[^}]*grid-template-rows: subgrid;/,
		)
		expect(stylesheet).toMatch(
			/\.app-version-primary\s*\{[^}]*grid-row: 1;[^}]*container: app-version-group \/ inline-size;/,
		)
		expect(stylesheet).toMatch(/\.app-version-branch\s*\{[^}]*grid-row: 2;/)
		expect(stylesheet).not.toContain('.app-version-grid:not(:has(')
	})

	it('keeps the branch indented without widening its grid track', () => {
		expect(stylesheet).toMatch(
			/\.app-version-group\s*\{[^}]*min-inline-size:\s*0;/,
		)
		expect(stylesheet).toMatch(
			/\.app-version-children\s*\{[^}]*padding-inline-start:\s*23px;/,
		)
	})

	it('keeps grouped and ungrouped actions inline, hiding only their text labels at tight widths', () => {
		expect(stylesheet).toContain(
			'@container app-version-group (max-width: 26rem)',
		)
		expect(stylesheet).toMatch(
			/button:has\(> \.app-row-action-label\)\s*\{[^}]*min-inline-size: 3rem;[^}]*justify-content: center;/,
		)
		expect(stylesheet).toMatch(
			/\.app-row-action-label\s*\{[^}]*display: none;/,
		)
		expect(stylesheet).not.toContain(
			'grid-template-columns: minmax(0, 1fr)',
		)
		expect(stylesheet).not.toContain('button[aria-controls]')
		expect(stylesheet.match(/@container app-version-group/g)).toHaveLength(
			1,
		)
	})
})
