import { describe, expect, it, vi } from 'vitest'
import { buildPaletteSuggestions } from '../../../../src/widgets/catalog-content/lib/paletteSuggestions'
import { app } from '../../entities/app/search/fixtures/app'

describe('empty palette suggestions', () => {
	const apps = Array.from({ length: 15 }, (_, index) =>
		app({ id: String(index), name: String(index).padStart(2, '0') }),
	)

	it.each([0, 11, 12, 13])(
		'preserves catalog order with %i favorites',
		count => {
			const favorites = apps.slice(2, 2 + count)
			const suggestions = buildPaletteSuggestions({
				apps,
				favoriteAppIds: favorites.map(item => item.id).reverse(),
				firstSeenAt: { 0: 10 },
				appLaunchStats: { 1: { count: 1, lastLaunchedAt: 20 } },
				now: 20,
			})
			const expected =
				count === 0
					? [apps[1], apps[0], ...apps.slice(2)]
					: [...favorites, apps[1]]
			expect(suggestions).toEqual(expected.slice(0, 12))
		},
	)

	it('skips launch ranking when favorites fill every slot', () => {
		const read = vi.fn(() => ({ count: 1, lastLaunchedAt: 20 }))
		const result = buildPaletteSuggestions({
			apps,
			favoriteAppIds: apps.slice(1, 13).map(item => item.id),
			firstSeenAt: {},
			appLaunchStats: {
				get 0() {
					return read()
				},
			},
			now: 20,
		})
		expect(result[0]).toBe(apps[1])
		expect(read).not.toHaveBeenCalled()
	})

	it('skips recent ranking when launch history fills the remaining slots', () => {
		const read = vi.fn(() => 20)
		const result = buildPaletteSuggestions({
			apps,
			favoriteAppIds: apps.slice(4).map(item => item.id),
			firstSeenAt: {
				get 0() {
					return read()
				},
			},
			appLaunchStats: {
				2: { count: 2, lastLaunchedAt: 20 },
				3: { count: 2, lastLaunchedAt: 20 },
			},
			now: 20,
		})
		expect(result[11]).toBe(apps[2])
		expect(read).not.toHaveBeenCalled()
	})
})
