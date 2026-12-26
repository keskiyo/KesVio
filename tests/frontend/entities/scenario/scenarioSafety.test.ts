import { describe, expect, it } from 'vitest'
import {
	reconcileScenarios,
	resolveScenarioApps,
} from '../../../../src/entities/scenario'
import type { Scenario } from '../../../../src/entities/scenario'
import type { AppInfo } from '../../../../src/entities/app'

function app(attrs: Partial<AppInfo> = {}): AppInfo {
	return {
		id: 'legacy-id',
		name: 'Editor',
		path: 'C:\\Tools\\editor.exe',
		category: 'utilities',
		sourceKind: 'registry',
		launchKind: 'executable',
		iconBase64: null,
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		preferenceIdentity: 'preference:current',
		canonicalIdentity: 'identity:legacy',
		...attrs,
	}
}

const snap = { name: 'Editor', iconBase64: null }
function scenario(
	launchIdentities: string[],
	closeIdentities: string[],
): Scenario {
	return {
		id: 'scenario',
		name: 'Work',
		createdAt: 1,
		launchIdentities,
		closeIdentities,
		launchAppSnapshots: Object.fromEntries(
			launchIdentities.map(id => [id, snap]),
		),
		closeAppSnapshots: Object.fromEntries(
			closeIdentities.map(id => [id, snap]),
		),
	}
}

describe('safe scenario resolution', () => {
	it('does not recover a portable by display name or old path alias alone', () => {
		const other = app({
			sourceKind: 'portable',
			path: 'F:\\Tools\\editor.exe',
			scanFolder: 'F:\\',
			volumeId: '22222222',
		})
		expect(
			resolveScenarioApps(
				['preference:old', 'legacy-id', 'identity:legacy'],
				[other],
				{ 'preference:old': snap },
			).apps,
		).toEqual([])
		expect(
			resolveScenarioApps(['preference:current'], [other]).apps,
		).toEqual([other])
	})

	it('does not turn a remembered display name into an unverified local target', () => {
		expect(
			resolveScenarioApps(['preference:old'], [app()], {
				'preference:old': snap,
			}).apps,
		).toEqual([])
	})

	it('does not select an arbitrary alias shared by different targets', () => {
		const first = app()
		const second = app({
			id: 'another',
			preferenceIdentity: 'preference:another',
		})
		expect(
			resolveScenarioApps(['identity:legacy'], [first, second]).apps,
		).toEqual([])
	})

	it('does not duplicate a target when the stale alias precedes the durable key', () => {
		const current = app()
		const old = scenario(['legacy-id', 'preference:current'], [])
		const fixed = reconcileScenarios([old], [current])!
		expect(fixed[0].launchIdentities).toEqual(['preference:current'])
		expect(
			resolveScenarioApps(
				old.launchIdentities,
				[current],
				old.launchAppSnapshots,
			).apps,
		).toEqual([current])
	})

	it('keeps an ambiguous cross-list alias conflict as distinct saved references', () => {
		const old = scenario(['legacy-id'], ['identity:legacy'])
		const fixed = reconcileScenarios([old], [app()]) ?? [old]
		expect(fixed[0].launchIdentities).toHaveLength(1)
		expect(fixed[0].closeIdentities).toHaveLength(1)
		expect(fixed[0].launchIdentities[0]).not.toBe(
			fixed[0].closeIdentities[0],
		)
	})
})
