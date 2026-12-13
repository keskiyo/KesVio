import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { useSearchAccess } from '../../../src/app/model/useSearchAccess'
import type { AppView } from '../../../src/entities/app'

function SearchAccessFixture() {
	const [view, setView] = useState<AppView>('more')
	const [query, setQuery] = useState('Firefox')
	const search = useSearchAccess({
		isCatalogView: view === 'all',
		setQuery,
		selectView: setView,
	})
	return view === 'all' ? (
		<input
			aria-label="Search apps"
			ref={search.searchInputRef}
			value={query}
			readOnly
		/>
	) : (
		<button type="button" onClick={search.select}>
			Search catalog
		</button>
	)
}

it('opens the catalog from a utility view and selects the existing query after mount', () => {
	render(<SearchAccessFixture />)
	fireEvent.click(screen.getByRole('button', { name: 'Search catalog' }))
	const input = screen.getByRole<HTMLInputElement>('textbox', {
		name: 'Search apps',
	})
	expect(input).toHaveFocus()
	expect(input.selectionStart).toBe(0)
	expect(input.selectionEnd).toBe('Firefox'.length)
})
