import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PreferencesNotSavedBanner } from '../../../../src/app/layout/PreferencesNotSavedBanner'

describe('PreferencesNotSavedBanner', () => {
	it('distinguishes a backup warning from unsaved primary settings', () => {
		render(
			<PreferencesNotSavedBanner backupWarning="Settings saved, but the previous settings could not be kept as a local backup." />,
		)
		const banner = screen.getByRole('status')
		expect(banner).toHaveTextContent('Local backup could not be updated')
		expect(banner).toHaveTextContent('Settings saved')
		expect(banner).not.toHaveTextContent('Your changes are not being saved')
	})
	// The banner is the only signal that preferences stopped reaching disk, and it still named the
	// product by its old working title.
	it('announces unsaved changes under the product name', () => {
		render(<PreferencesNotSavedBanner />)

		const banner = screen.getByRole('status')
		expect(banner).toHaveTextContent('Your changes are not being saved')
		expect(banner).toHaveTextContent(/lost when KesVio restarts/)
		expect(banner).not.toHaveTextContent('Windows Apps')
	})
})
