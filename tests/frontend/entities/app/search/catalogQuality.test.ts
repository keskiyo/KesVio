import { beforeAll, describe, expect, it } from 'vitest'
import {
	rankAppsByQuery,
	rankAppsByQueryAndCategory,
	rankAppsByQueryTop,
} from '../../../../../src/entities/app/lib/catalogSearch'
import { loadKnownPackageIndex } from '../../../../../src/entities/app/lib/search/knownPackageIndex'
import { resolveSearchAliases } from '../../../../../src/entities/app/lib/search/resolveSearchAliases'
import { app } from './fixtures/app'

it.each([
	['HP LaserJet Pro MFP M428fdw', 'hp-428'],
	['HP LaserJet Pro MFP M428fdw', 'm 428'],
	['Brother HL-L2350DW', 'brother2350'],
	['HP Scan', 'hp сканер'],
	['OBS Studio (64bit)', 'экрана запись'],
	['OBS Studio', 'запись экран'],
	['7-Zip File Manager', 'архивато'],
])('matches %s by normalized purpose or model %s', (name, q) => {
	const record = app({ name, id: 'match' })
	expect(rankAppsByQuery([record], q)).toEqual([record])
	expect(rankAppsByQueryTop([record], q, 1)).toEqual([record])
})
describe('catalog quality', () => {
	beforeAll(() => loadKnownPackageIndex())
	it.each([
		['HP LaserJet Pro MFP M428fdw', 'hp428'],
		['HP LaserJet Pro MFP M428fdw', 'мфу'],
		['HP LaserJet Pro MFP M-428fdw', 'm428'],
		['HP LaserJet Pro MFP M428fdw', 'принтер'],
		['HP MFP Scan', 'сканер hp'],
		['Epson Scan 2', 'сканер'],
		['NAPS2', 'scan document'],
		['OBS Studio', 'запись экрана'],
		['ShareX', 'screen recorder'],
		['7-Zip File Manager', 'архиватор'],
		['WinRAR', 'extract archive'],
		['Telegram Desktop', 'messenger'],
		['AnyDesk', 'удаленный рабочий стол'],
		['HWiNFO64', 'температура'],
		['CrystalDiskMark', 'скорость диска'],
		['CrystalDiskInfo', 'disk health'],
		['Intel Driver & Support Assistant', 'обновление драйверов'],
	])('finds %s by %s', (name, query) => {
		const owner = app({ id: 'owner', name })
		const apps = [app({ id: 'unknown', name: 'Unknown' }), owner]
		expect(rankAppsByQuery(apps, query)[0]).toBe(owner)
		expect(rankAppsByQueryTop(apps, query, 1)).toEqual([owner])
	})
	it('keeps direct hits ahead of purpose and never promotes uninstallers', () => {
		const apps = [
			app({ id: 'hp', name: 'HP LaserJet' }),
			app({ id: 'uninstall', name: 'HP LaserJet Uninstaller' }),
			app({ id: 'exact', name: 'Принтер' }),
			app({
				id: 'aux',
				name: 'Canon Pixma',
				visibilityClass: 'auxiliary',
			}),
		]
		expect(
			rankAppsByQuery(
				[
					app({
						id: 'direct',
						name: 'Canon Printer',
						visibilityClass: 'auxiliary',
					}),
				],
				'принтер',
			),
		).toHaveLength(1)
		expect(rankAppsByQuery(apps, 'принтер').map(a => a.id)).toEqual([
			'exact',
			'hp',
		])
		expect(rankAppsByQuery(apps, 'принтер неизвестный')).toEqual([])
	})
	it('only breaks relevance ties by launch frequency in full and bounded lists', () => {
		const apps = ['Code A', 'Code B', 'Code'].map((name, i) =>
			app({ id: String(i), name, preferenceIdentity: 'record' + i }),
		)
		const stats = { record1: { count: 80, lastLaunchedAt: 1 } }
		expect(rankAppsByQuery(apps, 'code').map(a => a.id)).toEqual([
			'2',
			'0',
			'1',
		])
		expect(
			rankAppsByQueryAndCategory(apps, 'code', [], stats).map(a => a.id),
		).toEqual(['2', '1', '0'])
		expect(
			rankAppsByQueryTop(apps, 'code', 2, stats).map(a => a.id),
		).toEqual(['2', '1'])
		expect(rankAppsByQuery(apps, '', stats)).toBe(apps)
	})
	it('does not grant the MinGW edition to a plain Code::Blocks executable', () => {
		const record = app({
			id: 'cb',
			name: 'Code::Blocks',
			publisher: 'Code::Blocks',
			path: String.raw`C:\Dev\CodeBlocks\codeblocks.exe`,
		})
		expect(resolveSearchAliases(record).map(a => a.value)).not.toContain(
			'codeblocks-mingw',
		)
		expect(
			resolveSearchAliases({
				...record,
				name: 'Code::Blocks with MinGW',
			}).map(a => a.value),
		).toContain('codeblocks-mingw')
	})
})
