import { useEffect, useRef, useState } from 'react'
import { appIdentity } from '../../../../entities/app'
import { resolveScenarioLists } from '../../../../entities/scenario'
import { useScenarioAppPicker } from '../../model/useScenarioAppPicker'
import type { ScenarioCardProps } from '../../types'
import { restoreFocus } from '../../../../shared/lib/focus'
import { ConfirmDialog } from '../../../../shared/ui/ConfirmDialog'
import { AppPickerDialog } from '../AppPickerDialog/AppPickerDialog'
import { ScenarioCloseWarning } from '../ScenarioCloseWarning'
import { ScenarioClosePolicy } from '../ScenarioClosePolicy'
import { ScenarioDriveTrigger } from '../ScenarioDriveTrigger'
import { ScenarioListRow } from '../ScenarioListRow'
import { ScenarioCardHeader } from './ScenarioCardHeader'

export function ScenarioCard({
	focusTargetRef,
	scenario,
	apps,
	selectableApps,
	categories,
	running,
	isScenarioRunning,
	runningStatus,
	isFavorite,
	onToggleFavorite,
	onRename,
	onSetForceClose,
	drives = [],
	onSetDriveTrigger,
	onDelete,
	onAddApp,
	onRemoveApp,
	onRun,
}: ScenarioCardProps) {
	const [deleting, setDeleting] = useState(false)
	const picker = useScenarioAppPicker({ scenario, onAddApp })
	const closeAdd = useRef<HTMLButtonElement>(null)
	const hadWarning = useRef(false)
	const warningOpen = Boolean(picker.confirming)
	useEffect(() => {
		if (hadWarning.current && !warningOpen) restoreFocus(closeAdd.current)
		hadWarning.current = warningOpen
	}, [warningOpen])
	const { launch, close } = resolveScenarioLists(scenario, apps)
	return (
		<section
			ref={focusTargetRef}
			tabIndex={-1}
			aria-label={scenario.name}
			className="flex flex-col gap-3 rounded-2xl border border-(--border-neutral) bg-(--surface-panel) p-4 shadow-(--shadow-summary) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong)"
		>
			<ScenarioCardHeader
				scenario={scenario}
				running={running}
				isScenarioRunning={isScenarioRunning}
				runningStatus={runningStatus}
				isFavorite={isFavorite}
				onToggleFavorite={onToggleFavorite}
				onRename={onRename}
				onDelete={() => setDeleting(true)}
				onRun={onRun}
			/>
			<ScenarioListRow
				list="launch"
				label="Launch"
				scenarioName={scenario.name}
				apps={launch.apps}
				unavailable={launch.unavailable}
				disabled={running}
				identityOf={app =>
					launch.identityByAppId.get(app.id) ?? appIdentity(app)
				}
				onAdd={picker.open}
				onRemove={(list, identity) =>
					onRemoveApp(scenario.id, list, identity)
				}
			/>
			<ScenarioListRow
				list="close"
				addButtonRef={closeAdd}
				label="Close"
				scenarioName={scenario.name}
				apps={close.apps}
				unavailable={close.unavailable}
				disabled={running}
				markOf={picker.markOf}
				identityOf={app =>
					close.identityByAppId.get(app.id) ?? appIdentity(app)
				}
				onAdd={picker.open}
				onRemove={(list, identity) =>
					onRemoveApp(scenario.id, list, identity)
				}
			/>
			{onSetForceClose && (
				<ScenarioClosePolicy
					scenario={scenario}
					disabled={running || isScenarioRunning}
					onChange={onSetForceClose}
				/>
			)}
			{onSetDriveTrigger && (
				<ScenarioDriveTrigger
					scenario={scenario}
					drives={drives}
					disabled={running}
					onChange={onSetDriveTrigger}
				/>
			)}
			{picker.confirming && (
				<ScenarioCloseWarning
					key={picker.confirming.id}
					appName={picker.confirming.name}
					message={picker.confirmationMessage ?? ''}
					onCancel={picker.cancelConfirmation}
					onConfirm={picker.acceptConfirmation}
				/>
			)}
			{picker.error && (
				<p role="alert" className="text-xs text-(--category-red)">
					{picker.error}
				</p>
			)}
			{deleting && (
				<ConfirmDialog
					label={`Delete ${scenario.name} scenario`}
					title={`Delete ${scenario.name}?`}
					description="The scenario and its launch and close lists are removed. The applications themselves stay in the catalog."
					confirmLabel="Delete scenario"
					closeLabel="Close scenario deletion"
					onClose={() => setDeleting(false)}
					onConfirm={() => {
						setDeleting(false)
						onDelete(scenario.id)
					}}
				/>
			)}
			{picker.picking && (
				<AppPickerDialog
					apps={picker.candidates(selectableApps)}
					categories={categories}
					list={picker.picking}
					scenarioName={scenario.name}
					noteOf={picker.noteOf}
					markOf={
						picker.picking === 'close' ? picker.markOf : undefined
					}
					onClose={picker.dismissPicker}
					onConfirm={picker.confirm}
				/>
			)}
		</section>
	)
}
