import { Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CatalogAppCard } from '../CatalogAppCard/CatalogAppCard'
import { CategoryNameEditor } from '../../../../features/manage-category'
import { isDriveCategoryId } from '../../../../entities/category'
import { DANGER_ICON_BUTTON } from '../../../../shared/ui/buttonVariants'
import { CollapsiblePanel } from '../../../../shared/ui/CollapsiblePanel'
import { ConfirmDialog } from '../../../../shared/ui/ConfirmDialog'
import { CategoryHeader } from './CategoryHeader'
import { CategoryCards } from './CategoryCards'
import type { AppInfo } from '../../../../entities/app'
import type { CategorySectionProps } from './types'

export function CategorySection({
	category,
	definition,
	categories,
	categoryOrder,
	apps,
	groupPublishers,
	collapsed,
	favoriteIds,
	onToggle,
	onViewAll,
	onToggleFavorite,
	onLaunch,
	onMoveApp,
	onInfo,
	onManageInWindows,
	fileActions,
	onHide,
	onRestore,
	onDemote,
	onRenameCategory,
	onDeleteCategory,
}: CategorySectionProps) {
	const label = definition.label
	const driveOffline =
		isDriveCategoryId(category) &&
		apps.length > 0 &&
		apps.every(
			app =>
				app.targetAvailability ===
				'target.unverifiable.unmounted_volume',
		)
	const [editing, setEditing] = useState(false)
	const [deletion, setDeletion] = useState<{ error: string | null } | null>(
		null,
	)
	const editButton = useRef<HTMLButtonElement>(null)
	const restoreEdit = useRef(false)
	useEffect(() => {
		if (editing || !restoreEdit.current) return
		restoreEdit.current = false
		editButton.current?.focus()
	}, [editing])
	function finishEdit() {
		restoreEdit.current = true
		setEditing(false)
	}
	const renderApp = (app: AppInfo) => (
		<CatalogAppCard
			key={app.id}
			app={app}
			showOfflineLabel={!driveOffline}
			isFavorite={favoriteIds.has(app.id)}
			categories={categories}
			categoryOrder={categoryOrder}
			onToggleFavorite={onToggleFavorite}
			onLaunch={onLaunch}
			onMove={onMoveApp}
			onInfo={onInfo}
			onManageInWindows={onManageInWindows}
			fileActions={fileActions}
			onHide={onHide}
			onRestore={onRestore}
			onDemote={onDemote}
		/>
	)
	return (
		<section
			aria-label={editing ? label : undefined}
			aria-labelledby={editing ? undefined : `category-${category}`}
			data-category={category}
			className="relative scroll-mt-40 rounded-2xl transition-colors duration-200 focus-within:z-90 lg:scroll-mt-24"
		>
			<div className="mb-3 flex items-center gap-2">
				{editing ? (
					<CategoryNameEditor
						initialValue={label}
						label={`Rename ${label} category`}
						onCancel={finishEdit}
						onSave={value => {
							const result = onRenameCategory(category, value)
							if (result.ok) finishEdit()
							return result.ok ? null : result.error
						}}
					/>
				) : (
					<CategoryHeader
						editButtonRef={editButton}
						category={category}
						label={label}
						appCount={apps.length}
						driveOffline={driveOffline}
						collapsed={collapsed}
						onToggle={onToggle}
						onEdit={() => setEditing(true)}
					/>
				)}
				{!definition.builtIn && !editing && (
					<button
						type="button"
						aria-label={`Delete ${label} category`}
						onClick={() => setDeletion({ error: null })}
						className={`category-header-action ${DANGER_ICON_BUTTON}`}
					>
						<Trash2 size={15} aria-hidden="true" />
					</button>
				)}
			</div>
			<CollapsiblePanel open={!collapsed}>
				<CategoryCards
					apps={apps}
					label={label}
					groupPublishers={groupPublishers}
					onViewAll={onViewAll}
					renderApp={renderApp}
				/>
			</CollapsiblePanel>
			{deletion && (
				<ConfirmDialog
					label={`Delete ${label} category`}
					title={`Delete ${label}?`}
					description="Applications in this category will return to their detected category."
					confirmLabel="Delete category"
					closeLabel="Close category deletion"
					onClose={() => setDeletion(null)}
					onConfirm={() => {
						const result = onDeleteCategory(category)
						setDeletion(result.ok ? null : { error: result.error })
					}}
				>
					{deletion.error && (
						<p
							role="alert"
							className="text-xs text-(--text-danger)"
						>
							{deletion.error}
						</p>
					)}
				</ConfirmDialog>
			)}
		</section>
	)
}
