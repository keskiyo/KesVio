import { Clock, RefreshCw, Send } from 'lucide-react'
import {
	ACTION_BUTTON_PRIMARY,
	ACTION_BUTTON_QUIET,
} from '../../../../shared/ui/buttonVariants'
import { GithubIcon } from '../../../../shared/ui/GithubIcon'
import type { SettingsUpdateControlsProps } from '../../types'
import { SettingsRow } from '../components/SettingsRow'
import { SettingsSectionHeader } from '../components/SettingsSectionHeader'
import { SettingsToggle } from '../components/SettingsToggle'
import { updateStatusText } from './updateStatusText'

export function SettingsUpdateControls({
	updater,
	onOpenGithub,
	onOpenTelegram,
}: SettingsUpdateControlsProps) {
	return (
		<>
			<SettingsRow
				icon={RefreshCw}
				title="Updates"
				description={
					updater.update
						? `Version ${updater.update.version} is available.`
						: updateStatusText(updater.status)
				}
			>
				<button
					type="button"
					disabled={
						updater.installing || updater.status === 'checking'
					}
					onClick={() => void updater.checkNow()}
					className={ACTION_BUTTON_PRIMARY}
				>
					<RefreshCw
						size={16}
						className={
							updater.status === 'checking'
								? 'animate-spin motion-reduce:animate-none'
								: ''
						}
						aria-hidden="true"
					/>
					Check updates
				</button>
			</SettingsRow>
			<div className="flex flex-wrap items-center gap-4 border-b border-slate-200 p-5">
				<SettingsSectionHeader
					icon={Clock}
					title="Automatic update checks"
					description={
						updater.automaticChecks
							? 'On launch or return, up to once every 4 hours.'
							: 'Only when you press Check updates.'
					}
				/>
				<SettingsToggle
					label="Check for updates automatically"
					checked={updater.automaticChecks}
					onToggle={() =>
						updater.setAutomaticChecks(!updater.automaticChecks)
					}
				/>
			</div>
			<div
				role="group"
				aria-label="Project links"
				className="flex flex-wrap gap-2 px-5 py-2"
			>
				<button
					type="button"
					aria-label="Open KesVio on GitHub"
					onClick={() => void onOpenGithub()}
					className={ACTION_BUTTON_QUIET}
				>
					<GithubIcon size={16} aria-hidden="true" />
					GitHub
				</button>
				<button
					type="button"
					aria-label="Open @keskiyo on Telegram"
					onClick={() => void onOpenTelegram()}
					className={ACTION_BUTTON_QUIET}
				>
					<Send size={16} aria-hidden="true" />
					Telegram
				</button>
			</div>
		</>
	)
}
