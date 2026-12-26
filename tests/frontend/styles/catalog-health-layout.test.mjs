import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = file =>
	readFileSync(`src/pages/catalog-health/ui/${file}.tsx`, 'utf8')

describe('catalog health layout', () => {
	it('keeps source details readable when the sidebar consumes viewport width', () => {
		const page = read('CatalogHealthPage')
		expect(page).toMatch(/className="[^"\n]*@container[^"\n]*"/)
		expect(page).toMatch(/@min-\[58rem\]:grid-cols-/)
		expect(page).not.toMatch(/\blg:grid-cols-/)
	})

	it('bases source-status columns on their own panel width, not viewport width', () => {
		const sources = read('CatalogSources')
		const statuses = read('SourceStatusList')
		expect(sources).toMatch(/className="[^"\n]*@container[^"\n]*"/)
		expect(statuses).toMatch(/@min-\[28rem\]:grid-cols-2/)
		expect(statuses).not.toMatch(/\bsm:grid-cols-/)
	})
})
