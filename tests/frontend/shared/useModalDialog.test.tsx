import { fireEvent, render, screen } from '@testing-library/react'
import { StrictMode, useLayoutEffect, useRef, type RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useModalDialog } from '../../../src/shared/hooks/useModalDialog'

interface PanelProps {
	restoreFocusTo?: RefObject<HTMLButtonElement>
	onDismiss?: () => void
	dismissible?: boolean
}

function Panel({ restoreFocusTo, onDismiss, dismissible }: PanelProps) {
	const dialogRef = useRef<HTMLDivElement>(null)
	const closeRef = useRef<HTMLButtonElement>(null)
	useModalDialog({
		ref: dialogRef,
		initialFocusRef: closeRef,
		restoreFocusTo,
		onDismiss,
		dismissible,
	})
	return (
		<div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Panel">
			<button type="button">First</button>
			<button type="button" ref={closeRef}>
				Close
			</button>
		</div>
	)
}

interface HarnessProps extends Omit<PanelProps, 'restoreFocusTo'> {
	open?: boolean
	withRestoreTarget?: boolean
}

function Harness({
	open = true,
	withRestoreTarget = false,
	...panel
}: HarnessProps) {
	const restoreRef = useRef<HTMLButtonElement>(null)
	return (
		<div>
			<button type="button" ref={restoreRef}>
				Restore target
			</button>
			{open && (
				<Panel
					{...panel}
					restoreFocusTo={withRestoreTarget ? restoreRef : undefined}
				/>
			)}
		</div>
	)
}

describe('useModalDialog', () => {
	it('keeps nested StrictMode dialog openers distinct', () => {
		render(<button type="button">Root opener</button>)
		const root = screen.getByRole('button', { name: 'Root opener' })
		root.focus()
		const outer = render(
			<StrictMode>
				<Harness />
			</StrictMode>,
		)
		const opener = screen.getByRole('button', { name: 'First' })
		opener.focus()
		const inner = render(
			<StrictMode>
				<Harness />
			</StrictMode>,
		)
		inner.unmount()
		expect(opener).toHaveFocus()
		outer.unmount()
		expect(root).toHaveFocus()
	})
	it('restores the original opener after the StrictMode effect replay', () => {
		render(<button type="button">Opener</button>)
		const opener = screen.getByRole('button', { name: 'Opener' })
		opener.focus()
		const view = render(
			<StrictMode>
				<Harness />
			</StrictMode>,
		)
		expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
		view.unmount()
		expect(opener).toHaveFocus()
	})
	it('sets initial focus before the first modal paint', () => {
		let focused: Element | null = null
		function Probe() {
			useLayoutEffect(() => {
				focused = document.activeElement
			}, [])
			return <Panel />
		}
		render(<Probe />)
		expect(focused).toBe(screen.getByRole('button', { name: 'Close' }))
	})
	it('focuses the requested control and hands focus back to the opener', () => {
		render(<button type="button">Opener</button>)
		const opener = screen.getByRole('button', { name: 'Opener' })
		opener.focus()

		const view = render(<Harness />)
		expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()

		view.unmount()
		expect(opener).toHaveFocus()
	})

	it('prefers an explicit restore target over the opener', () => {
		render(<button type="button">Opener</button>)
		screen.getByRole('button', { name: 'Opener' }).focus()

		const view = render(<Harness withRestoreTarget />)
		const restoreTarget = screen.getByRole('button', {
			name: 'Restore target',
		})

		view.rerender(<Harness withRestoreTarget open={false} />)
		expect(restoreTarget).toHaveFocus()
	})

	it('keeps the opener it captured when the dialog re-renders', () => {
		render(<button type="button">Opener</button>)
		const opener = screen.getByRole('button', { name: 'Opener' })
		opener.focus()

		const view = render(<Harness dismissible />)
		screen.getByRole('button', { name: 'First' }).focus()
		view.rerender(<Harness dismissible={false} />)

		view.unmount()
		expect(opener).toHaveFocus()
	})

	// Narrowing the window below the navigation breakpoint while a dialog is open unmounts the
	// sidebar button that opened it, and focus fell to <body> when the dialog closed.
	it('falls back to a control of the same name, then to the page, when the opener is gone', () => {
		const sidebar = render(
			<button type="button" aria-label="New filter">
				+
			</button>,
		)
		sidebar.getByRole('button', { name: 'New filter' }).focus()
		const drawerCopy = render(
			<nav>
				<button type="button" aria-label="New filter">
					+
				</button>
			</nav>,
		)
		const view = render(<Harness />)
		sidebar.unmount()

		view.unmount()
		expect(
			drawerCopy.getByRole('button', { name: 'New filter' }),
		).toHaveFocus()

		const page = render(
			<main>
				<button type="button">Scan for apps</button>
			</main>,
		)
		const opener = render(
			<button type="button" aria-label="Rename filter">
				r
			</button>,
		)
		opener.getByRole('button', { name: 'Rename filter' }).focus()
		const second = render(<Harness />)
		opener.unmount()
		drawerCopy.unmount()

		second.unmount()
		expect(
			page.getByRole('button', { name: 'Scan for apps' }),
		).toHaveFocus()
	})

	it('leaves Escape to the IME until composition is complete', () => {
		const onDismiss = vi.fn()
		render(<Harness onDismiss={onDismiss} />)
		const close = screen.getByRole('button', { name: 'Close' })
		fireEvent.keyDown(close, { key: 'Escape', isComposing: true })
		expect(onDismiss).not.toHaveBeenCalled()
		fireEvent.keyDown(close, { key: 'Escape' })
		expect(onDismiss).toHaveBeenCalledOnce()
	})

	it('dismisses on Escape only while the dialog allows it', () => {
		const onDismiss = vi.fn()
		const view = render(<Harness onDismiss={onDismiss} />)

		fireEvent.keyDown(document, { key: 'Escape' })
		expect(onDismiss).toHaveBeenCalledOnce()

		view.rerender(<Harness onDismiss={onDismiss} dismissible={false} />)
		fireEvent.keyDown(document, { key: 'Escape' })
		expect(onDismiss).toHaveBeenCalledOnce()
	})

	it('leaves Escape alone when the dialog owns the key itself', () => {
		render(<Harness />)

		fireEvent.keyDown(document, { key: 'Escape' })

		expect(screen.getByRole('dialog')).toBeInTheDocument()
	})

	it('wraps Tab inside the dialog', () => {
		render(<Harness />)
		const first = screen.getByRole('button', { name: 'First' })
		const close = screen.getByRole('button', { name: 'Close' })

		close.focus()
		fireEvent.keyDown(document, { key: 'Tab' })
		expect(first).toHaveFocus()

		fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
		expect(close).toHaveFocus()
	})
})
