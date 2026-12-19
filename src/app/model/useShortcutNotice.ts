import { useEffect } from 'react'
import { toast } from 'sonner'
import type { SystemClient } from '../../entities/system'
import type { AppView } from '../../entities/app'

interface ShortcutNoticeOptions {
	systemClient: Pick<SystemClient, 'getSettings'>
	selectView(view: AppView): void
}

export function useShortcutNotice({
	systemClient,
	selectView,
}: ShortcutNoticeOptions) {
	const { getSettings } = systemClient

	useEffect(() => {
		let active = true
		let timer: ReturnType<typeof setTimeout> | undefined
		function check(attempt: number) {
			void getSettings()
				.then(({ shortcut }) => {
					if (!active || shortcut.available) return
					if (shortcut.pending) {
						if (attempt < 5)
							timer = setTimeout(
								() => check(attempt + 1),
								200 * 2 ** attempt,
							)
						return
					}
					toast.warning(
						`${shortcut.label} is not active — Windows or another app already uses it.`,
						{
							id: 'shortcut-unavailable',
							action: {
								label: 'Choose another',
								onClick: () => selectView('settings'),
							},
						},
					)
				})
				.catch(() => undefined)
		}
		check(0)
		return () => {
			active = false
			clearTimeout(timer)
		}
	}, [getSettings, selectView])
}
