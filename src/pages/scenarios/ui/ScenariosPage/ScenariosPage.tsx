import { ListChecks, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { driveTriggerChoices } from '../../../../entities/scenario'
import {
	ScenarioCard,
	ScenarioNameEditor,
	useScenarioFilters,
} from '../../../../features/manage-scenarios'
import { scenarioRunStatus } from '../../../../features/run-scenario'
import { CatalogViewHeader } from '../../../../widgets/catalog-content'
import { ScenariosEmpty } from './ScenariosEmpty'
import { ScenariosToolbar } from './ScenariosToolbar'
import type { ScenariosPageProps } from './types'
import { useScenarioCreation } from './useScenarioCreation'

export function ScenariosPage({
	scenarios,
	apps,
	selectableApps,
	categories,
	runningId,
	isScenarioRunning,
	runProgress,
	favoriteScenarioIds,
	createRequested,
	setupScenarioId,
	onCreateRequestHandled,
	onCreate,
	onRename,
	onSetForceClose,
	onSetDriveTrigger,
	onDelete,
	onAddApp,
	onRemoveApp,
	onRun,
	onToggleFavorite,
}: ScenariosPageProps) {
	const drives = useMemo(() => driveTriggerChoices(apps), [apps])
	const searchRef = useRef<HTMLInputElement>(null)
	const setupCard = useRef<HTMLElement>(null)
	useEffect(() => {
		if (!setupScenarioId) return
		setupCard.current?.focus({ preventScroll: true })
		setupCard.current?.scrollIntoView?.({ block: 'nearest' })
	}, [setupScenarioId])
	const filters = useScenarioFilters({ scenarios, apps, favoriteScenarioIds })
	const creation = useScenarioCreation({
		onCreate,
		createRequested,
		onCreateRequestHandled,
		results: filters.results,
		resetFilters: filters.reset,
	})
	const runningStatus = scenarioRunStatus(runProgress ?? null)

	return (
		<section
			aria-labelledby="scenarios-title"
			className="mx-auto w-full max-w-3xl min-[1900px]:max-w-7xl"
		>
			<CatalogViewHeader
				icon={ListChecks}
				title="Scenarios"
				titleId="scenarios-title"
				count={scenarios.length}
				noun="scenario"
				actionLayout={creation.creating ? undefined : 'inline'}
				action={
					creation.creating ? (
						<ScenarioNameEditor
							label="New scenario name"
							onCancel={creation.cancel}
							onSave={creation.save}
						/>
					) : (
						<button
							type="button"
							ref={creation.createTrigger}
							aria-label="New scenario"
							title="New scenario"
							onClick={creation.open}
							className="inline-flex h-10 min-w-12 items-center justify-center gap-2 rounded-lg border border-(--border-neutral) bg-(--surface-panel) px-2.5 text-sm font-medium text-(--text-primary) transition-colors hover:border-(--accent) hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent-strong) sm:px-3"
						>
							<Plus size={20} aria-hidden="true" />
							<span className="sr-only sm:not-sr-only">
								New scenario
							</span>
						</button>
					)
				}
			/>
			{scenarios.length > 0 && (
				<ScenariosToolbar
					query={filters.query}
					filter={filters.filter}
					sort={filters.sort}
					reversed={filters.reversed}
					counts={filters.counts}
					resultCount={filters.results.length}
					inputRef={searchRef}
					onQueryChange={value => {
						creation.clearReveal()
						filters.setQuery(value)
					}}
					onFilterChange={value => {
						creation.clearReveal()
						filters.setFilter(value)
					}}
					onSortChange={filters.setSort}
					onToggleSortDirection={filters.toggleSortDirection}
				/>
			)}
			{filters.results.length ? (
				<div className="grid grid-cols-1 items-start gap-3 min-[1900px]:grid-cols-2">
					{filters.results.map(scenario => (
						<ScenarioCard
							key={scenario.id}
							focusTargetRef={
								scenario.id === creation.createdId
									? creation.createdCard
									: scenario.id === setupScenarioId
										? setupCard
										: undefined
							}
							scenario={scenario}
							apps={apps}
							selectableApps={selectableApps}
							categories={categories}
							running={runningId === scenario.id}
							isScenarioRunning={isScenarioRunning}
							runningStatus={
								runningId === scenario.id
									? runningStatus
									: undefined
							}
							isFavorite={favoriteScenarioIds.includes(
								scenario.id,
							)}
							onToggleFavorite={onToggleFavorite}
							onRename={onRename}
							onSetForceClose={onSetForceClose}
							drives={drives}
							onSetDriveTrigger={onSetDriveTrigger}
							onDelete={onDelete}
							onAddApp={onAddApp}
							onRemoveApp={onRemoveApp}
							onRun={onRun}
						/>
					))}
				</div>
			) : (
				<ScenariosEmpty
					filtered={filters.isFiltered}
					onReset={filters.reset}
				/>
			)}
		</section>
	)
}
