import { useCallback, useState } from 'react'

export type SettingsArea = 'settings' | 'shortcut' | 'discovery' | 'maintenance'

export interface SettingsReporter {
	reportError(area: SettingsArea, message: string): void
	clearError(): void
}

export function useSettingsFeedback() {
	const [failure, setFailure] = useState<{
		area: SettingsArea
		message: string
	} | null>(null)

	const reportError = useCallback((area: SettingsArea, message: string) => {
		setFailure({ area, message })
	}, [])

	const clearError = useCallback(() => setFailure(null), [])

	return {
		error: failure?.message ?? null,
		errorArea: failure?.area ?? null,
		reportError,
		clearError,
	}
}
