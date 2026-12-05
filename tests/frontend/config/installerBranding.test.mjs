import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
const nsis = config.bundle.windows.nsis

describe('NSIS installer artwork', () => {
	it.each([
		['headerImage', 150, 57],
		['sidebarImage', 164, 314],
	])(
		'packs a 24-bit BMP with the expected size for %s',
		(field, width, height) => {
			expect(nsis[field]).toMatch(/\.bmp$/i)
			const image = readFileSync(`src-tauri/${nsis[field]}`)
			expect(image.toString('ascii', 0, 2)).toBe('BM')
			expect(image.readInt32LE(18)).toBe(width)
			expect(image.readInt32LE(22)).toBe(height)
			expect(image.readUInt16LE(28)).toBe(24)
			expect(image.readUInt32LE(30)).toBe(0)
		},
	)
})
