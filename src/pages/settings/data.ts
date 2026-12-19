import {
	ACTION_BUTTON,
	SECONDARY_CONTROL,
} from '../../shared/ui/buttonVariants'

export const ROW_CHIP = `${ACTION_BUTTON} border border-(--border-neutral) bg-(--surface-inset) shrink-0 text-(--text-primary)`

export const CONFIRM_BUTTON =
	'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50'

export const CANCEL_BUTTON = `${CONFIRM_BUTTON} ${SECONDARY_CONTROL}`

export const SETTINGS_SURFACE =
	'settings-surface mt-5 overflow-hidden rounded-xl border'

export const SETTINGS_SECTION_LABEL =
	'border-b border-(--shell-divider) px-5 py-3 text-sm font-semibold text-(--text-primary)'
