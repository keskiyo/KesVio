import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { it } from 'vitest'

const page = readFileSync(
	'src/pages/backup-restore/ui/BackupRestorePage.tsx',
	'utf8',
)

it('reflows backup cards using the available content width, not the sidebar-dependent window width', () => {
	assert.match(page, /className="[^"]*@container/)
	assert.match(page, /@min-\[48rem\]:grid-cols-/)
	assert.match(page, /@min-\[48rem\]:row-span-2/)
	assert.doesNotMatch(page, /\blg:grid-cols-/)
})
