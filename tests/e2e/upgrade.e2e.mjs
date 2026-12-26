import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import {
	copyFileSync,
	mkdirSync,
	realpathSync,
	cpSync,
	renameSync,
	writeFileSync,
	readFileSync,
	rmSync,
	existsSync,
	readdirSync,
	statSync,
} from 'node:fs'
import { dirname, join, resolve, win32 } from 'node:path'
import { tmpdir } from 'node:os'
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

import {
	assertScanSettingsMigration,
	expectedVolumeBindings,
} from './upgrade-settings.mjs'
import {
	assertTrustedBaseline,
	childExited,
	stopChild,
} from './upgrade-safety.mjs'

const previous = process.env.KESVIO_PREVIOUS_APP
const previousVersion = process.env.KESVIO_PREVIOUS_VERSION ?? '0.6.1'
const inPlace = previousVersion === '0.6.2'
const current = process.env.KESVIO_E2E_APP ?? defaults.application
const driver = process.env.KESVIO_E2E_DRIVER ?? defaults.nativeDriver
const key = 'kesvio.preferences.v1'

async function verifyFirstStarts(run) {
	const folders = protectedFolders()
	const before = folders.map(folderStamp)
	for (const executable of [current, previous]) {
		const candidate = executable === current
		const workspace = prepareWorkspace(executable, {
			seedSchema: !candidate && inPlace ? 12 : 11,
		})
		const data =
			candidate || inPlace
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
			if (candidate || inPlace)
				assert.equal(
					JSON.parse(readFileSync(join(data, 'layout.json'), 'utf8'))
						.version,
					1,
				)
			const after = folders.map(folderStamp)
			if (candidate || inPlace || before[1] !== 'absent') {
				assert.deepEqual(after, before)
			} else {
				assert.deepEqual(after, [before[0], '0', before[2]])
				assert.deepEqual(readdirSync(folders[1]), [])
			}
			console.log(
				JSON.stringify({
					firstStart: candidate ? 'candidate' : previousVersion,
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
	assert.equal(dirname(resolve(ws.root)), resolve(tmpdir(), 'kesvio-e2e'))
	assert.equal(
		dirname(realpathSync(ws.root)),
		realpathSync(join(tmpdir(), 'kesvio-e2e')),
	)
	if (
		!process.env.KESVIO_E2E_KEEP &&
		childExited(ws.app) &&
		!otherKesVioProcesses().some(
			path =>
				resolve(path).toLowerCase() ===
				resolve(ws.executable).toLowerCase(),
		)
	)
		rmSync(ws.root, { recursive: true, force: true, maxRetries: 5 })
}

test(`upgrade isolated ${previousVersion} executable and reopen the same WebView2 profile`, async () => {
	assert.ok(['0.6.1', '0.6.2'].includes(previousVersion))
	assert.ok(
		previous && existsSync(previous),
		'KESVIO_PREVIOUS_APP must point to a trusted prior release',
	)
	const productVersion = execFileSync(
		'powershell',
		[
			'-NoProfile',
			'-Command',
			'(Get-Item -LiteralPath $env:KESVIO_INSPECT_EXE).VersionInfo.ProductVersion',
		],
		{
			encoding: 'utf8',
			env: { ...process.env, KESVIO_INSPECT_EXE: resolve(previous) },
		},
	).trim()
	assertTrustedBaseline(
		previousVersion,
		previous,
		productVersion,
		createHash('sha256').update(readFileSync(previous)).digest('hex'),
		process.env.KESVIO_PREVIOUS_SHA256,
	)
	assert.ok(existsSync(current) && existsSync(driver))
	assert.deepEqual(otherKesVioProcesses(), [])
	let originalId, hiddenId
	const ws = prepareWorkspace(previous, { seedSchema: inPlace ? 12 : 11 })
	const local = join(ws.root, 'LocalAppData', 'keskiyo.kesvio', 'data')
	const old = inPlace ? local : join(ws.root, 'App', 'KesVioData', 'data')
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
		if (inPlace) assert.deepEqual(data.hiddenAppIds, [hiddenId])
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
		const legacyData = join(workspace.root, 'App', 'KesVioData', 'data')
		if (folder === legacyData) {
			assert.ok(
				statSync(legacyData).isDirectory(),
				'Seeded portable data directory required',
			)
			assert.ok(existsSync(join(legacyData, 'scan-settings.json')))
			assert.ok(existsSync(join(legacyData, 'apps-cache.json')))
		}
		const roaming = join(workspace.root, 'RoamingAppData')
		mkdirSync(roaming, { recursive: true })
		const socket = createServer()
		await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
		const debugPort = socket.address().port
		await new Promise(resolve => socket.close(resolve))
		const app = spawn(workspace.executable, [], {
			env: {
				...process.env,
				...workspace.environment,
				APPDATA: roaming,
				WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
					'--remote-debugging-port=' + debugPort,
			},
			windowsHide: true,
			stdio: 'ignore',
		})
		workspace.app = app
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
			await stopChild(app)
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
			hiddenId = expectedApps.find(item => item.id !== originalId).id
			await browser.execute(
				(key, id, hiddenId) => {
					const data = JSON.parse(localStorage.getItem(key) ?? '{}')
					const fixture = {
						...data,
						version: 25,
						catalogDensity: 'dense',
						favoriteAppIds: [id],
						...(hiddenId ? { hiddenAppIds: [hiddenId] } : {}),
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
				inPlace ? hiddenId : null,
			)
		})
		const files = [
			'apps-cache.json',
			'scan-settings.json',
			'apps-cache.json.bak',
		].filter(f => existsSync(join(old, f)))
		if (inPlace)
			assert.equal(
				JSON.parse(readFileSync(join(old, 'layout.json'), 'utf8'))
					.version,
				1,
			)
		const settingsName = 'scan-settings.json'
		const oldSettings = JSON.parse(
			readFileSync(join(old, settingsName), 'utf8'),
		)
		oldSettings.upgradeSentinel = { preserve: true }
		// Capture the fixture drive serial independently before the candidate starts;
		// neither its cache nor its migrated settings can define the expected value.
		const expectedBindings = expectedVolumeBindings(oldSettings, folder => {
			const drive = win32.parse(folder).root.slice(0, 2)
			assert.match(drive, /^[A-Za-z]:$/)
			return execFileSync(
				'powershell',
				[
					'-NoProfile',
					'-NonInteractive',
					'-Command',
					`(Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DeviceID='${drive}'" -ErrorAction Stop).VolumeSerialNumber`,
				],
				{ encoding: 'utf8' },
			).trim()
		})
		writeFileSync(join(old, settingsName), JSON.stringify(oldSettings))
		if (inPlace) {
			writeFileSync(
				join(old, 'window-state.json'),
				JSON.stringify({
					version: 1,
					geometry: null,
					hideToTray: false,
				}),
			)
			writeFileSync(
				join(old, 'global-shortcut.json'),
				JSON.stringify({
					version: 1,
					binding: {
						win: true,
						ctrl: false,
						alt: false,
						shift: true,
						key: 'KeyQ',
					},
				}),
			)
			files.push('window-state.json', 'global-shortcut.json')
		}
		const original = files.map(f => readFileSync(join(old, f)))
		const profileDirs = ['LocalAppData', 'WebView2']
		if (inPlace) {
			for (const name of profileDirs)
				cpSync(join(ws.root, name), join(ws.root, name + '-before'), {
					recursive: true,
				})
		}
		let currentSettingsBytes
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
				if (inPlace) {
					const windowState = JSON.parse(
						readFileSync(join(local, 'window-state.json'), 'utf8'),
					)
					assert.equal(windowState.hideToTray, false)
					assert.deepEqual(
						readFileSync(join(local, 'global-shortcut.json')),
						original[files.indexOf('global-shortcut.json')],
					)
				}
				const bytes = readFileSync(join(local, settingsName))
				const cache = JSON.parse(
					readFileSync(join(local, 'apps-cache.json'), 'utf8'),
				)
				assert.equal(cache.schemaVersion, 13)
				assertScanSettingsMigration(
					oldSettings,
					JSON.parse(bytes.toString('utf8')),
					cache.volumes,
					expectedBindings,
				)
				if (currentSettingsBytes)
					assert.deepEqual(bytes, currentSettingsBytes)
				else currentSettingsBytes = bytes
			})
			assert.deepEqual(
				files.map(f =>
					readFileSync(
						join(
							inPlace
								? join(
										ws.root,
										'LocalAppData-before',
										'keskiyo.kesvio',
										'data',
									)
								: old,
							f,
						),
					),
				),
				original,
			)
		}
		const localFiles = readdirSync(local).filter(
			name => name.endsWith('.json') || name.endsWith('.bak'),
		)
		const snapshot = () =>
			localFiles.map(name => readFileSync(join(local, name)))
		const beforeRollback = snapshot()
		if (inPlace) {
			for (const name of profileDirs) {
				renameSync(
					join(ws.root, name),
					join(ws.root, name + '-candidate'),
				)
				cpSync(
					join(ws.root, name + '-candidate'),
					join(ws.root, name),
					{
						recursive: true,
					},
				)
			}
			const cacheFiles = [
				'apps-cache.json',
				'apps-cache.json.bak',
			].filter(name => existsSync(join(local, name)))
			const futureCache = cacheFiles.map(name =>
				readFileSync(join(local, name)),
			)
			assert.equal(
				JSON.parse(futureCache[0].toString('utf8')).schemaVersion,
				13,
			)
			copyFileSync(previous, ws.executable)
			await run(old, async browser => {
				await browser.execute(async () =>
					window.__TAURI_INTERNALS__.invoke('refresh_apps'),
				)
			})
			assert.deepEqual(
				cacheFiles.map(name => readFileSync(join(local, name))),
				futureCache,
			)
			for (const name of profileDirs) {
				renameSync(
					join(ws.root, name),
					join(ws.root, name + '-future-refusal'),
				)
				cpSync(join(ws.root, name + '-before'), join(ws.root, name), {
					recursive: true,
				})
			}
			await run(old, verifyPreferences)
			assert.deepEqual(fixtureApps(old), expectedApps)
			for (const name of profileDirs) {
				renameSync(
					join(ws.root, name),
					join(ws.root, name + '-rollback-test'),
				)
				renameSync(
					join(ws.root, name + '-candidate'),
					join(ws.root, name),
				)
			}
		} else {
			copyFileSync(previous, ws.executable)
			await run(old, verifyPreferences)
			assert.deepEqual(fixtureApps(old), expectedApps)
		}
		assert.deepEqual(snapshot(), beforeRollback)
		const afterRollback = files.map(name => readFileSync(join(old, name)))
		copyFileSync(current, ws.executable)
		await run(local, verifyPreferences)
		assert.deepEqual(fixtureApps(local), expectedApps)
		if (!inPlace)
			assert.deepEqual(
				files.map(name => readFileSync(join(old, name))),
				afterRollback,
			)
		assert.deepEqual(
			readFileSync(join(local, settingsName)),
			currentSettingsBytes,
		)
		assert.deepEqual(protectedFolders().map(folderStamp), baseline)
	} finally {
		await stopChild(service)
		removeWorkspace(ws)
	}
})
