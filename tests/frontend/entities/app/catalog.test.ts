import { describe, expect, it } from 'vitest'
import {
	getDropAction,
	groupAppsByCategory,
	sortFavoritesFirst,
} from '../../../../src/entities/app/lib/catalog'
import type { AppInfo } from '../../../../src/entities/app'

const apps = [
	{ id: 'wow', name: 'World of Warcraft', category: 'games' },
	{ id: 'code', name: 'Code', category: 'development' },
] as AppInfo[]

describe('catalog utilities', () => {
	it('groups applications without mutating their order', () => {
		const original = [...apps]
		const groups = groupAppsByCategory(apps)
		expect(groups.get('games')).toEqual([apps[0]])
		expect(groups.get('development')).toEqual([apps[1]])
		expect(apps).toEqual(original)
	})

	it('keeps every member of a category in encounter order', () => {
		const many = [
			{ id: 'a', name: 'A', category: 'games' },
			{ id: 'b', name: 'B', category: 'development' },
			{ id: 'c', name: 'C', category: 'games' },
			{ id: 'd', name: 'D', category: 'games' },
		] as AppInfo[]
		const groups = groupAppsByCategory(many)
		expect(groups.get('games')?.map(app => app.id)).toEqual(['a', 'c', 'd'])
		expect(groups.get('development')?.map(app => app.id)).toEqual(['b'])
	})

	it('puts favorites first, each group sorted alphabetically by name', () => {
		const games = [
			{ id: 'steam', name: 'Steam', category: 'games' },
			{ id: 'telegram', name: 'Telegram', category: 'games' },
			{ id: 'discord', name: 'Discord', category: 'games' },
			{ id: 'battlenet', name: 'Battle.net', category: 'games' },
		] as AppInfo[]
		// Favorites come first sorted alphabetically among themselves, then the rest alphabetically.
		const ordered = sortFavoritesFirst(
			games,
			new Set(['telegram', 'battlenet']),
		)
		expect(ordered.map(app => app.id)).toEqual([
			'battlenet',
			'telegram',
			'discord',
			'steam',
		])
		// Original array is not mutated.
		expect(games[0].id).toBe('steam')
	})

	it('matches the original locale comparison on 1000 generated catalogs without replacing objects', () => {
		const names = [
			'Alpha',
			'ALPHA',
			'alpha',
			'éclair',
			'eclair',
			'ECLAIR',
			'Программа',
			'программа',
			'Ёлка',
			'Елка',
			'Игра Game',
			'Tool 2',
			'Tool 10',
			'工具',
			'Ångström',
			'A\u030Angstro\u0308m',
			'İstanbul',
			'Istanbul',
			'Σ',
			'σ',
			'ς',
			'🙂',
			'',
		]
		let seed = 0x5eed
		const next = () => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
			return seed
		}
		for (let run = 0; run < 1000; run++) {
			const catalog = Array.from(
				{ length: run === 0 ? 0 : next() % 40 },
				(_, index) => ({
					id: String(index),
					name: names[(next() >>> 16) % names.length],
					category: 'games',
				}),
			) as AppInfo[]
			const input = [...catalog]
			for (let pass = 0; pass < 2; pass++) {
				const favorites = new Set(
					catalog
						.filter(() => (next() >>> 16) % 3 === 0)
						.map(app => app.id),
				)
				const expected = [...catalog].sort(
					(a, b) =>
						Number(favorites.has(b.id)) -
							Number(favorites.has(a.id)) ||
						a.name.localeCompare(b.name, undefined, {
							sensitivity: 'base',
						}),
				)
				const actual = sortFavoritesFirst(catalog, favorites)
				expect(actual).not.toBe(catalog)
				expect(actual.map(app => app.id)).toEqual(
					expected.map(app => app.id),
				)
				expect(
					actual.every((app, index) => app === expected[index]),
				).toBe(true)
				expect(
					catalog.every((app, index) => app === input[index]),
				).toBe(true)
			}
		}
	})
	it('routes an application drop to a category', () => {
		expect(
			getDropAction(
				{ type: 'app', appId: 'wow', category: 'other' },
				{ type: 'category', category: 'games' },
			),
		).toEqual({ type: 'move-app', appId: 'wow', category: 'games' })
	})
})
