import { useRef, useState } from 'react'
import type { CatalogScanChanges } from '../../../entities/app'
import { DISCLOSURE_BUTTON, SECTION_SURFACE } from '../data'

const PREVIEW_SIZE = 5
const CHANGE_ACTION =
	'min-h-6 min-w-0 max-w-full rounded text-left wrap-anywhere text-(--accent-strong) underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-(--accent)'

type ChangeLabel = 'Added' | 'Updated' | 'Removed'

export function ScanChanges({
	changes,
	availableIds,
	onOpen,
	onReveal,
}: {
	changes?: CatalogScanChanges | null
	availableIds?: string[]
	onOpen?(id: string): void
	onReveal?(id: string): void
}) {
	const [expanded, setExpanded] = useState<
		Partial<Record<ChangeLabel, boolean>>
	>({})
	const disclosureRefs = useRef(new Map<ChangeLabel, HTMLButtonElement>())
	const available = new Set(availableIds ?? [])
	const groups =
		changes &&
		([
			['Added', changes.added, changes.addedIds],
			['Updated', changes.updated, changes.updatedIds],
			['Removed', changes.removed, undefined],
		] as const)
	const empty = !groups || groups.every(([, names]) => names.length === 0)
	return (
		<section
			aria-label="Scan changes"
			className={`${SECTION_SURFACE} mt-4 min-w-0`}
		>
			<h2
				tabIndex={-1}
				className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-(--accent-strong)"
			>
				Scan changes
			</h2>
			<div className="mt-3 text-sm">
				{empty ? (
					<p aria-live="polite">
						{!groups
							? 'Changes are unavailable for this scan. Refresh the catalog to see them.'
							: 'No catalog changes in this scan.'}
					</p>
				) : (
					groups.map(([label, names, ids]) => {
						if (!names.length) return null
						const open = expanded[label] ?? false
						const shown = open
							? names
							: names.slice(0, PREVIEW_SIZE)
						const groupId = `scan-changes-${label.toLowerCase()}`
						return (
							<div key={label} className="mt-3 min-w-0">
								<h3
									tabIndex={-1}
									className="font-semibold focus-visible:outline-2 focus-visible:outline-(--accent-strong)"
								>
									{label} ({names.length} listed)
								</h3>
								{names.length > PREVIEW_SIZE && (
									<button
										type="button"
										aria-expanded={open}
										ref={node => {
											if (node)
												disclosureRefs.current.set(
													label,
													node,
												)
											else {
												const previous =
													disclosureRefs.current.get(
														label,
													)
												disclosureRefs.current.delete(
													label,
												)
												if (previous)
													restoreDisclosureFocus(
														previous,
													)
											}
										}}
										aria-controls={groupId}
										className={`mt-2 ${DISCLOSURE_BUTTON}`}
										onClick={() =>
											setExpanded(old => ({
												...old,
												[label]: !open,
											}))
										}
									>
										{open
											? `Show fewer ${label.toLowerCase()} changes`
											: `Show all ${names.length} ${label.toLowerCase()} changes`}
									</button>
								)}
								<ul
									id={groupId}
									className="mt-1 grid gap-1 break-words"
								>
									{shown.map((name, index) => {
										const candidate = ids?.[index]
										const id =
											candidate &&
											available.has(candidate)
												? candidate
												: undefined
										return (
											<li
												key={`${index}-${name}`}
												className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1"
											>
												{id && onOpen ? (
													<button
														type="button"
														aria-label={`Open information for ${name}`}
														className={
															CHANGE_ACTION
														}
														onClick={() =>
															onOpen(id)
														}
													>
														{name}
													</button>
												) : (
													<span className="min-w-0 wrap-anywhere">
														{name}
													</span>
												)}
												{id && onReveal && (
													<button
														type="button"
														aria-label={`Show in catalog: ${name}`}
														className={`text-xs ${CHANGE_ACTION}`}
														onClick={() =>
															onReveal(id)
														}
													>
														Show in catalog
													</button>
												)}
											</li>
										)
									})}
								</ul>
							</div>
						)
					})
				)}
				{changes?.truncated && (
					<p className="mt-3">
						Only the first 100 changes are shown.
					</p>
				)}
			</div>
		</section>
	)
}

function restoreDisclosureFocus(node: HTMLButtonElement) {
	if (document.activeElement !== node) return
	const groupHeading = node.parentElement?.querySelector<HTMLElement>('h3')
	const sectionHeading = node
		.closest('section')
		?.querySelector<HTMLElement>('h2')
	queueMicrotask(() => {
		if (node.isConnected || document.activeElement !== document.body) return
		const target = groupHeading?.isConnected ? groupHeading : sectionHeading
		if (target?.isConnected) target.focus({ preventScroll: true })
	})
}
