import { GlobalActivityBar } from './GlobalActivityBar'
import { PreferencesNotSavedBanner } from './PreferencesNotSavedBanner'
import { StaleCopyBanner } from '../../features/stale-copy'
import { TitleBar } from './TitleBar'
import type { AppShellChromeProps } from '../types'

export function AppShellChrome({
	activityActive,
	preferencesPersisted,
	preferencesBackupWarning,
	staleCopy,
	update,
	installedVersion,
	onGoBack,
	onGoHome,
	systemClient,
	onDismissStaleCopy,
}: AppShellChromeProps) {
	return (
		<>
			<TitleBar
				update={update}
				installedVersion={installedVersion}
				onGoBack={onGoBack}
				onGoHome={onGoHome}
			/>
			{staleCopy && (
				<StaleCopyBanner
					installedVersion={staleCopy.installedVersion}
					installLocation={staleCopy.installLocation}
					onOpenInstalled={() =>
						systemClient.openInstalledCopy?.() ?? Promise.resolve()
					}
					onDismiss={onDismissStaleCopy}
				/>
			)}
			{!preferencesPersisted ? (
				<PreferencesNotSavedBanner />
			) : preferencesBackupWarning ? (
				<PreferencesNotSavedBanner
					backupWarning={preferencesBackupWarning}
				/>
			) : null}
			<GlobalActivityBar active={activityActive} />
		</>
	)
}
