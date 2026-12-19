import { HardDrive } from 'lucide-react'
import { useState } from 'react'
import { ACTION_BUTTON_NEUTRAL } from '../../../../shared/ui/buttonVariants'
import { SettingsRow } from '../components/SettingsRow'

interface Props {
	clear: () => Promise<boolean>
	measure?: (() => Promise<number | null>) | undefined
}

export function BrowserCache({ clear, measure }: Props) {
	const [busy, setBusy] = useState(false)
	const [status, setStatus] = useState(
		'Temporary WebView2 files only. Keeps your catalog and settings.',
	)
	async function run(clean: boolean) {
		if (busy) return
		setBusy(true)
		try {
			if (clean && (await clear()) !== true) {
				setStatus('Could not confirm cleanup. Try again later.')
				return
			}
			const size = await measure?.().catch(() => null)
			const result = clean ? 'Cleanup completed. ' : ''
			setStatus(
				result +
					(typeof size === 'number' &&
					Number.isSafeInteger(size) &&
					size >= 0
						? 'Disk cache: ' + (size / 1048576).toFixed(1) + ' MiB.'
						: 'Size unavailable.'),
			)
		} catch {
			setStatus('Could not confirm cleanup. Try again later.')
		} finally {
			setBusy(false)
		}
	}
	return (
		<SettingsRow
			icon={HardDrive}
			title="Browser cache"
			description={<span role="status">{status}</span>}
		>
			{measure && (
				<button
					className={ACTION_BUTTON_NEUTRAL}
					disabled={busy}
					type="button"
					onClick={() => void run(false)}
				>
					Check size
				</button>
			)}
			<button
				type="button"
				className={ACTION_BUTTON_NEUTRAL}
				disabled={busy}
				onClick={() => void run(true)}
			>
				Clear browser cache
			</button>
		</SettingsRow>
	)
}
