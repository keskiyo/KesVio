import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import {
	assertScanSettingsMigration,
	expectedVolumeBindings,
} from './upgrade-settings.mjs'

const before = {
	autoScanFixedDrives: false,
	includedPaths: ['C:\\Portable\\'],
	excludedPaths: [],
	upgradeSentinel: { preserve: true },
}
const volumes = [
	{ folder: 'C:/Portable', serial: '1234abcd', mountedAt: 'C:\\Portable' },
]
const after = { ...before, volumeBindings: { 'c:\\portable': '1234abcd' } }
const expectedSerials = expectedVolumeBindings(before, folder => {
	assert.equal(folder, before.includedPaths[0])
	return '1234ABCD'
})

test('upgrade preserves semantic settings and learns correct normalized binding', () => {
	assertScanSettingsMigration(before, after, volumes, expectedSerials)
})
test('upgrade rejects wrong, missing or non-normalized binding and changed old fields', () => {
	for (const settings of [
		{ ...after, volumeBindings: { 'c:\\portable': 'deadbeef' } },
		before,
		{ ...after, volumeBindings: { 'C:\\Portable': '1234abcd' } },
		{ ...after, upgradeSentinel: {} },
	])
		assert.throws(() =>
			assertScanSettingsMigration(
				before,
				settings,
				volumes,
				expectedSerials,
			),
		)
})

test('trusted baseline rejects renamed, wrong-version and self-asserted files', async () => {
	const { assertTrustedBaseline } = await import('./upgrade-safety.mjs')
	const hash =
		'b84c7f47799c9c1ea6574b7e8386335df1cc21481edf517d1a0fa1e309db0369'
	assertTrustedBaseline(
		'0.6.2',
		'C:\\fixture\\KesVio.exe',
		'0.6.2',
		hash,
		hash,
	)
	for (const args of [
		['0.6.2', 'C:\\fixture\\renamed.exe', '0.6.2', hash, hash],
		['0.6.2', 'C:\\fixture\\KesVio.exe', '0.6.1', hash, hash],
		[
			'0.6.2',
			'C:\\fixture\\KesVio.exe',
			'0.6.2',
			'a'.repeat(64),
			'a'.repeat(64),
		],
		['0.6.2', 'C:\\fixture\\KesVio.exe', '0.6.2', hash, ''],
	])
		assert.throws(() => assertTrustedBaseline(...args))
})

test('0.6.2 seed starts in beside-executable layout, no fabricated receipt', async () => {
	const {
		mkdtempSync,
		writeFileSync,
		readFileSync,
		existsSync,
		rmSync,
		realpathSync,
	} = await import('node:fs')
	const { tmpdir } = await import('node:os')
	const { join, dirname } = await import('node:path')
	const { prepareWorkspace } = await import('./workspace.mjs')
	const root = mkdtempSync(join(tmpdir(), 'kesvio-seed-'))
	let workspace
	try {
		const fake = join(root, 'KesVio.exe')
		writeFileSync(fake, 'synthetic executable not launched')
		workspace = prepareWorkspace(fake, { seedSchema: 12 })
		const beside = join(workspace.root, 'App', 'KesVioData', 'data')
		assert.equal(
			JSON.parse(readFileSync(join(beside, 'apps-cache.json'), 'utf8'))
				.schemaVersion,
			12,
		)
		assert.ok(existsSync(join(beside, 'scan-settings.json')))
		assert.equal(
			existsSync(
				join(workspace.root, 'LocalAppData', 'keskiyo.kesvio', 'data'),
			),
			false,
		)
	} finally {
		if (workspace) {
			assert.equal(
				dirname(realpathSync(workspace.root)),
				realpathSync(join(tmpdir(), 'kesvio-e2e')),
			)
			rmSync(workspace.root, { recursive: true, force: true })
		}
		assert.equal(dirname(realpathSync(root)), realpathSync(tmpdir()))
		rmSync(root, { recursive: true, force: true })
	}
})

test('independent source serial rejects identical wrong candidate cache and settings', () => {
	const wrong = 'deadbeef'
	assert.throws(() =>
		assertScanSettingsMigration(
			before,
			{ ...after, volumeBindings: { 'c:\\portable': wrong } },
			[{ ...volumes[0], serial: wrong }],
			expectedSerials,
		),
	)
	for (const bad of [
		[],
		[{ ...volumes[0], mountedAt: 'D:\\Portable' }],
		[...volumes, volumes[0]],
	])
		assert.throws(() =>
			assertScanSettingsMigration(before, after, bad, expectedSerials),
		)
	assert.throws(() => assertScanSettingsMigration(before, after, volumes, {}))
})

test('verify exercises both pinned previous releases as separate hosted jobs', () => {
	const workflow = parse(
		readFileSync(
			new URL('../../.github/workflows/verify.yml', import.meta.url),
			'utf8',
		),
	)
	const upgrade = workflow.jobs.upgrade
	assert.deepEqual(upgrade.strategy.matrix.previous, ['0.6.1', '0.6.2'])
	assert.equal(upgrade.strategy['fail-fast'], false)
	const step = upgrade.steps.find(
		item =>
			item.name ===
			'Compare data through upgrade, rollback and reopening',
	)
	assert.ok(step.run.includes('-PreviousVersion'))
	assert.equal(step.env.PREVIOUS_VERSION, '${{ matrix.previous }}')
})
