import { act, render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useTraySearch } from '../../../src/app/model/useTraySearch'

function deferred() {
	let resolve!: () => void
	const promise = new Promise<void>(done => {
		resolve = done
	})
	return { promise, resolve }
}

function client(
	options: {
		pending?: boolean
		registration?: Promise<void>
		read?: Promise<void>
	} = {},
) {
	let pending = options.pending ?? false
	let search: (() => void) | undefined
	const stop = vi.fn()
	const registration = options.registration
	let read = options.read
	return {
		stop,
		raise: () => {
			pending = true
			search?.()
		},
		wake: () => search?.(),
		takeTraySearchIntent: vi.fn(async () => {
			const taken = pending
			pending = false
			if (read) {
				const held = read
				read = undefined
				await held
			}
			return taken
		}),
		onTraySearch: vi.fn(async (handler: () => void) => {
			if (registration) await registration
			search = handler
			return stop
		}),
	}
}

function Harness(props: Parameters<typeof useTraySearch>[0]) {
	useTraySearch(props)
	return null
}

describe('useTraySearch', () => {
	it('consumes search during shortcut recording', async () => {
		const systemClient = client()
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await act(async () => {})
		window.addEventListener(
			'kesvio:search-intent',
			e => e.preventDefault(),
			{ once: true },
		)
		await act(async () => systemClient.raise())
		expect(onSearch).not.toHaveBeenCalled()
		await act(async () => systemClient.raise())
		expect(onSearch).toHaveBeenCalledOnce()
	})

	it('keeps the active page and only notifies the recorder on global activation', async () => {
		let activate = () => {}
		const stop = vi.fn()
		const systemClient = {
			...client(),
			onShortcutActivated: vi.fn(async (handler: () => void) => {
				activate = handler
				return stop
			}),
		}
		const onSearch = vi.fn()
		const recorder = vi.fn()
		window.addEventListener('kesvio:search-intent', recorder)
		try {
			const view = render(
				<Harness systemClient={systemClient} onSearch={onSearch} />,
			)
			await act(async () => {})
			const reads = systemClient.takeTraySearchIntent.mock.calls.length
			act(() => activate())
			expect(recorder).toHaveBeenCalledOnce()
			expect(onSearch).not.toHaveBeenCalled()
			expect(systemClient.takeTraySearchIntent).toHaveBeenCalledTimes(
				reads,
			)
			view.unmount()
			await act(async () => {})
			expect(stop).toHaveBeenCalledOnce()
			activate()
			expect(recorder).toHaveBeenCalledOnce()
		} finally {
			window.removeEventListener('kesvio:search-intent', recorder)
		}
	})

	it('forwards each distinct tray intent to the latest shared search action', async () => {
		const systemClient = client()
		const first = vi.fn()
		const next = vi.fn()
		const { rerender } = render(
			<Harness systemClient={systemClient} onSearch={first} />,
		)
		await act(async () => {})
		await act(async () => systemClient.raise())
		expect(first).toHaveBeenCalledOnce()
		rerender(<Harness systemClient={systemClient} onSearch={next} />)
		await act(async () => systemClient.raise())
		expect(first).toHaveBeenCalledOnce()
		expect(next).toHaveBeenCalledOnce()
	})

	it('honours a search intent raised before the listener existed, exactly once', async () => {
		const systemClient = client({ pending: true })
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await waitFor(() => expect(onSearch).toHaveBeenCalledOnce())
		await act(async () => {})
		expect(onSearch).toHaveBeenCalledOnce()
	})

	it('drains an intent raised during delayed listener registration', async () => {
		const registration = deferred()
		const systemClient = client({ registration: registration.promise })
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await act(async () => {})
		systemClient.raise()
		await act(async () => registration.resolve())
		expect(onSearch).toHaveBeenCalledOnce()
	})

	it('coalesces duplicate event wakes during a read without losing a later distinct intent', async () => {
		const read = deferred()
		const systemClient = client({ pending: true, read: read.promise })
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await waitFor(() =>
			expect(systemClient.takeTraySearchIntent).toHaveBeenCalledOnce(),
		)
		act(() => {
			systemClient.wake()
			systemClient.wake()
		})
		expect(onSearch).not.toHaveBeenCalled()
		await act(async () => read.resolve())
		expect(onSearch).toHaveBeenCalledOnce()
		await act(async () => systemClient.raise())
		expect(onSearch).toHaveBeenCalledTimes(2)
	})

	it('delivers an intent taken during unmount to the next mounted consumer', async () => {
		const read = deferred()
		const systemClient = client({ pending: true, read: read.promise })
		const first = vi.fn()
		const latest = vi.fn()
		const view = render(
			<Harness systemClient={systemClient} onSearch={first} />,
		)
		await waitFor(() =>
			expect(systemClient.takeTraySearchIntent).toHaveBeenCalledOnce(),
		)
		view.unmount()
		render(<Harness systemClient={systemClient} onSearch={latest} />)
		await act(async () => read.resolve())
		expect(first).not.toHaveBeenCalled()
		expect(latest).toHaveBeenCalledOnce()
	})

	it('takes an intent raised while an earlier empty drain is still in flight', async () => {
		const read = deferred()
		const systemClient = client({ read: read.promise })
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await waitFor(() =>
			expect(systemClient.takeTraySearchIntent).toHaveBeenCalledOnce(),
		)
		act(() => {
			systemClient.raise()
			systemClient.raise()
		})
		await act(async () => read.resolve())
		expect(onSearch).toHaveBeenCalledOnce()
	})

	it('retains a completed read until a new consumer mounts', async () => {
		const read = deferred()
		const systemClient = client({ pending: true, read: read.promise })
		const first = vi.fn()
		const next = vi.fn()
		const view = render(
			<Harness systemClient={systemClient} onSearch={first} />,
		)
		await waitFor(() =>
			expect(systemClient.takeTraySearchIntent).toHaveBeenCalledOnce(),
		)
		view.unmount()
		await act(async () => read.resolve())
		expect(first).not.toHaveBeenCalled()
		render(<Harness systemClient={systemClient} onSearch={next} />)
		await act(async () => {})
		expect(next).toHaveBeenCalledOnce()
	})

	it('drains already pending intent even when listener registration rejects', async () => {
		const systemClient = client({ pending: true })
		systemClient.onTraySearch.mockRejectedValueOnce(
			new Error('registration failed'),
		)
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await waitFor(() => expect(onSearch).toHaveBeenCalledOnce())
	})

	it('recovers once from a transient listener rejection without duplicating pending delivery', async () => {
		const systemClient = client({ pending: true })
		systemClient.onTraySearch.mockRejectedValueOnce(
			new Error('registration failed'),
		)
		const onSearch = vi.fn()
		render(<Harness systemClient={systemClient} onSearch={onSearch} />)
		await waitFor(() => expect(onSearch).toHaveBeenCalledOnce())
		await act(async () => systemClient.raise())
		expect(systemClient.onTraySearch).toHaveBeenCalledTimes(2)
		expect(onSearch).toHaveBeenCalledTimes(2)
	})

	it('does not retry a rejected listener indefinitely and preserves later pending until remount', async () => {
		const systemClient = client()
		systemClient.onTraySearch
			.mockRejectedValueOnce(new Error('registration failed'))
			.mockRejectedValueOnce(new Error('registration failed again'))
		const first = vi.fn()
		const next = vi.fn()
		const view = render(
			<Harness systemClient={systemClient} onSearch={first} />,
		)
		await act(async () => {})
		expect(systemClient.onTraySearch).toHaveBeenCalledTimes(2)
		systemClient.raise()
		expect(first).not.toHaveBeenCalled()
		view.unmount()
		render(<Harness systemClient={systemClient} onSearch={next} />)
		await waitFor(() => expect(next).toHaveBeenCalledOnce())
	})

	it('tears down a late subscription and ignores a callback after unmount', async () => {
		const registration = deferred()
		const systemClient = client({ registration: registration.promise })
		const onSearch = vi.fn()
		const { unmount } = render(
			<Harness systemClient={systemClient} onSearch={onSearch} />,
		)
		unmount()
		await act(async () => registration.resolve())
		expect(systemClient.stop).toHaveBeenCalledOnce()
		await act(async () => systemClient.raise())
		expect(onSearch).not.toHaveBeenCalled()
	})
})
