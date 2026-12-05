import { Trash2 } from 'lucide-react'
import { useContext, useMemo, useState } from 'react'
import { CatalogAppCard } from '../CatalogAppCard/CatalogAppCard'
import { CategoryNameEditor } from '../../../../features/manage-category'
import { isDriveCategoryId } from '../../../../entities/category'
import { useProgressiveList } from '../../../../shared/hooks/useProgressiveList'
import { DANGER_ICON_BUTTON } from '../../../../shared/ui/buttonVariants'
import { CollapsiblePanel } from '../../../../shared/ui/CollapsiblePanel'
import { ConfirmDialog } from '../../../../shared/ui/ConfirmDialog'
import { CategoryHeader } from './CategoryHeader'
import { PublisherGroup } from './PublisherGroup'
import { groupByPublisher } from './publisherGroups'
import type { AppInfo } from '../../../../entities/app'
import type { CategorySectionProps } from './types'
import { CatalogRevealContext } from '../../model/catalogRevealContext'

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
	const [deleting, setDeleting] = useState(false)
	const items = useMemo(
		() =>
			groupPublishers
				? groupByPublisher(apps)
				: apps.map(app => ({ kind: 'app' as const, app })),
		[apps, groupPublishers],
	)
	const revealId = useContext(CatalogRevealContext)
	const revealIndex = revealId
		? items.findIndex(item =>
				item.kind === 'app'
					? item.app.id === revealId
					: item.apps.some(app => app.id === revealId),
			)
		: -1
	const cards = useProgressiveList(items, revealIndex)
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
			aria-labelledby={`category-${category}`}
			data-category={category}
			className="relative scroll-mt-40 rounded-2xl transition-colors duration-200 focus-within:z-90 lg:scroll-mt-24"
		>
			<div className="mb-3 flex items-center gap-2">
				{editing ? (
					<CategoryNameEditor
						initialValue={label}
						label={`Rename ${label} category`}
						onCancel={() => setEditing(false)}
						onSave={value => {
							const result = onRenameCategory(category, value)
							if (result.ok) setEditing(false)
							return result.ok ? null : result.error
						}}
					/>
				) : (
					<CategoryHeader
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
						onClick={() => setDeleting(true)}
						className={`category-header-action ${DANGER_ICON_BUTTON}`}
					>
						<Trash2 size={15} aria-hidden="true" />
					</button>
				)}
			</div>
			<CollapsiblePanel open={!collapsed}>
				<div>
					<div className="app-card-grid">
						{cards.visible.map(item =>
							item.kind === 'app' ? (
								renderApp(item.app)
							) : (
								<PublisherGroup
									key={item.key}
									publisher={item.publisher}
									apps={item.apps}
									revealAppId={revealId}
									renderApp={renderApp}
								/>
							),
						)}
					</div>
					{cards.hasMore && (
						<div
							ref={cards.sentinelRef}
							aria-hidden="true"
							className="h-1"
						/>
					)}
				</div>
			</CollapsiblePanel>
			{deleting && (
				<ConfirmDialog
					label={`Delete ${label} category`}
					title={`Delete ${label}?`}
					description="Applications in this category will return to their detected category."
					confirmLabel="Delete category"
					closeLabel="Close category deletion"
					onClose={() => setDeleting(false)}
					onConfirm={() => {
						onDeleteCategory(category)
						setDeleting(false)
					}}
				/>
			)}
		</section>
	)
}
