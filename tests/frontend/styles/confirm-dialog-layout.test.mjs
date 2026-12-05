import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { it } from 'vitest'

const dialog = readFileSync('src/shared/ui/ConfirmDialog.tsx', 'utf8')

it('keeps confirmation controls visible while a long description or detail scrolls', () => {
	const panel =
		dialog.match(/role="alertdialog"[\s\S]*?className="([^"]+)"/)?.[1] ?? ''
	assert.match(panel, /\bmax-h-\[calc\(100dvh-2rem\)\]/)

	const body = dialog.match(
		/<div className="([^"]*\boverflow-y-auto\b[^"]*)">([\s\S]*?)<\/div>\s*<footer\b/,
	)
	assert.ok(body, 'The scroll container ends before the footer')
	assert.match(body[1], /\bmin-h-0\b/)
	assert.match(body[1], /\bwrap-anywhere\b/)
	assert.match(body[2], /\{description\}[\s\S]*\{children\}/)

	const footer = dialog.match(
		/<footer className="([^"]+)">([\s\S]*?)<\/footer>/,
	)
	assert.ok(footer, 'The confirmation controls have a separate footer')
	assert.match(footer[1], /\bshrink-0\b/)
	assert.match(footer[2], /\bCancel\b[\s\S]*\{confirmLabel\}/)
})
