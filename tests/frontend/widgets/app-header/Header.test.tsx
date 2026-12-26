import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Header } from '../../../../src/widgets/app-header/ui/Header'

function header(
	query = '',
	visibleCount = 12,
	primaryAppCount = 12,
	auxiliaryToolCount = 3,
) {
	return (
		<Header
			primaryAppCount={primaryAppCount}
			auxiliaryToolCount={auxiliaryToolCount}
			visibleCount={visibleCount}
			query={query}
			isRefreshing={false}
			scanProgress={null}
			menuButtonRef={createRef()}
			onOpenNavigation={vi.fn()}
			onQueryChange={vi.fn()}
			onRefresh={vi.fn().mockResolvedValue(undefined)}
			onCancelScan={vi.fn().mockResolvedValue(undefined)}
			showMenu={false}
		/>
	)
}

it('omits global totals outside All Apps but keeps scan and search feedback', () => {
	const props = { ...header().props, showCatalogTotal: false }
	const view = render(<Header {...props} />)
	expect(screen.getByRole('status')).toBeEmptyDOMElement()
	view.rerender(<Header {...props} isRefreshing />)
	expect(screen.getByRole('status')).toHaveTextContent(
		'Scanning applications',
	)
	view.rerender(<Header {...props} query="notes" />)
	expect(screen.getByRole('status')).toHaveTextContent('12 matches')
})

it('centers secondary views consistently, regardless of filter or scroll state', () => {
	const props = header().props
	const { rerender } = render(<Header {...props} showCatalogTotal={false} />)
	const toolbar = screen.getByRole('banner').querySelector('.catalog-toolbar')
	expect(toolbar).toHaveAttribute('data-center-search', 'true')
	rerender(<Header {...props} showCatalogTotal={false} isRefreshing />)
	expect(toolbar).toHaveAttribute('data-center-search', 'true')
	rerender(<Header {...props} />)
	expect(toolbar).not.toHaveAttribute('data-center-search')
	rerender(
		<Header
			{...props}
			showCatalogTotal={false}
			filterControl={<button>Filters</button>}
		/>,
	)
	expect(toolbar).toHaveAttribute('data-center-search', 'true')
	const filters = screen.getByRole('button', { name: 'Filters' })
	expect(
		screen.getByRole('textbox').closest('.catalog-toolbar-search'),
	).toContainElement(filters)
	expect(screen.getByRole('status').parentElement).not.toContainElement(
		filters,
	)
	rerender(
		<Header
			{...props}
			showCatalogTotal={false}
			activeFilter={{ name: 'Work', onEdit: vi.fn(), onClear: vi.fn() }}
		/>,
	)
	expect(toolbar).toHaveAttribute('data-center-search', 'true')
})
function launchingHeader(query: string, bestMatch: string | null) {
	const searchLaunch = {
		bestMatch,
		onSubmit: vi.fn(),
		onLeave: vi.fn(),
	}
	render(
		<Header
			primaryAppCount={12}
			auxiliaryToolCount={3}
			visibleCount={bestMatch ? 2 : 0}
			query={query}
			isRefreshing={false}
			scanProgress={null}
			menuButtonRef={createRef()}
			onOpenNavigation={vi.fn()}
			onQueryChange={vi.fn()}
			onRefresh={vi.fn().mockResolvedValue(undefined)}
			onCancelScan={vi.fn().mockResolvedValue(undefined)}
			showMenu={false}
			searchLaunch={searchLaunch}
		/>,
	)
	return searchLaunch
}

it('offers a header action to return to the top after scrolling', async () => {
	const onScrollToTop = vi.fn()
	const view = header()
	const { rerender } = render(view)
	const search = screen.getByRole('textbox')
	const slot = screen
		.getByRole('banner')
		.querySelector('.catalog-toolbar-top')
	expect(slot).toBeEmptyDOMElement()
	rerender(<Header {...view.props} onScrollToTop={onScrollToTop} />)
	const top = screen.getByRole('button', { name: 'Back to top' })
	expect(slot).toContainElement(top)
	expect(top).toHaveTextContent('Top')
	expect(screen.getByRole('textbox')).toBe(search)
	await userEvent.click(top)
	expect(onScrollToTop).toHaveBeenCalledOnce()
})

it('reports a scan in the status row before the first progress event', () => {
	const { props } = header()
	render(<Header {...props} isRefreshing />)
	expect(screen.getByRole('status')).toHaveTextContent(
		'Scanning applications…',
	)
})

it('moves focus to search when Back to top is activated by keyboard', async () => {
	const view = header()
	render(<Header {...view.props} onScrollToTop={vi.fn()} />)
	screen.getByRole('button', { name: 'Back to top' }).focus()
	await userEvent.keyboard('{Enter}')
	expect(
		screen.getByRole('textbox', { name: 'Search applications' }),
	).toHaveFocus()
})

it('ignores repeated Enter while accepting a fresh Enter', () => {
	const launch = launchingHeader('code', 'code')
	const input = screen.getByRole('textbox', { name: 'Search applications' })
	fireEvent.keyDown(input, { key: 'Enter', repeat: true })
	expect(launch.onSubmit).not.toHaveBeenCalled()
	fireEvent.keyDown(input, { key: 'Enter' })
	expect(launch.onSubmit).toHaveBeenCalledExactlyOnceWith(false)
})

describe('Header search launching', () => {
	// Results are grouped in category order, so the first card on screen is not always the
	// best match; the status line names what Enter will open.
	it('names the app Enter will open', () => {
		launchingHeader('code', 'Visual Studio Code')

		expect(screen.getByRole('status')).toHaveTextContent(
			'2 matches · Enter opens Visual Studio Code',
		)
	})

	it('launches on Enter, as administrator on Ctrl+Enter, and leaves on ArrowDown', async () => {
		const launch = launchingHeader('code', 'Visual Studio Code')
		const field = screen.getByPlaceholderText('Search apps…')
		field.focus()

		await userEvent.keyboard('{Enter}')
		await userEvent.keyboard('{Control>}{Enter}{/Control}')
		await userEvent.keyboard('{ArrowDown}')

		expect(launch.onSubmit).toHaveBeenNthCalledWith(1, false)
		expect(launch.onSubmit).toHaveBeenNthCalledWith(2, true)
		expect(launch.onLeave).toHaveBeenCalledOnce()
	})

	it('does nothing on Enter without a match', async () => {
		const launch = launchingHeader('zzz', null)
		screen.getByPlaceholderText('Search apps…').focus()

		await userEvent.keyboard('{Enter}')

		expect(launch.onSubmit).not.toHaveBeenCalled()
		expect(screen.getByRole('status')).not.toHaveTextContent('Enter opens')
	})
})

describe('Header', () => {
	// The chip used to open a second row under the counts, so applying a saved filter grew the
	// header by 36 px and pushed the whole catalog down under the pointer.
	it('shows the active filter beside the counts in a row that keeps its height', () => {
		const props = {
			primaryAppCount: 12,
			auxiliaryToolCount: 3,
			visibleCount: 12,
			query: '',
			isRefreshing: false,
			scanProgress: null,
			menuButtonRef: createRef<HTMLButtonElement>(),
			onOpenNavigation: vi.fn(),
			onQueryChange: vi.fn(),
			onRefresh: vi.fn().mockResolvedValue(undefined),
			onCancelScan: vi.fn().mockResolvedValue(undefined),
			showMenu: false,
		}
		const { rerender } = render(<Header {...props} />)
		const rowWithout = screen.getByRole('status').parentElement

		rerender(
			<Header
				{...props}
				visibleCount={2}
				activeFilter={{
					name: 'Work',
					onEdit: vi.fn(),
					onClear: vi.fn(),
				}}
			/>,
		)
		const status = screen.getByRole('status')
		const chip = screen.getByRole('group', { name: 'Filter Work' })

		expect(rowWithout).toHaveClass('app-header-status')
		expect(chip.parentElement).toBe(status.parentElement)
		expect(status.parentElement).toHaveClass('app-header-status')
		expect(status.nextElementSibling).toBe(chip)
		expect(status).not.toHaveClass('flex-1')
		expect(status).not.toContainElement(chip)
		expect(status).toHaveTextContent(/^2 matches$/)
		expect(status).toHaveAttribute('title', '2 matches')
		expect(chip).toHaveTextContent('Work')
	})

	it('keeps navigation, search, scan controls, and catalog result available together', () => {
		render(
			<Header
				primaryAppCount={12}
				auxiliaryToolCount={3}
				visibleCount={12}
				query=""
				isRefreshing={false}
				scanProgress={null}
				menuButtonRef={createRef()}
				onOpenNavigation={vi.fn()}
				onQueryChange={vi.fn()}
				onRefresh={vi.fn().mockResolvedValue(undefined)}
				onCancelScan={vi.fn().mockResolvedValue(undefined)}
				showMenu
			/>,
		)

		expect(
			screen.getByRole('button', { name: 'Open navigation' }),
		).toBeInTheDocument()
		expect(
			screen.getByRole('textbox', { name: 'Search applications' }),
		).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Scan for apps' }),
		).toBeInTheDocument()
		expect(screen.getByRole('status')).toHaveTextContent(
			'12 apps · 3 tools found',
		)
	})

	it('reports search count under the field only while a query is typed', () => {
		const { rerender } = render(header('', 12))
		expect(screen.getByRole('status')).toHaveTextContent(
			'12 apps · 3 tools found',
		)

		rerender(header('code', 3))
		expect(screen.getByRole('status')).toHaveTextContent(
			'3 matches in 12 apps · 3 tools',
		)

		rerender(header('code', 1))
		expect(screen.getByRole('status')).toHaveTextContent(
			'1 match in 12 apps · 3 tools',
		)

		rerender(header('   ', 12))
		expect(screen.getByRole('status')).toHaveTextContent(
			'12 apps · 3 tools found',
		)
	})

	it('shows scan progress below the field and keeps cancel in the control row', async () => {
		const onCancelScan = vi.fn().mockResolvedValue(undefined)
		render(
			<Header
				primaryAppCount={12}
				auxiliaryToolCount={3}
				visibleCount={12}
				query=""
				isRefreshing
				scanProgress={{
					stage: 'Portable applications',
					location: 'D:\\',
					completedRoots: 1,
					totalRoots: 3,
				}}
				menuButtonRef={createRef()}
				onOpenNavigation={vi.fn()}
				onQueryChange={vi.fn()}
				onRefresh={vi.fn().mockResolvedValue(undefined)}
				onCancelScan={onCancelScan}
				showMenu={false}
			/>,
		)

		const status = screen.getByRole('status')
		const cancel = screen.getByRole('button', { name: 'Cancel scan' })
		expect(status).toHaveTextContent('Portable applications')
		expect(status).toHaveTextContent('1/3')
		expect(status).not.toContainElement(cancel)
		expect(screen.getByRole('banner')).toHaveClass('app-header-glass')
		await userEvent.click(cancel)
		expect(onCancelScan).toHaveBeenCalledOnce()
	})

	it('hints the search shortcut until the field is in use', () => {
		const { rerender } = render(header())
		const hint = screen.getByText('Ctrl+F')
		expect(hint.tagName).toBe('KBD')
		expect(hint).toHaveAttribute('aria-hidden', 'true')
		expect(screen.queryByText('Ctrl+K')).not.toBeInTheDocument()

		rerender(header('code'))
		expect(screen.queryByText('Ctrl+F')).not.toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Clear search' }),
		).toBeInTheDocument()
	})

	it('clears an active query with Escape and keeps search focus', async () => {
		const onQueryChange = vi.fn()
		render(
			<Header
				primaryAppCount={12}
				auxiliaryToolCount={3}
				visibleCount={1}
				query="steam"
				isRefreshing={false}
				scanProgress={null}
				menuButtonRef={createRef()}
				onOpenNavigation={vi.fn()}
				onQueryChange={onQueryChange}
				onRefresh={vi.fn().mockResolvedValue(undefined)}
				onCancelScan={vi.fn().mockResolvedValue(undefined)}
				showMenu={false}
			/>,
		)

		const input = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		input.focus()
		await userEvent.keyboard('{Escape}')

		expect(onQueryChange).toHaveBeenCalledWith('')
		expect(input).toHaveFocus()
	})

	it('uses a steady graphite search border without a cursor-following glow', () => {
		render(header())

		expect(
			screen.getByRole('textbox', { name: 'Search applications' }),
		).toHaveClass('search-input')
		const field = screen.getByRole('textbox', {
			name: 'Search applications',
		})
		fireEvent.pointerMove(field)
		expect(field.closest('label')?.querySelector('.spotlight')).toBeNull()
	})
})
