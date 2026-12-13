import { describe, expect, it } from 'vitest'
import { readStylesheet } from './readStylesheet.mjs'

const stylesheet = readStylesheet(
	'src/widgets/catalog-content/ui/AppRow/versions.css',
)

describe('version branch layout', () => {
	it('keeps the branch indented without widening its grid track', () => {
		expect(stylesheet).toMatch(
			/\.app-version-group\s*\{[^}]*min-inline-size:\s*0;/,
		)
		expect(stylesheet).toMatch(
			/\.app-version-children\s*\{[^}]*padding-inline-start:\s*23px;/,
		)
	})

	it('reflows actions inside tight grid cells while keeping them aligned right', () => {
		expect(stylesheet).toMatch(
			/@container app-version-group[^{}]*\{\s*\.app-card-row\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);[^}]*\}\s*\.app-row-actions\s*\{[^}]*flex-wrap:\s*wrap;[^}]*justify-content:\s*flex-end;/,
		)
	})
})
