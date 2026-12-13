import { Zap } from 'lucide-react'
import type { AppSidebarProps } from '../types'
import { AppNavigation } from './AppNavigation/AppNavigation'

export function AppSidebar({
	onOpenQuickLaunch,
	...navigation
}: AppSidebarProps) {
	return (
		<aside className="app-sidebar z-350 row-span-2 min-h-0 w-70 flex-col overflow-hidden">
			<AppNavigation {...navigation} />
			<div className="shrink-0 border-t border-(--shell-divider) p-2.5">
				<button
					type="button"
					onClick={onOpenQuickLaunch}
					aria-keyshortcuts="Control+k"
					className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-sm text-(--text-secondary) hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong)"
				>
					<Zap size={16} aria-hidden="true" className="shrink-0" />
					<span className="min-w-0 truncate">Quick launch</span>
					<kbd
						aria-hidden="true"
						className="ml-auto shrink-0 font-sans text-xs text-(--text-muted)"
					>
						Ctrl+K
					</kbd>
				</button>
			</div>
		</aside>
	)
}
