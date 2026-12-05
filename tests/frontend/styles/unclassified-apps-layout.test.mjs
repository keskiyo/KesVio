import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('allows the diagnostics grid item to shrink below the width of a long app name', () => {
	const source = readFileSync(
		'src/pages/settings/ui/sections/UnclassifiedApps/UnclassifiedApps.tsx',
		'utf8',
	)
	const panel = source.match(/<CollapsiblePanel\b[^>]*>/)?.[0]

	expect(panel).toMatch(/className="[^"]*\bmin-w-0\b[^"]*"/)
})
