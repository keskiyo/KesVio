import type { AppInfo, AppLaunchStats } from '../../../../entities/app'
import type { Scenario } from '../../../../entities/scenario'

export interface PaletteScenarioSearch {
	apps: AppInfo[]
	scenarios: Scenario[]
	favoriteScenarioIds: string[]
	isScenarioRunning: boolean
	onRun(id: string): void
}

export interface PaletteIconHydration {
	generation: number
	request(ids: string[]): Promise<void>
}

export type PaletteResult =
	| { kind: 'app'; key: string; app: AppInfo }
	| { kind: 'scenario'; key: string; scenario: Scenario }

export interface CommandPaletteProps {
	apps: AppInfo[]
	suggestions: AppInfo[]
	appLaunchStats?: AppLaunchStats
	scenarioSearch?: PaletteScenarioSearch
	iconHydration?: PaletteIconHydration
	onLaunch(app: AppInfo): Promise<void>
	onLaunchElevated?(app: AppInfo): void
	onClose(): void
}

export interface ResultItemProps {
	result: PaletteResult
	disabled: boolean
	selected: boolean
	onHover(): void
	onActivate(): void
}
