import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CommandPalette } from '../../../../src/features/command-palette/ui/CommandPalette/CommandPalette'
import type { AppInfo } from '../../../../src/entities/app'
import type { Scenario } from '../../../../src/entities/scenario'
import { installKnownPackageEntries } from '../../../../src/entities/app/lib/search/knownPackageIndex'

function app(id: string, name: string, publisher: string): AppInfo {
	return {
		id,
		name,
		path: `C:\\Apps\\${id}.exe`,
		category: 'other',
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher,
		installLocation: null,
		canUninstall: false,
	}
}

const catalog = [
	app('tidewatch', 'Orbital Tidewatch', 'Orbital Labs'),
	app('ledger', 'Fennelworks Ledger', 'Fennelworks'),
]

function scenario(
	id: string,
	name: string,
	closeIdentities: string[] = [],
): Scenario {
	return {
		id,
		name,
		createdAt: null,
		launchIdentities: ['tidewatch'],
		closeIdentities,
	}
}

function renderScenarios(isScenarioRunning = false) {
	const onRun = vi.fn()
	const onLaunch = vi.fn(async () => undefined)
	const onLaunchElevated = vi.fn()
	const onClose = vi.fn()
	render(
		<CommandPalette
			apps={catalog}
			suggestions={catalog}
			scenarioSearch={{
				apps: catalog,
				scenarios: [
					scenario('work', 'Work setup'),
					scenario('game', 'Game setup', ['ledger']),
				],
				favoriteScenarioIds: ['work'],
				isScenarioRunning,
				onRun,
			}}
			onLaunch={onLaunch}
			onLaunchElevated={onLaunchElevated}
			onClose={onClose}
		/>,
	)
	return { onRun, onLaunch, onLaunchElevated, onClose }
}

beforeAll(() => {
	Object.defineProperty(Element.prototype, 'scrollIntoView', {
		configurable: true,
		value: vi.fn(),
	})
})

it('does not launch on a modified, composing or repeating Enter', () => {
	const { onLaunch, onLaunchElevated, onClose } = renderScenarios()
	const input = screen.getByLabelText('Quick launch search')
	for (const flags of [
		{ shiftKey: true },
		{ altKey: true },
		{ metaKey: true },
		{ ctrlKey: true, altKey: true },
		{ repeat: true },
		{ isComposing: true },
	]) {
		fireEvent.keyDown(input, { key: 'Enter', ...flags })
	}
	expect(onLaunch).not.toHaveBeenCalled()
	expect(onLaunchElevated).not.toHaveBeenCalled()
	expect(onClose).not.toHaveBeenCalled()
})

afterEach(() => {
	installKnownPackageEntries([])
})

it('hydrates only missing icons for the current app results and shows their patches', () => {
	vi.useFakeTimers()
	const knownIcon = 'data:image/png;base64,abc'
	const ready = {
		...app('ready', 'Ready editor', 'Ready'),
		iconBase64: knownIcon,
	}
	const skipped = app('calculator', 'Calculator', 'Tools')
	const request = vi
		.fn<(ids: string[]) => Promise<void>>()
		.mockResolvedValue(undefined)
	const props = {
		apps: [...catalog, ready, skipped],
		suggestions: [catalog[0], ready],
		iconHydration: { generation: 1, request },
		onLaunch: vi.fn(async () => undefined),
		onClose: vi.fn(),
	}
	try {
		const { rerender } = render(<CommandPalette {...props} />)
		const input = screen.getByRole('combobox')
		act(() => vi.runOnlyPendingTimers())
		expect(request).toHaveBeenCalledExactlyOnceWith(['tidewatch'])

		fireEvent.change(input, { target: { value: 'calculator' } })
		fireEvent.change(input, { target: { value: 'ledger' } })
		act(() => vi.runOnlyPendingTimers())
		expect(request).toHaveBeenLastCalledWith(['ledger'])

		rerender(
			<CommandPalette
				{...props}
				apps={[
					catalog[0],
					{ ...catalog[1], iconBase64: knownIcon },
					ready,
				]}
			/>,
		)
		expect(
			screen
				.getByRole('option', { name: 'Fennelworks Ledger' })
				.querySelector('img'),
		).toHaveAttribute('src', knownIcon)
		fireEvent.change(input, { target: { value: '' } })
		act(() => vi.runOnlyPendingTimers())
		expect(request.mock.calls).toEqual([[['tidewatch']], [['ledger']]])

		rerender(
			<CommandPalette
				{...props}
				iconHydration={{ generation: 2, request }}
			/>,
		)
		act(() => vi.runOnlyPendingTimers())
		expect(request.mock.calls).toEqual([
			[['tidewatch']],
			[['ledger']],
			[['tidewatch']],
		])
	} finally {
		vi.useRealTimers()
	}
})

it('selects rows on pointer movement without scrolling and reveals keyboard selection', () => {
	const scrollIntoView = vi.mocked(Element.prototype.scrollIntoView)
	render(
		<CommandPalette
			apps={catalog}
			suggestions={catalog}
			onLaunch={vi.fn(async () => undefined)}
			onClose={vi.fn()}
		/>,
	)
	scrollIntoView.mockClear()
	const ledger = screen.getByRole('option', { name: 'Fennelworks Ledger' })
	const list = screen.getByRole('listbox')
	list.scrollTop = 42

	fireEvent.mouseMove(ledger)
	expect(ledger).toHaveAttribute('aria-selected', 'true')
	expect(scrollIntoView).not.toHaveBeenCalled()
	expect(list.scrollTop).toBe(42)

	const tidewatch = screen.getByRole('option', { name: 'Orbital Tidewatch' })
	const input = screen.getByRole('combobox')
	fireEvent.keyDown(input, { key: 'ArrowUp' })
	expect(tidewatch).toHaveAttribute('aria-selected', 'true')
	expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' })
	expect(scrollIntoView.mock.contexts).toEqual([tidewatch])

	fireEvent.change(input, { target: { value: 'ledger' } })
	expect(list.scrollTop).toBe(0)
})

describe('CommandPalette scenarios', () => {
	it('shows favorite scenarios with counts and launches a selected search result', async () => {
		const user = userEvent.setup()
		const actions = renderScenarios()
		expect(
			screen.getByRole('option', {
				name: /Work setup.*Scenario.*1 launch.*0 close/,
			}),
		).toBeInTheDocument()
		expect(screen.queryByRole('option', { name: /Game setup/ })).toBeNull()
		await user.type(screen.getByRole('combobox'), 'work setup')
		fireEvent.keyDown(screen.getByRole('combobox'), {
			key: 'Enter',
			repeat: true,
		})
		fireEvent.keyDown(screen.getByRole('combobox'), {
			key: 'Enter',
			isComposing: true,
		})
		await user.keyboard('{Control>}{Enter}{/Control}')
		expect(actions.onLaunchElevated).not.toHaveBeenCalled()
		expect(actions.onRun).not.toHaveBeenCalled()
		await user.keyboard('{Enter}')
		expect(actions.onRun).toHaveBeenCalledExactlyOnceWith('work')
		expect(actions.onLaunch).not.toHaveBeenCalled()
		expect(actions.onClose).toHaveBeenCalledOnce()
	})

	it('requires explicit confirmation before running a scenario that closes apps', async () => {
		const user = userEvent.setup()
		const actions = renderScenarios()
		await user.type(screen.getByRole('combobox'), 'game setup')
		await user.keyboard('{Enter}')
		expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
		expect(actions.onRun).not.toHaveBeenCalled()
		await user.tab({ shift: true })
		expect(
			screen.getByRole('button', { name: 'Run scenario' }),
		).toHaveFocus()
		await user.keyboard('{Escape}')
		expect(screen.getByRole('combobox')).toHaveFocus()
		expect(actions.onRun).not.toHaveBeenCalled()
		await user.keyboard('{Enter}')
		await user.click(screen.getByRole('button', { name: 'Run scenario' }))
		expect(actions.onRun).toHaveBeenCalledExactlyOnceWith('game')
	})

	it('disables scenario activation while a different scenario is running', async () => {
		const user = userEvent.setup()
		const actions = renderScenarios(true)
		const input = screen.getByRole('combobox')
		await user.type(input, 'work setup')
		const row = screen.getByRole('option', { name: /Work setup/ })
		expect(row).toHaveAttribute('aria-disabled', 'true')
		await user.click(row)
		await user.type(input, '{Enter}')
		expect(actions.onRun).not.toHaveBeenCalled()
		expect(actions.onClose).not.toHaveBeenCalled()
	})
})

describe('CommandPalette keyboard launching', () => {
	it('runs the selected app as administrator on Ctrl+Enter and closes', async () => {
		const user = userEvent.setup()
		const onLaunch = vi.fn(async () => undefined)
		const onLaunchElevated = vi.fn()
		const onClose = vi.fn()
		render(
			<CommandPalette
				apps={catalog}
				suggestions={[]}
				onLaunch={onLaunch}
				onLaunchElevated={onLaunchElevated}
				onClose={onClose}
			/>,
		)

		await user.type(screen.getByRole('combobox'), 'ledger')
		await user.keyboard('{Control>}{Enter}{/Control}')

		expect(onLaunchElevated).toHaveBeenCalledWith(catalog[1])
		expect(onLaunch).not.toHaveBeenCalled()
		expect(onClose).toHaveBeenCalledOnce()
	})

	it('launches normally on Ctrl+Enter when elevation is not wired', async () => {
		const user = userEvent.setup()
		const onLaunch = vi.fn(async () => undefined)
		render(
			<CommandPalette
				apps={catalog}
				suggestions={[]}
				onLaunch={onLaunch}
				onClose={vi.fn()}
			/>,
		)

		await user.type(screen.getByRole('combobox'), 'ledger')
		await user.keyboard('{Control>}{Enter}{/Control}')

		expect(onLaunch).toHaveBeenCalledWith(catalog[1])
	})
})

// The external index arrives asynchronously after the first paint. A query typed before it
// lands must recompute on its own once it is installed: no extra keystroke, no reopen.
describe('CommandPalette and the lazily loaded alias index', () => {
	it('shows external alias results for a query typed before the index was installed', async () => {
		const user = userEvent.setup()
		render(
			<CommandPalette
				apps={catalog}
				suggestions={[]}
				onLaunch={vi.fn(async () => undefined)}
				onClose={vi.fn()}
			/>,
		)
		await user.type(screen.getByRole('combobox'), 'tidectl')
		expect(screen.getByText('No apps match “tidectl”')).toBeInTheDocument()

		act(() => {
			installKnownPackageEntries([
				{
					id: 'winget:Orbital.Tidewatch',
					source: 'external',
					match: {
						anyOf: [
							{
								allOf: [
									{ name: ['orbital tidewatch'] },
									{ publisherContains: ['orbital'] },
								],
							},
						],
					},
					aliases: [['tidectl', 'normal']],
				},
			])
		})

		expect(
			screen.getByRole('option', { name: /Orbital Tidewatch/ }),
		).toBeInTheDocument()
		expect(
			screen.queryByText('No apps match “tidectl”'),
		).not.toBeInTheDocument()
	})

	it('keeps curated and generated results available before the index lands', async () => {
		const user = userEvent.setup()
		render(
			<CommandPalette
				apps={catalog}
				suggestions={[]}
				onLaunch={vi.fn(async () => undefined)}
				onClose={vi.fn()}
			/>,
		)
		await user.type(screen.getByRole('combobox'), 'ledger')
		expect(
			screen.getByRole('option', { name: /Fennelworks Ledger/ }),
		).toBeInTheDocument()
	})
})
