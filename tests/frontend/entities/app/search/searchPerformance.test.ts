import { expect, it } from 'vitest'
import {
	rankAppsByQuery,
	rankAppsByQueryTop,
} from '../../../../../src/entities/app/lib/catalogSearch'
import { loadKnownPackageIndex } from '../../../../../src/entities/app/lib/search/knownPackageIndex'
import { app } from './fixtures/app'

const names = [
	'HP LaserJet Pro MFP M428fdw',
	'7-Zip File Manager',
	'OBS Studio',
	'Firefox',
	'Visual Studio Code',
	'Notepad',
	'Adobe Reader',
	'Windows Terminal',
	'Docker Desktop',
	'Example Editor',
]
const queries = [
	'studio code',
	'запись экрана',
	'firefox',
	'hp428',
	'visual studio',
	'архиватор',
	'xyz missing',
	'terminal',
	'notepda',
	'editor',
]

it.each([
	[500, 10],
	[2000, 25],
	[5000, 50],
	[10000, 100],
])(
	'warm search on %i apps',
	async (size, budget) => {
		await loadKnownPackageIndex()
		const apps = Array.from({ length: size }, (_, i) =>
			app({ id: String(i), name: names[i % names.length] }),
		)
		for (const q of queries)
			expect(rankAppsByQueryTop(apps, q, 8)).toEqual(
				rankAppsByQuery(apps, q).slice(0, 8),
			)
		const times: number[] = []
		for (let round = 0; round < 3; round++) {
			for (const q of queries) {
				const start = performance.now()
				rankAppsByQuery(apps, q)
				times.push(performance.now() - start)
			}
		}
		const p95 = times.sort((a, b) => a - b)[
			Math.ceil(times.length * 0.95) - 1
		]
		if (process.env.KESVIO_SEARCH_BUDGET === '1') {
			process.stdout.write(`${size} p95 ${p95.toFixed(2)} ms\n`)
			expect(p95).toBeLessThan(budget)
		}
		expect(p95).toBeLessThan(500)
	},
	30000,
)
