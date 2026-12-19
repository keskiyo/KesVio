import { useEffect, useRef, useState } from 'react'
import { useModalDialog } from '../../../../shared/hooks/useModalDialog'
import { QUICK_LAUNCH_SHORTCUT_OWNER } from './data'
import { PaletteMatches } from './PaletteMatches'
import { ScenarioConfirmation } from './ScenarioConfirmation'
import type { CommandPaletteProps, PaletteResult } from './types'

export function CommandPalette({
	apps,
	suggestions,
	appLaunchStats,
	scenarioSearch,
	iconHydration,
	onLaunch,
	onLaunchElevated,
	onClose,
}: CommandPaletteProps) {
	const dialogRef = useRef<HTMLDivElement>(null)
	const inputRef = useRef<HTMLInputElement>(null)
	const [confirmId, setConfirmId] = useState<string | null>(null)
	const confirmation = scenarioSearch?.scenarios.find(
		item => item.id === confirmId,
	)
	useModalDialog({ ref: dialogRef, initialFocusRef: inputRef })

	useEffect(() => {
		if (!confirmation) inputRef.current?.focus()
	}, [confirmation])

	function runScenario(id: string) {
		if (!scenarioSearch || scenarioSearch.isScenarioRunning) return
		scenarioSearch.onRun(id)
		onClose()
	}

	function activate(result: PaletteResult, elevated: boolean) {
		if (result.kind === 'scenario') {
			if (elevated || !scenarioSearch || scenarioSearch.isScenarioRunning)
				return
			if (result.scenario.closeIdentities.length)
				setConfirmId(result.scenario.id)
			else runScenario(result.scenario.id)
			return
		}
		if (elevated && onLaunchElevated) onLaunchElevated(result.app)
		else void onLaunch(result.app)
		onClose()
	}

	return (
		<div
			className="motion-overlay fixed inset-0 z-500 grid grid-cols-[minmax(0,36rem)] place-items-start justify-center bg-slate-700/40 px-4 pt-[14vh] backdrop-blur-[2px]"
			onMouseDown={event => {
				if (event.currentTarget === event.target) onClose()
			}}
		>
			<div
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-label="Quick launch"
				data-shortcut={QUICK_LAUNCH_SHORTCUT_OWNER}
				onKeyDown={event => {
					if (
						event.key === 'Enter' &&
						(event.repeat || event.nativeEvent.isComposing)
					)
						event.preventDefault()
					if (event.key !== 'Escape' || event.nativeEvent.isComposing)
						return
					event.preventDefault()
					if (confirmation) setConfirmId(null)
					else onClose()
				}}
				className="motion-panel flex h-[min(22rem,calc(100vh-7rem))] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-(--border-neutral) bg-(--surface-panel) shadow-(--shadow-palette)"
			>
				<div
					className={
						confirmation ? 'hidden' : 'flex min-h-0 flex-1 flex-col'
					}
				>
					<PaletteMatches
						apps={apps}
						suggestions={suggestions}
						appLaunchStats={appLaunchStats}
						scenarioSearch={scenarioSearch}
						iconHydration={iconHydration}
						inputRef={inputRef}
						suspended={Boolean(confirmation)}
						onActivate={activate}
					/>
				</div>
				{confirmation && (
					<ScenarioConfirmation
						scenario={confirmation}
						disabled={Boolean(scenarioSearch?.isScenarioRunning)}
						onCancel={() => setConfirmId(null)}
						onConfirm={() => runScenario(confirmation.id)}
					/>
				)}
			</div>
		</div>
	)
}
