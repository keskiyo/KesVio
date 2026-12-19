import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useGlobalShortcuts } from '../../../src/app/model/useGlobalShortcuts'
import { QUICK_LAUNCH_SHORTCUT_OWNER } from '../../../src/features/command-palette'
import { SCENARIO_LAUNCHER_SHORTCUT_OWNER } from '../../../src/features/manage-scenarios'

function mount(extra: { onUndo?: () => void } = {}) {
	const handlers = {
		onBack: vi.fn(),
		onToggleQuickLaunch: vi.fn(),
		onToggleScenarios: vi.fn(),
		onSearchFromShortcut: vi.fn(),
		onFocusSearch: vi.fn(),
		...extra,
	}
	const view = renderHook(() => useGlobalShortcuts(handlers))
	return { ...handlers, unmount: view.unmount }
}

function press(
	key: string,
	modifiers: Partial<
		Pick<
			KeyboardEvent,
			| 'ctrlKey'
			| 'metaKey'
			| 'shiftKey'
			| 'altKey'
			| 'repeat'
			| 'isComposing'
		>
	> = {},
	target: Element = document.body,
) {
	const event = new KeyboardEvent('keydown', {
		key,
		code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key,
		bubbles: true,
		cancelable: true,
		...modifiers,
	})
	target.dispatchEvent(event)
	return event
}

function focusedInput(): HTMLInputElement {
	const input = document.createElement('input')
	document.body.append(input)
	input.focus()
	return input
}

afterEach(() => {
	document.body.innerHTML = ''
})

describe('useGlobalShortcuts', () => {
	it('ignores extra modifiers, composition and auto-repeat', () => {
		const view = mount()
		for (const extra of [
			{ altKey: true },
			{ metaKey: true },
			{ repeat: true },
			{ isComposing: true },
		]) {
			press('k', { ctrlKey: true, ...extra })
			press('k', { ctrlKey: true, shiftKey: true, ...extra })
			press('f', { ctrlKey: true, ...extra })
		}
		expect(view.onToggleQuickLaunch).not.toHaveBeenCalled()
		expect(view.onToggleScenarios).not.toHaveBeenCalled()
		expect(view.onSearchFromShortcut).not.toHaveBeenCalled()
		press('/', { ctrlKey: true })
		expect(view.onFocusSearch).not.toHaveBeenCalled()
	})
	it('routes Alt+Left and X1 to the same history and respects inputs and modals', () => {
		const view = mount()
		const back = () => press('ArrowLeft', { altKey: true })
		const mouse = (button = 3) =>
			document.body.dispatchEvent(
				new MouseEvent('mouseup', {
					button,
					bubbles: true,
					cancelable: true,
				}),
			)
		expect(back().defaultPrevented).toBe(true)
		mouse()
		mouse(4)
		press('ArrowLeft', { altKey: true, repeat: true })
		press('ArrowLeft', { altKey: true }, focusedInput())
		const dialog = document.createElement('div')
		dialog.setAttribute('role', 'dialog')
		dialog.setAttribute('aria-modal', 'true')
		document.body.append(dialog)
		back()
		mouse()
		view.unmount()
		dialog.remove()
		back()
		mouse()
		expect(view.onBack).toHaveBeenCalledTimes(2)
	})
	it('opens quick launch on Ctrl+K and nothing else', () => {
		const view = mount()

		const event = press('k', { ctrlKey: true })

		expect(view.onToggleQuickLaunch).toHaveBeenCalledOnce()
		expect(view.onToggleScenarios).not.toHaveBeenCalled()
		expect(event.defaultPrevented).toBe(true)
	})

	// Ctrl+Shift+K also satisfies "Ctrl and K"; it has to be claimed by the scenario launcher
	// before the quick-launch branch sees it, or Shift would open the wrong dialog.
	it('opens the scenario launcher on Ctrl+Shift+K, never quick launch', () => {
		const view = mount()

		press('K', { ctrlKey: true, shiftKey: true })

		expect(view.onToggleScenarios).toHaveBeenCalledOnce()
		expect(view.onToggleQuickLaunch).not.toHaveBeenCalled()
	})

	it('accepts the command key in place of control', () => {
		const view = mount()

		press('k', { metaKey: true })
		press('K', { metaKey: true, shiftKey: true })

		expect(view.onToggleQuickLaunch).toHaveBeenCalledOnce()
		expect(view.onToggleScenarios).toHaveBeenCalledOnce()
	})

	// The letter arrives in whatever layout is active; the physical key is what the user pressed.
	it('recognises the physical K under a non-Latin layout', () => {
		const view = mount()

		const event = new KeyboardEvent('keydown', {
			key: 'л',
			code: 'KeyK',
			ctrlKey: true,
			bubbles: true,
			cancelable: true,
		})
		document.body.dispatchEvent(event)

		expect(view.onToggleQuickLaunch).toHaveBeenCalledOnce()
	})

	it('selects the search field on Ctrl+F, even while typing elsewhere', () => {
		const view = mount()
		const input = focusedInput()

		const event = press('f', { ctrlKey: true }, input)

		expect(view.onSearchFromShortcut).toHaveBeenCalledOnce()
		expect(event.defaultPrevented).toBe(true)
	})

	// Settings documents Ctrl+F and the shortcut recorder reserves only Ctrl+F, so a global
	// Ctrl+Shift+F stays assignable; the in-app search must not claim it as well.
	it('leaves Ctrl+Shift+F to whoever owns it', () => {
		const view = mount()

		const event = press('F', { ctrlKey: true, shiftKey: true })

		expect(view.onSearchFromShortcut).not.toHaveBeenCalled()
		expect(event.defaultPrevented).toBe(false)
	})

	it('focuses search on a bare slash only outside text fields', () => {
		const view = mount()

		press('/')
		expect(view.onFocusSearch).toHaveBeenCalledOnce()

		const input = focusedInput()
		const typed = press('/', {}, input)

		expect(view.onFocusSearch).toHaveBeenCalledOnce()
		expect(typed.defaultPrevented).toBe(false)
	})

	// A desktop catalog has nothing to print; the browser dialog would only confuse.
	it('swallows Ctrl+P without calling anything', () => {
		const view = mount()

		const event = press('p', { ctrlKey: true })

		expect(event.defaultPrevented).toBe(true)
		expect(view.onToggleQuickLaunch).not.toHaveBeenCalled()
		expect(view.onToggleScenarios).not.toHaveBeenCalled()
		expect(view.onSearchFromShortcut).not.toHaveBeenCalled()
		expect(view.onFocusSearch).not.toHaveBeenCalled()
	})

	it('ignores the letters without a modifier', () => {
		const view = mount()

		press('k')
		press('f')

		expect(view.onToggleQuickLaunch).not.toHaveBeenCalled()
		expect(view.onSearchFromShortcut).not.toHaveBeenCalled()
	})

	// Ctrl+Z in a text field is the field's own undo; the catalog undo answers only outside
	// one, and only while there is something to undo, so the key keeps its browser meaning.
	it('undoes on Ctrl+Z outside text fields when an undo is offered', () => {
		const onUndo = vi.fn()
		mount({ onUndo })

		const outside = press('z', { ctrlKey: true })
		expect(onUndo).toHaveBeenCalledOnce()
		expect(outside.defaultPrevented).toBe(true)

		const input = focusedInput()
		const typed = press('z', { ctrlKey: true }, input)
		expect(onUndo).toHaveBeenCalledOnce()
		expect(typed.defaultPrevented).toBe(false)

		const redo = press('z', { ctrlKey: true, shiftKey: true })
		expect(onUndo).toHaveBeenCalledOnce()
		expect(redo.defaultPrevented).toBe(false)
	})

	it('leaves Ctrl+Z alone when nothing can be undone', () => {
		mount()

		const event = press('z', { ctrlKey: true })

		expect(event.defaultPrevented).toBe(false)
	})

	// A shortcut acts on the page, so a dialog on top of it used to be bypassed: Ctrl+K stacked
	// Quick launch over a confirmation and Ctrl+Z undid a change hidden behind the open dialog.
	it('leaves the page alone while a dialog it does not own is open', () => {
		const onUndo = vi.fn()
		const view = mount({ onUndo })
		const dialog = document.createElement('section')
		dialog.setAttribute('aria-modal', 'true')
		document.body.append(dialog)

		press('k', { ctrlKey: true })
		press('K', { ctrlKey: true, shiftKey: true })
		const search = press('f', { ctrlKey: true })
		press('z', { ctrlKey: true })
		press('/')

		expect(view.onToggleQuickLaunch).not.toHaveBeenCalled()
		expect(view.onToggleScenarios).not.toHaveBeenCalled()
		expect(view.onSearchFromShortcut).not.toHaveBeenCalled()
		expect(search.defaultPrevented).toBe(true)
		expect(onUndo).not.toHaveBeenCalled()
		expect(view.onFocusSearch).not.toHaveBeenCalled()
	})

	it('still lets an open launcher close itself with its own shortcut', () => {
		const view = mount()
		const palette = document.createElement('div')
		palette.setAttribute('aria-modal', 'true')
		palette.dataset.shortcut = QUICK_LAUNCH_SHORTCUT_OWNER
		document.body.append(palette)

		press('k', { ctrlKey: true })
		press('K', { ctrlKey: true, shiftKey: true })
		expect(view.onToggleQuickLaunch).toHaveBeenCalledOnce()
		expect(view.onToggleScenarios).not.toHaveBeenCalled()

		palette.dataset.shortcut = SCENARIO_LAUNCHER_SHORTCUT_OWNER
		press('K', { ctrlKey: true, shiftKey: true })
		expect(view.onToggleScenarios).toHaveBeenCalledOnce()
	})

	it('stops listening once unmounted', () => {
		const view = mount()
		view.unmount()

		press('k', { ctrlKey: true })

		expect(view.onToggleQuickLaunch).not.toHaveBeenCalled()
	})
})
