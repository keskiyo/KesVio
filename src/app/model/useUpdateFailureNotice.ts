import { useEffect } from 'react'
import { toast } from 'sonner'
import type { SystemClient } from '../../entities/system'
import type { UpdaterState } from '../../features/update-app'

interface UpdateFailureNoticeOptions {
	systemClient: Pick<SystemClient, 'openGithub' | 'openRelease'>
	updater: Pick<UpdaterState, 'update' | 'phase' | 'error'>
}

export function useUpdateFailureNotice({
	systemClient,
	updater,
}: UpdateFailureNoticeOptions) {
	const version = updater.update?.version ?? null
	const failure = updater.phase === 'failed' ? updater.error : null

	useEffect(() => {
		if (!failure || !version) return
		let active = true
		toast.error(failure, {
			id: 'update-failure',
			action: {
				label: 'Open release',
				onClick: () => {
					if (!active) return
					void (
						systemClient.openRelease?.(version) ??
						systemClient.openGithub()
					).catch(() => undefined)
				},
			},
		})
		return () => {
			active = false
			toast.dismiss('update-failure')
		}
	}, [failure, version, systemClient])
}
