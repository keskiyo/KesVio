export const CATEGORY_REORDER_KEYS = {
	start: ['Space'],
	cancel: ['Escape'],
	end: ['Space', 'Enter'],
}

export function navigationItemClass(active: boolean) {
	return `relative flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) motion-reduce:transition-none ${active ? 'bg-[color-mix(in_oklab,var(--accent)_18%,var(--surface-panel))] font-medium text-(--text-primary)' : 'text-(--text-secondary) hover:bg-(--surface-raised)'}`
}
