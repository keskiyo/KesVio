import { beforeAll, describe, expect, it } from 'vitest'
import { rankAppsByQuery } from '../../../../../src/entities/app/lib/catalogSearch'
import { loadKnownPackageIndex } from '../../../../../src/entities/app/lib/search/knownPackageIndex'
import { resolveSearchAliases } from '../../../../../src/entities/app/lib/search/resolveSearchAliases'
import { REAL_WORLD_GAPS } from './fixtures/realWorldGaps'
import { app, shortcut } from './fixtures/app'

// The regression corpus of the search-gap workflow (docs/search-aliases.md, "Search gap triage").
// Every row started as a reproduced real query; a row with expectedTop null pins a false
// positive that must stay fixed.
describe('real-world search gaps', () => {
	beforeAll(async () => {
		await loadKnownPackageIndex()
	})

	it.each(
		REAL_WORLD_GAPS.map(gap => [
			`${gap.query} → ${gap.expectedTop ?? 'nothing'} (${gap.classification})`,
			gap,
		]),
	)('%s', (_label, gap) => {
		const ranked = rankAppsByQuery(gap.catalog, gap.query).map(
			entry => entry.id,
		)
		if (gap.expectedTop === null) expect(ranked).toEqual([])
		else
			expect(ranked[0], `got ${ranked.join(', ') || 'nothing'}`).toBe(
				gap.expectedTop,
			)
		for (const record of gap.catalog)
			for (const value of gap.mustNotOwn ?? [])
				expect(
					resolveSearchAliases(record).map(alias => alias.value),
					` owns ${value}`,
				).not.toContain(value)
	})

	it.each(['Business', 'Extreme', 'Engineer'])(
		'keeps the %s alias on its own executable and shortcut',
		edition => {
			const records = [app, shortcut].flatMap(create =>
				['Business', 'Extreme', 'Engineer', ''].map(label =>
					create({
						id: label || 'generic',
						name: `AIDA64 ${label}`.trim(),
						publisher: 'FinalWire Ltd.',
						originalFilename: 'aida64.exe',
						...(create === app && {
							path: String.raw`C:\Apps\AIDA64\aida64.exe`,
						}),
					}),
				),
			)
			for (const record of records) {
				const aliases = resolveSearchAliases(record).map(a => a.value)
				expect(aliases.includes(`aida64${edition.toLowerCase()}`)).toBe(
					record.id === edition,
				)
				expect(aliases).toContain('aida')
			}
		},
	)

	it('never grants a strong alias to a record outside the curated dictionary', () => {
		for (const gap of REAL_WORLD_GAPS)
			for (const record of gap.catalog)
				for (const alias of resolveSearchAliases(record))
					if (alias.confidence === 'strong')
						expect(
							gap.classification,
							`${record.name} ${alias.value}`,
						).not.toBe('FALSE_POSITIVE_IDENTITY')
	})
})
