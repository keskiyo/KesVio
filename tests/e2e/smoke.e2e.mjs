import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { remote } from 'webdriverio'
import {
	alphaFixtureFolder,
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

async function resizeToCompact(original) {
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
}

async function openNavigationItem(label) {
	await (
		await browser.$('.drawer-shell.is-closing')
	).waitForExist({
		reverse: true,
		timeout: 5_000,
	})
	const selector = `nav[aria-label="App navigation"] button[aria-label="${label}"], nav[aria-label="App navigation"] button[aria-label^="${label} "]`
	if (!(await (await browser.$(selector)).isDisplayed()))
		await (await browser.$('button[aria-label="Open navigation"]')).click()
	const item = await browser.$(selector)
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
								'LocalAppData',
								'keskiyo.kesvio',
								'data',
								'apps-cache.json',
							),
							'utf8',
						),
					)
					fixtureName = cache.apps.find(app =>
						app.path.endsWith(join(alphaFixtureFolder, 'app.exe')),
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
		await (await browser.$('button[aria-label="Clear search"]')).click()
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

	it('clears only browser cache and keeps local storage', async () => {
		const button = await browser.$('button=Clear browser cache')
		await button.scrollIntoView()
		await browser.execute(() =>
			localStorage.setItem('kesvio-e2e-sentinel', 'keep'),
		)
		await button.click()
		await browser.waitUntil(
			() =>
				browser.execute(() =>
					document.body.innerText.includes('Cleanup completed.'),
				),
			{ timeout: 25000 },
		)
		assert.equal(
			await browser.execute(() =>
				localStorage.getItem('kesvio-e2e-sentinel'),
			),
			'keep',
		)
		await browser.execute(() =>
			localStorage.removeItem('kesvio-e2e-sentinel'),
		)
	})

	it('restores Settings scroll with Back and returns to the top without moving the toolbar', async () => {
		const original = await browser.getWindowSize()
		try {
			await resizeToCompact(original)
			await openNavigationItem('Settings')
			await (
				await browser.$('h1=Settings')
			).waitForExist({ timeout: 10_000 })
			const savedTop = await browser.execute(() => {
				const scroll = document.getElementById('catalog-scroll')
				scroll.scrollTo({ top: 420, behavior: 'instant' })
				return scroll.scrollTop
			})
			assert.ok(savedTop > 200)
			const top = await browser.$('button[aria-label="Back to top"]')
			await top.waitForClickable({ timeout: 5_000 })
			await openNavigationItem('More')
			await (
				await browser.$('h2=Maintenance')
			).waitForDisplayed({ timeout: 10_000 })
			const back = await browser.$('button[aria-label="Go back"]')
			await back.click()
			await browser.waitUntil(
				() =>
					browser.execute(
						value =>
							Math.abs(
								document.getElementById('catalog-scroll')
									.scrollTop - value,
							) <= 1,
						savedTop,
					),
				{ timeout: 5_000 },
			)
			const searchPosition = () =>
				browser.execute(() => {
					const search = document.querySelector(
						'button[aria-label="Search catalog"]',
					)
					const rect = search.getBoundingClientRect()
					return [rect.left, rect.top]
				})
			const beforeTop = await searchPosition()
			await (await browser.$('button[aria-label="Back to top"]')).click()
			await browser.waitUntil(
				() =>
					inPage(
						'return document.getElementById("catalog-scroll").scrollTop <= 1',
					),
				{ timeout: 5_000 },
			)
			await (
				await browser.$('button[aria-label="Back to top"]')
			).waitForExist({ reverse: true, timeout: 5_000 })
			assert.deepEqual(await searchPosition(), beforeTop)
		} finally {
			await browser.setWindowSize(original.width, original.height)
		}
	})

	it('keeps the broad search toolbar and a single Back in a More destination', async () => {
		const original = await browser.getWindowSize()
		try {
			const width = await inPage('return innerWidth')
			await browser.setWindowSize(
				Math.ceil((1280 * original.width) / width),
				original.height,
			)
			await browser.waitUntil(() => inPage('return innerWidth >= 1024'), {
				timeout: 5_000,
			})
			await (
				await browser.$('.app-sidebar')
			).waitForDisplayed({ timeout: 5_000 })
			await openNavigationItem('More')
			await (
				await browser.$('h2=Maintenance')
			).waitForDisplayed({ timeout: 10_000 })
			const search = await browser.$('input[placeholder="Search apps…"]')
			await search.waitForDisplayed({ timeout: 5_000 })
			const layout = await browser.execute(() => {
				const bar = document.querySelector('.app-header-glass')
				const bounds = bar.getBoundingClientRect()
				const scroll = document.getElementById('catalog-scroll')
				const search = bar
					.querySelector('input')
					.getBoundingClientRect()
				const scan = bar
					.querySelector('button[aria-label="Scan for apps"]')
					.getBoundingClientRect()
				return {
					fits:
						search.width > 0 &&
						search.left >= bounds.left &&
						search.right <= scan.left &&
						scan.right <= bounds.right,
					aligned: Math.abs(search.top - scan.top) <= 1,
					overflow: scroll.scrollWidth > scroll.clientWidth + 1,
				}
			})
			assert.deepEqual(layout, {
				fits: true,
				aligned: true,
				overflow: false,
			})
			await (
				await browser.$('button[aria-label="Catalog Health"]')
			).click()
			await (
				await browser.$('h1=Catalog Health')
			).waitForDisplayed({ timeout: 10_000 })
			assert.equal(
				await (
					await browser.$$('button[aria-label="Go back"]')
				).length,
				1,
			)
			assert.equal(
				await (
					await browser.$('button[aria-label="Back to More"]')
				).isExisting(),
				false,
			)
			await (await browser.$('button[aria-label="Go back"]')).click()
			await (
				await browser.$('h2=Maintenance')
			).waitForDisplayed({ timeout: 10_000 })
		} finally {
			await browser.setWindowSize(original.width, original.height)
		}
	})

	it('opens catalog search from compact More and puts filters in the catalog header', async () => {
		await openNavigationItem('More')
		await (
			await browser.$('button[aria-label="Search catalog"]')
		).waitForDisplayed({ timeout: 10_000 })
		assert.equal(
			await (
				await browser.$('input[placeholder="Search apps…"]')
			).isExisting(),
			false,
		)
		await browser.keys(['Control', 'f'])
		await browser.waitUntil(
			() =>
				inPage(
					'return document.activeElement?.getAttribute("placeholder") === "Search apps…"',
				),
			{
				timeout: 5_000,
				timeoutMsg: 'Catalog search did not receive focus from More',
			},
		)
		const funnel = await browser.$(
			'.catalog-toolbar-search button[aria-label="Filters"]',
		)
		await funnel.waitForDisplayed({ timeout: 5000 })
		const search = await browser.$('input[placeholder="Search apps…"]')
		await search.setValue('test')
		await funnel.waitForDisplayed({ timeout: 5000 })
		await funnel.click()
		const filters = await browser.$(
			'[role="dialog"][aria-labelledby="saved-filters-title"]',
		)
		await filters.waitForDisplayed({ timeout: 5_000 })
		await browser.keys(['Escape'])
		await filters.waitForDisplayed({ reverse: true, timeout: 5_000 })
		await search.click()
		await browser.keys(['Control', 'a'])
		await browser.keys('Backspace')
		assert.equal(await search.getValue(), '')
		await funnel.waitForDisplayed({ timeout: 5000 })
		await (await browser.$('button[aria-label="Go back"]')).click()
		await (
			await browser.$('button[aria-label="Search catalog"]')
		).waitForDisplayed({ timeout: 10_000 })
		await openNavigationItem('Settings')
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
			await resizeToCompact(original)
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

	it('puts Maintenance first and reflows its actions with the window width', async () => {
		await openNavigationItem('More')
		await (
			await browser.$('button[aria-label="Search catalog"]')
		).waitForDisplayed({ timeout: 10_000 })
		const original = await browser.getWindowSize()
		try {
			await resizeToCompact(original)
			const layout = await browser.execute(() => {
				const page = document.querySelector(
					'[aria-labelledby="more-title"]',
				)
				const health = page.querySelector(
					'button[aria-label="Catalog Health"]',
				)
				const backup = page.querySelector(
					'button[aria-label="Backup & Restore"]',
				)
				const firstCatalogCard = page.querySelector(
					'button[aria-label^="Auxiliary tools"]',
				)
				const healthBounds = health.getBoundingClientRect()
				const backupBounds = backup.getBoundingClientRect()
				const pageBounds = page.getBoundingClientRect()
				return {
					stacked: healthBounds.bottom <= backupBounds.top,
					beforeCatalog:
						backupBounds.bottom <=
						firstCatalogCard.getBoundingClientRect().top,
					fits: [healthBounds, backupBounds].every(
						bounds =>
							bounds.left >= pageBounds.left &&
							bounds.right <= pageBounds.right,
					),
				}
			})
			assert.deepEqual(layout, {
				stacked: true,
				beforeCatalog: true,
				fits: true,
			})

			const compact = await browser.getWindowSize()
			const compactWidth = await inPage('return innerWidth')
			await browser.setWindowSize(
				Math.ceil((900 * compact.width) / compactWidth),
				original.height,
			)
			await browser.waitUntil(() => inPage('return innerWidth >= 640'), {
				timeout: 5_000,
				timeoutMsg: 'WebView2 did not expand',
			})
			const columns = await browser.execute(() => {
				const health = document.querySelector(
					'button[aria-label="Catalog Health"]',
				)
				const backup = document.querySelector(
					'button[aria-label="Backup & Restore"]',
				)
				const left = health.getBoundingClientRect()
				const right = backup.getBoundingClientRect()
				const panel = health.parentElement.getBoundingClientRect()
				const tools = document
					.querySelector('button[aria-label^="Auxiliary tools"]')
					.getBoundingClientRect()
				const scenarios = document
					.querySelector('button[aria-label^="Scenarios"]')
					.getBoundingClientRect()
				const cards = Array.from(
					document.querySelectorAll(
						'[aria-labelledby="more-catalog-title"] > div > section',
					),
					card => card.getBoundingClientRect(),
				)
				return {
					stackedIndependently:
						cards.length === 4 &&
						cards.slice(0, 2).every((card, index) => {
							const next = cards[index + 2]
							const gap = next.top - card.bottom
							return (
								next.left === card.left && gap >= 0 && gap <= 16
							)
						}),
					maintenance:
						left.top === right.top &&
						left.right <= right.left &&
						right.right <= panel.right,
					catalog:
						tools.top === scenarios.top &&
						tools.right <= scenarios.left &&
						scenarios.right <= panel.right,
				}
			})
			assert.deepEqual(columns, {
				maintenance: true,
				catalog: true,
				stackedIndependently: true,
			})
		} finally {
			await browser.setWindowSize(original.width, original.height)
		}
	})

	it('fits a long unrecognised app name and category control at minimum width', async () => {
		await openNavigationItem('All Apps')
		const search = await browser.$('input[placeholder="Search apps…"]')
		await search.setValue('Alpha')
		const manage = await browser.$(
			`//button[@aria-label="Manage ${fixtureName}"]`,
		)
		await manage.waitForExist({ timeout: 10_000 })
		await manage.scrollIntoView()
		await manage.moveTo()
		await manage.click()
		await (await browser.$('[role="menuitem"]=Move to category')).click()
		await (await browser.$('[role="menuitem"]=Other')).click()
		await (await browser.$('button[aria-label="Clear search"]')).click()
		await openNavigationItem('Settings')

		const original = await browser.getWindowSize()
		try {
			await resizeToCompact(original)
			const toggle = await browser.$(
				'button[aria-controls="unclassified-apps"]',
			)
			await toggle.scrollIntoView({ block: 'center' })
			await toggle.click()
			const row = await browser.$(
				`//*[@id="unclassified-apps"]//li[p="${fixtureName}"]`,
			)
			await row.waitForDisplayed({ timeout: 5_000 })
			const layout = await browser.execute(name => {
				const heading = Array.from(
					document.querySelectorAll('#unclassified-apps li > p'),
				).find(element => element.textContent === name)
				const card = heading.parentElement
				const cardBounds = card.getBoundingClientRect()
				const controlBounds = card
					.querySelector('select')
					.getBoundingClientRect()
				const scrollRoot = document.querySelector('#catalog-scroll')
				return {
					nameWraps:
						heading.offsetHeight >
						parseFloat(getComputedStyle(heading).lineHeight),
					nameFits: heading.scrollWidth <= heading.clientWidth + 1,
					controlFits:
						controlBounds.width > 0 &&
						controlBounds.left >= cardBounds.left &&
						controlBounds.right <= cardBounds.right,
					scrollFits:
						scrollRoot.scrollWidth <= scrollRoot.clientWidth + 1,
					windowFits:
						document.documentElement.scrollWidth <=
						document.documentElement.clientWidth + 1,
				}
			}, fixtureName)
			assert.deepEqual(layout, {
				nameWraps: true,
				nameFits: true,
				controlFits: true,
				scrollFits: true,
				windowFits: true,
			})
		} finally {
			await browser.setWindowSize(original.width, original.height)
		}
	})

	it('opens a full category and restores the overview scroll in a compact window', async () => {
		await openNavigationItem('All Apps')
		const original = await browser.getWindowSize()
		try {
			await resizeToCompact(original)
			const triggerSelector = 'button[aria-label^="View all "]'
			await browser.waitUntil(
				() =>
					browser.execute(
						selector => !!document.querySelector(selector),
						triggerSelector,
					),
				{
					timeout: 10_000,
					timeoutMsg: 'No category preview has a View all button',
				},
			)
			const overview = await browser.execute(selector => {
				const trigger = document.querySelector(selector)
				const category = trigger.closest('[data-category]')
				const scroll = document.getElementById('catalog-scroll')
				trigger.scrollIntoView({ block: 'center', behavior: 'instant' })
				trigger.addEventListener(
					'click',
					() => {
						window.overviewScrollAtClick = scroll.scrollTop
					},
					{ once: true },
				)
				return {
					id: category.dataset.category,
					cards: category.querySelector('.app-card-grid')
						.childElementCount,
					top: scroll.scrollTop,
				}
			}, triggerSelector)
			assert.ok(overview.top > 0)
			await (
				await browser.$(
					`[data-category="${overview.id}"] ${triggerSelector}`,
				)
			).click()
			const savedTop = await browser.execute(
				() => window.overviewScrollAtClick,
			)
			assert.ok(savedTop > 0)
			await browser.waitUntil(
				() =>
					browser.execute(({ id, cards }) => {
						const sections = document.querySelectorAll(
							'main [data-category]',
						)
						const section = sections[0]
						const grid = section?.querySelector('.app-card-grid')
						return (
							sections.length === 1 &&
							section.dataset.category === id &&
							grid?.childElementCount > cards
						)
					}, overview),
				{
					timeout: 5_000,
					timeoutMsg: 'Full category did not show more cards',
				},
			)
			await (await browser.$('button[aria-label="Go back"]')).click()
			await browser.waitUntil(
				() =>
					browser.execute(top => {
						const scroll = document.getElementById('catalog-scroll')
						return (
							scroll.querySelectorAll('main [data-category]')
								.length > 1 &&
							scroll.style.overflowAnchor !== 'none' &&
							Math.abs(scroll.scrollTop - top) <= 1
						)
					}, savedTop),
				{
					timeout: 5_000,
					timeoutMsg: `Overview scroll was not restored to ${savedTop}`,
				},
			)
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
