import { Filter, Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { SavedFilter } from '../../../entities/app'
import { useModalDialog } from '../../../shared/hooks/useModalDialog'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { SavedFilterRow } from './SavedFilterRow'

interface SavedFiltersProps {
	filters: SavedFilter[]
	activeId: string | null
	onSelect(id: string | null): void
	onCreate(): void
	onDelete(id: string): void
}

const iconButton =
	'grid shrink-0 place-items-center rounded-lg border border-(--border-neutral) bg-(--surface-inset) text-(--text-secondary) hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong)'

export function SavedFilters(props: SavedFiltersProps) {
	const [open, setOpen] = useState(false)
	const trigger = useRef<HTMLButtonElement>(null)
	return (
		<>
			<button
				ref={trigger}
				type="button"
				aria-label="Filters"
				title={
					props.activeId ? 'Saved filters (active)' : 'Saved filters'
				}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-description={
					props.activeId ? 'Saved filter applied' : undefined
				}
				className="saved-filter-trigger inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-r-xl border border-l-0 border-(--border-neutral) bg-(--surface-inset) px-2.5 text-xs font-medium text-(--text-secondary) hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) lg:pointer-fine:h-9 lg:pointer-fine:rounded-r-lg"
				onClick={() => setOpen(true)}
			>
				<Filter size={18} aria-hidden="true" />
				<span className="hidden xl:inline">Filters</span>
			</button>
			{open && (
				<SavedFilterPicker
					{...props}
					onClose={() => setOpen(false)}
					onCreate={() => {
						trigger.current?.focus({ preventScroll: true })
						setOpen(false)
						props.onCreate()
					}}
				/>
			)}
		</>
	)
}

function SavedFilterPicker({
	filters,
	activeId,
	onSelect,
	onCreate,
	onDelete,
	onClose,
}: SavedFiltersProps & { onClose(): void }) {
	const ref = useRef<HTMLElement>(null)
	const [deletingId, setDeletingId] = useState<string | null>(null)
	const deleting = filters.find(filter => filter.id === deletingId)
	useModalDialog({ ref, onDismiss: onClose })
	return createPortal(
		<>
			<div className="motion-overlay fixed inset-0 z-500 grid place-items-center bg-slate-950/45 p-4">
				<section
					ref={ref}
					role="dialog"
					aria-modal="true"
					aria-labelledby="saved-filters-title"
					className="motion-panel flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col gap-3 rounded-2xl border border-(--border-neutral) bg-(--surface-panel) p-4 text-(--text-primary) shadow-(--shadow-dialog)"
				>
					<header className="flex items-center justify-between gap-2">
						<h2 id="saved-filters-title" className="font-semibold">
							Filters
						</h2>
						<button
							type="button"
							aria-label="Close filters"
							className={`${iconButton} size-8`}
							onClick={onClose}
						>
							<X size={15} aria-hidden="true" />
						</button>
					</header>
					{filters.length > 0 && (
						<ul
							aria-label="Saved filters"
							className="min-h-0 space-y-1 overflow-y-auto p-0.5"
						>
							{filters.map(filter => (
								<SavedFilterRow
									key={filter.id}
									filter={filter}
									active={filter.id === activeId}
									onSelect={() => {
										onSelect(
											filter.id === activeId
												? null
												: filter.id,
										)
										onClose()
									}}
									onRequestDelete={() =>
										setDeletingId(filter.id)
									}
								/>
							))}
						</ul>
					)}
					<button
						type="button"
						className="inline-flex min-h-9 shrink-0 items-center gap-2 self-start rounded-lg px-2 text-sm text-(--text-secondary) hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:outline-(--accent-strong)"
						onClick={onCreate}
					>
						<Plus size={16} aria-hidden="true" /> New filter
					</button>
				</section>
			</div>
			{deleting && (
				<ConfirmDialog
					label={`Delete ${deleting.name} filter`}
					title={`Delete ${deleting.name}?`}
					description="This saved filter will be removed. You can undo this action."
					confirmLabel="Delete filter"
					closeLabel="Close filter deletion"
					onClose={() => setDeletingId(null)}
					onConfirm={() => {
						onDelete(deleting.id)
						setDeletingId(null)
					}}
				/>
			)}
		</>,
		document.body,
	)
}
