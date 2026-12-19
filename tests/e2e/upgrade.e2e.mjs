import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import {
	copyFileSync,
	readFileSync,
	rmSync,
	existsSync,
	readdirSync,
	statSync,
} from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { remote } from 'webdriverio'
import {
	defaults,
	folderStamp,
	otherKesVioProcesses,
	prepareWorkspace,
	protectedFolders,
} from './workspace.mjs'

const previous = process.env.KESVIO_PREVIOUS_APP
const current = process.env.KESVIO_E2E_APP ?? defaults.application
const driver = process.env.KESVIO_E2E_DRIVER ?? defaults.nativeDriver
const key = 'kesvio.preferences.v1'

async function verifyFirstStarts(run) {
	const folders = protectedFolders()
	const before = folders.map(folderStamp)
	for (const executable of [current, previous]) {
		const candidate = executable === current
		const workspace = prepareWorkspace(executable)
		const data = candidate
			? join(workspace.root, 'LocalAppData', 'keskiyo.kesvio', 'data')
			: join(workspace.root, 'App', 'KesVioData', 'data')
		try {
			await run(
				data,
				async browser => {
					assert.equal(
						await browser.execute(() => document.title),
						'KesVio',
					)
				},
				workspace,
			)
			const after = folders.map(folderStamp)
			if (candidate || before[1] !== 'absent') {
				assert.deepEqual(after, before)
			} else {
				assert.deepEqual(after, [before[0], '0', before[2]])
				assert.deepEqual(readdirSync(folders[1]), [])
			}
			console.log(
				JSON.stringify({
					firstStart: candidate ? 'candidate' : '0.6.1',
					before,
					after,
				}),
			)
		} finally {
			removeWorkspace(workspace)
		}
	}
}

function removeWorkspace(ws) {
	if (
		!process.env.KESVIO_E2E_KEEP &&
		!otherKesVioProcesses().includes(ws.executable)
	)
		rmSync(ws.root, { recursive: true, force: true, maxRetries: 5 })
}

test('upgrade an isolated previous executable and reopen the same WebView2 profile', async () => {
	assert.ok(
		previous && existsSync(previous),
		'KESVIO_PREVIOUS_APP must point to a trusted prior release',
	)
	assert.ok(existsSync(current) && existsSync(driver))
	assert.deepEqual(otherKesVioProcesses(), [])
	let originalId
	const ws = prepareWorkspace(previous)
	const old = join(ws.root, 'App', 'KesVioData', 'data')
	const local = join(ws.root, 'LocalAppData', 'keskiyo.kesvio', 'data')
	const fixturePrefix =
		join(ws.root, 'Fixtures', 'Portable').toLowerCase() + '\\'
	function fixtureApps(folder) {
		return JSON.parse(readFileSync(join(folder, 'apps-cache.json'), 'utf8'))
			.apps.filter(app =>
				app.path.toLowerCase().startsWith(fixturePrefix),
			)
			.map(({ id, path }) => ({ id, path }))
			.sort((a, b) => a.path.localeCompare(b.path))
	}
	let expectedApps
	const port = 4456
	const service = spawn(driver, ['--port=' + port], {
		stdio: 'ignore',
		windowsHide: true,
	})
	async function verifyPreferences(browser) {
		const [data, backup] = await browser.execute(
			key =>
				[key, key + '.bak'].map(k =>
					JSON.parse(localStorage.getItem(k)),
				),
			key,
		)
		assert.equal(data.catalogDensity, 'dense')
		assert.equal(data.upgradeSentinel, 'preserve')
		assert.equal(backup.upgradeSentinel, 'preserve')
		assert.equal(data.scenarios[0].name, 'Upgrade check')
		assert.equal(data.favoriteScenarioIds[0], 'sample')
		assert.equal(data.trayPins[0].identity, 'sample')
		assert.equal(data.launchHistorySince, 1700000000000)
		assert.deepEqual(data.favoriteAppIds, [originalId])
		for (const prefs of [data, backup]) {
			assert.ok(
				prefs.categories.some(
					c => c.id === 'custom:upgrade' && c.label === 'My tools',
				),
			)
			assert.equal(prefs.categoryOverrides[originalId], 'custom:upgrade')
			assert.equal(prefs.savedFilters[0].name, 'My utilities')
			assert.deepEqual(prefs.savedFilters[0].criteria.publishers, [
				'Microsoft',
			])
			assert.equal(prefs.appLaunchStats[originalId].count, 7)
		}
	}
	async function run(folder, action, workspace = ws) {
		const socket = createServer()
		await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
		const debugPort = socket.address().port
		await new Promise(resolve => socket.close(resolve))
		const app = spawn(workspace.executable, [], {
			env: {
				...process.env,
				...workspace.environment,
				WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
					'--remote-debugging-port=' + debugPort,
			},
			windowsHide: true,
			stdio: 'ignore',
		})
		let browser
		try {
			let ready = false
			for (let i = 0; i < 80; i++) {
				await delay(250)
				if (app.exitCode !== null) break
				ready = await fetch(
					'http://127.0.0.1:' + debugPort + '/json/version',
				)
					.then(r => r.ok)
					.catch(() => false)
				if (ready) break
			}
			assert.ok(ready, 'WebView2 debugger unavailable')
			assert.ok(
				existsSync(workspace.environment.WEBVIEW2_USER_DATA_FOLDER),
			)
			browser = await remote({
				hostname: '127.0.0.1',
				port,
				logLevel: 'error',
				connectionRetryCount: 0,
				capabilities: {
					browserName: 'webview2',
					'wdio:enforceWebDriverClassic': true,
					'ms:edgeOptions': {
						debuggerAddress: '127.0.0.1:' + debugPort,
					},
				},
			})
			await browser.waitUntil(
				async () =>
					await browser.execute(() => document.title === 'KesVio'),
				{ timeout: 15000 },
			)
			await browser.waitUntil(
				() => {
					try {
						return (
							JSON.parse(
								readFileSync(
									join(folder, 'apps-cache.json'),
									'utf8',
								),
							).apps.length > 0
						)
					} catch {
						return false
					}
				},
				{ timeout: 90000 },
			)
			await delay(1100)
			await action(browser, app.pid)
			await delay(700)
		} finally {
			await browser?.deleteSession().catch(() => undefined)
			app.kill()
			await delay(800)
		}
		for (let n = 0; n < 10 && otherKesVioProcesses().length; n++)
			await delay(300)
		assert.deepEqual(otherKesVioProcesses(), [])
	}
	try {
		await delay(1000)
		await verifyFirstStarts(run)
		const baseline = protectedFolders().map(folderStamp)
		await run(old, async browser => {
			expectedApps = fixtureApps(old)
			assert.equal(expectedApps.length, 2)
			const app = expectedApps.find(item =>
				item.path.endsWith('Beta.exe'),
			)
			assert.ok(app)
			originalId = app.id
			await browser.execute(
				(key, id) => {
					const data = JSON.parse(localStorage.getItem(key) ?? '{}')
					const fixture = {
						...data,
						version: 25,
						catalogDensity: 'dense',
						favoriteAppIds: [id],
						categories: [
							...(data.categories ?? []),
							{
								id: 'custom:upgrade',
								label: 'My tools',
								builtIn: false,
								accent: 'red',
							},
						],
						categoryOverrides: { [id]: 'custom:upgrade' },
						savedFilters: [
							{
								id: 'filter:upgrade',
								name: 'My utilities',
								criteria: {
									sources: [],
									publishers: ['Microsoft'],
									availability: [],
									addedWithinDays: null,
									unusedForDays: null,
								},
							},
						],
						appLaunchStats: {
							[id]: { count: 7, lastLaunchedAt: 1700000500000 },
						},
						scenarios: [
							{
								id: 'sample',
								name: 'Upgrade check',
								launchIdentities: [],
								closeIdentities: [],
								createdAt: 1700000000000,
							},
						],
						favoriteScenarioIds: ['sample'],
						trayPins: [
							{
								kind: 'scenario',
								identity: 'sample',
								label: 'Upgrade check',
							},
						],
						launchHistorySince: 1700000000000,
						upgradeSentinel: 'preserve',
					}
					for (const slot of [key, key + '.bak'])
						localStorage.setItem(slot, JSON.stringify(fixture))
				},
				key,
				app.id,
			)
		})
		const files = [
			'apps-cache.json',
			'scan-settings.json',
			'apps-cache.json.bak',
		].filter(f => existsSync(join(old, f)))
		const original = files.map(f => readFileSync(join(old, f)))
		copyFileSync(current, ws.executable)
		for (let n = 0; n < 10; n++) {
			await run(local, async (browser, pid) => {
				const generation = await browser.execute(
					async () =>
						(
							await window.__TAURI_INTERNALS__.invoke(
								'refresh_apps',
							)
						).generation,
				)
				assert.ok(Number.isInteger(generation))
				assert.deepEqual(fixtureApps(local), expectedApps)
				const sample = () => {
					const icons = join(local, 'icons')
					const count = existsSync(icons)
						? readdirSync(icons).length
						: 0
					const dataBytes = readdirSync(local, {
						withFileTypes: true,
					})
						.filter(entry => entry.isFile())
						.reduce(
							(size, entry) =>
								size + statSync(join(local, entry.name)).size,
							0,
						)
					const privateBytes = Number(
						execFileSync(
							'powershell',
							[
								'-NoProfile',
								'-Command',
								'(Get-Process -Id ' +
									pid +
									').PrivateMemorySize64',
							],
							{ encoding: 'utf8' },
						),
					)
					assert.ok(privateBytes > 0)
					console.log(
						JSON.stringify({
							restart: n + 1,
							generation,
							iconCount: count,
							fixtureApps: expectedApps.length,
							dataBytes,
							privateBytes,
						}),
					)
				}
				sample()
				if (n === 0) {
					const outcome = await browser.execute(async () =>
						window.__TAURI_INTERNALS__.invoke(
							'clear_browser_cache',
						),
					)
					assert.equal(outcome, true)
				}
				await verifyPreferences(browser)
				assert.deepEqual(
					readFileSync(join(local, 'scan-settings.json')),
					readFileSync(join(old, 'scan-settings.json')),
				)
			})
			assert.deepEqual(
				files.map(f => readFileSync(join(old, f))),
				original,
			)
		}
		const localFiles = readdirSync(local).filter(
			name => name.endsWith('.json') || name.endsWith('.bak'),
		)
		const snapshot = () =>
			localFiles.map(name => readFileSync(join(local, name)))
		const beforeRollback = snapshot()
		copyFileSync(previous, ws.executable)
		await run(old, verifyPreferences)
		assert.deepEqual(fixtureApps(old), expectedApps)
		assert.deepEqual(snapshot(), beforeRollback)
		const afterRollback = files.map(name => readFileSync(join(old, name)))
		copyFileSync(current, ws.executable)
		await run(local, verifyPreferences)
		assert.deepEqual(fixtureApps(local), expectedApps)
		assert.deepEqual(
			files.map(name => readFileSync(join(old, name))),
			afterRollback,
		)
		assert.deepEqual(protectedFolders().map(folderStamp), baseline)
	} finally {
		service.kill()
		removeWorkspace(ws)
	}
})
