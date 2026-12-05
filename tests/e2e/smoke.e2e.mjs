import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { remote } from 'webdriverio'
import {
	defaults,
	folderStamp,
	otherKesVioProcesses,
	prepareWorkspace,
	protectedFolders,
} from './workspace.mjs'

const application = process.env.KESVIO_E2E_APP ?? defaults.application
const nativeDriver = process.env.KESVIO_E2E_DRIVER ?? defaults.nativeDriver
const PORT = 4444
const SCAN_TIMEOUT = 120_000

let driver
let browser
let workspace
let fixtureName
const baseline = new Map()

function waitForPort(port, timeout) {
	const deadline = Date.now() + timeout
	return new Promise((resolve, reject) => {
		const attempt = () => {
			const socket = connect(port, '127.0.0.1')
			socket.once('connect', () => {
				socket.end()
				resolve()
			})
			socket.once('error', () => {
				socket.destroy()
				if (Date.now() > deadline)
					reject(new Error(`tauri-driver did not listen on ${port}`))
				else setTimeout(attempt, 250)
			})
		}
		attempt()
	})
}

function inPage(script) {
	return browser.execute(script)
}

async function openNavigationItem(label) {
	await (
		await browser.$('.drawer-shell.is-closing')
	).waitForExist({
		reverse: true,
		timeout: 5_000,
	})
	const direct = await inPage(
		`return [...document.querySelectorAll('button')].some(b => b.textContent.trim() === ${JSON.stringify(label)} && b.offsetParent !== null)`,
	)
	if (!direct)
		await (await browser.$('button[aria-label="Open navigation"]')).click()
	const item = await browser.$(`//button[normalize-space()="${label}"]`)
	await item.waitForDisplayed({ timeout: 10_000 })
	await item.click()
	await (
		await browser.$('.drawer-shell.is-closing')
	).waitForExist({
		reverse: true,
		timeout: 5_000,
	})
}

describe('KesVio desktop smoke', () => {
	before(async () => {
		assert.ok(
			existsSync(application),
			`build the app first: ${application}`,
		)
		assert.ok(
			existsSync(nativeDriver),
			`msedgedriver not found: ${nativeDriver}`,
		)
		const running = otherKesVioProcesses()
		assert.deepEqual(
			running,
			[],
			'quit every KesVio and dev instance first: the single-instance guard would end the test app',
		)
		for (const folder of protectedFolders())
			baseline.set(folder, folderStamp(folder))
		workspace = prepareWorkspace(application)
		driver = spawn(
			'tauri-driver',
			['--port', String(PORT), '--native-driver', nativeDriver],
			{
				env: { ...process.env, ...workspace.environment },
				stdio: 'ignore',
				windowsHide: true,
			},
		)
		await waitForPort(PORT, 15_000)
		browser = await remote({
			hostname: '127.0.0.1',
			port: PORT,
			logLevel: 'warn',
			capabilities: {
				'tauri:options': { application: workspace.executable },
			},
		})
		await browser.waitUntil(
			async () => (await browser.getTitle()) === 'KesVio',
			{
				timeout: 10_000,
				timeoutMsg: 'the KesVio document did not load',
			},
		)
		await browser.execute(() => {
			const runtime = window.__TAURI_INTERNALS__
			const invoke = runtime.invoke.bind(runtime)
			const blocked = ['launch_app', 'launch_app_elevated', 'close_apps']
			window.__kesvioSmokeBlockedCommands = []
			runtime.invoke = (command, ...args) => {
				if (blocked.includes(command)) {
					window.__kesvioSmokeBlockedCommands.push(command)
					return Promise.reject(
						new Error('Unexpected app operation in smoke test'),
					)
				}
				return invoke(command, ...args)
			}
		})
	})

	after(async () => {
		await browser?.deleteSession().catch(() => undefined)
		if (driver?.pid)
			spawn('taskkill', ['/PID', String(driver.pid), '/T', '/F'], {
				stdio: 'ignore',
			})
		if (workspace && !process.env.KESVIO_E2E_KEEP)
			rmSync(workspace.root, {
				recursive: true,
				force: true,
				maxRetries: 5,
			})
	})

	it('opens the KesVio window', async () => {
		assert.equal(await browser.getTitle(), 'KesVio')
	})

	it('scans the fixture folder and renders app cards', async () => {
		await browser.waitUntil(
			async () => {
				try {
					const cache = JSON.parse(
						readFileSync(
							join(
								workspace.root,
								'App',
								'KesVioData',
								'data',
								'apps-cache.json',
							),
							'utf8',
						),
					)
					fixtureName = cache.apps.find(app =>
						/[\\/]alpha[\\/]alpha\.exe$/i.test(app.path),
					)?.name
					return (
						Boolean(fixtureName) &&
						(await inPage(
							`return document.querySelectorAll('button[aria-label^="Manage "]').length`,
						)) >= 2
					)
				} catch {
					return false
				}
			},
			{
				timeout: SCAN_TIMEOUT,
				timeoutMsg: 'no app cards after the startup scan',
			},
		)
	})

	it('selects the search field on Ctrl+F', async () => {
		await browser.execute(() => document.activeElement?.blur())
		await browser.keys(['Control', 'f'])
		await browser.waitUntil(
			async () =>
				(await inPage(
					`return document.activeElement?.getAttribute('placeholder')`,
				)) === 'Search apps…',
			{ timeout: 5_000, timeoutMsg: 'Ctrl+F did not focus search' },
		)
	})

	it('names the best match and moves from search to the cards with ArrowDown', async () => {
		const search = await browser.$('input[placeholder="Search apps…"]')
		await search.setValue('Alpha')
		await browser.waitUntil(
			async () =>
				(
					await (
						await browser.$('section[aria-label="Best match"]')
					).getText()
				).includes(fixtureName),
			{
				timeout: 10_000,
				timeoutMsg: 'the best-match row never named the Alpha fixture',
			},
		)
		await browser.keys(['ArrowDown'])
		assert.equal(
			await inPage(
				`return document.activeElement?.hasAttribute('data-launch-target')`,
			),
			true,
		)
		await browser.keys(['ArrowUp'])
		assert.equal(
			await inPage(
				`return document.activeElement?.getAttribute('placeholder')`,
			),
			'Search apps…',
		)
		await search.clearValue()
	})

	it('opens the actions menu of a card', async () => {
		await browser.keys(['Escape'])
		const [manage] = await browser.$$('button[aria-label^="Manage "]')
		await manage.scrollIntoView()
		await manage.moveTo()
		await manage.click()
		const menu = await browser.$('[role="menu"][aria-label$=" actions"]')
		await menu.waitForDisplayed({ timeout: 5_000 })
		await browser.keys(['Escape'])
		await menu.waitForDisplayed({ reverse: true, timeout: 5_000 })
	})

	it('opens Settings with the global shortcut listed', async () => {
		await openNavigationItem('Settings')
		const heading = await browser.$('h1=Settings')
		await heading.waitForDisplayed({ timeout: 10_000 })
		const shortcuts = await browser.$(
			'section[aria-label="Keyboard shortcuts"]',
		)
		await shortcuts.scrollIntoView()
		await shortcuts.waitForDisplayed({ timeout: 10_000 })
		await browser.waitUntil(
			async () => /Show KesVio/.test(await shortcuts.getText()),
			{ timeout: 10_000, timeoutMsg: 'Show KesVio row missing' },
		)
		const binding = await browser.$(
			'[role="group"][aria-label="Global shortcut"]',
		)
		assert.match(await binding.getText(), /\w\+\w/)
	})

	it('returns from More to Settings with the header Back button', async () => {
		await openNavigationItem('Settings')
		await (
			await browser.$('h1=Settings')
		).waitForDisplayed({
			timeout: 10_000,
		})
		await openNavigationItem('More')
		await (
			await browser.$('h1=More')
		).waitForDisplayed({
			timeout: 10_000,
		})
		const back = await browser.$('button[aria-label="Go back"]')
		await back.waitForEnabled({ timeout: 5_000 })
		await back.click()
		await (
			await browser.$('h1=Settings')
		).waitForDisplayed({
			timeout: 10_000,
		})
	})

	it('keeps the window chrome visible when revealing a control in compact Settings', async () => {
		const original = await browser.getWindowSize()
		try {
			const shortcut = 'button[aria-label^="Change global shortcut"]'
			await (await browser.$(shortcut)).waitForEnabled({ timeout: 5_000 })
			await browser.execute(selector => {
				document.querySelector('#catalog-scroll').scrollTop = 0
				document.querySelector(selector).scrollIntoView()
			}, shortcut)
			const viewport = await browser.execute(() => ({
				width: innerWidth,
				height: innerHeight,
			}))
			await browser.setWindowSize(
				Math.ceil((446 * original.width) / viewport.width),
				Math.ceil((529 * original.height) / viewport.height),
			)
			await browser.waitUntil(
				() => inPage('return innerWidth <= 470 && innerHeight <= 565'),
				{ timeout: 5_000, timeoutMsg: 'WebView2 did not resize' },
			)
			const position = await browser.execute(() => {
				const menu = document.querySelector(
					'[aria-label="Open navigation"]',
				)
				const rect = menu.getBoundingClientRect()
				const hit = document.elementFromPoint(
					rect.x + rect.width / 2,
					rect.y + rect.height / 2,
				)
				return {
					contentScrolled:
						document.querySelector('#catalog-scroll').scrollTop > 0,
					windowScroll: window.scrollY,
					menuClickable: menu.contains(hit),
				}
			})
			assert.deepEqual(position, {
				contentScrolled: true,
				windowScroll: 0,
				menuClickable: true,
			})
		} finally {
			await browser.setWindowSize(original.width, original.height)
		}
	})

	it('leaves the per-user and installed stores untouched', () => {
		for (const [folder, stamp] of baseline)
			assert.equal(folderStamp(folder), stamp, `${folder} was written`)
	})

	it('never attempts to launch or close a catalog application', async () => {
		assert.deepEqual(
			await inPage('return window.__kesvioSmokeBlockedCommands'),
			[],
		)
	})
})
