import { useState } from 'react'
import { INSTALLERS_DOCS_CATEGORY } from '../../../../entities/app'
import {
	driveCategoryFor,
	isDriveCategoryId,
} from '../../../../entities/category'
import type { AppInfoDialogProps } from './types'

export function Classification({
	app,
	categories,
	onMove,
}: Pick<AppInfoDialogProps, 'app' | 'categories' | 'onMove'>) {
	const reasons = app.categoryReasons ?? []
	const options = categories.filter(
		category =>
			category.id !== INSTALLERS_DOCS_CATEGORY &&
			!isDriveCategoryId(category.id),
	)
	const suggested =
		reasons.includes('rule=possible-device') &&
		options.find(c => c.id === 'utilities')
	const [selected, setSelected] = useState(
		suggested ? suggested.id : app.category,
	)
	if (!reasons.length || driveCategoryFor(app)) return null
	const manual = reasons.includes('user=category')
	const message = manual
		? 'Your manual choice takes priority over automatic detection.'
		: suggested
			? 'Suggested category: ' +
				suggested.label +
				'. Confirm only if this is a device utility.'
			: app.category === 'other'
				? 'Not enough evidence for an automatic category.'
				: reasons.includes('rule=product-component')
					? 'Inherited from an application with matching product metadata.'
					: reasons.includes('rule=device-utility')
						? 'Multiple device signals agree. A manufacturer alone is insufficient.'
						: 'Automatically assigned using the evidence above.'
	return (
		<details className="mt-3 min-w-0 border-t border-(--border-neutral) pt-2 text-sm text-(--text-secondary)">
			<summary className="cursor-pointer rounded-sm text-(--text-primary)">
				Classification
			</summary>
			<p className="mt-2 wrap-anywhere">{message}</p>
			{onMove && options.some(c => c.id === app.category) && (
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<select
						aria-label="Move to category"
						value={selected}
						onChange={event => setSelected(event.target.value)}
						className="min-h-11 max-w-full min-w-0 flex-1 truncate rounded-lg border border-(--border-neutral) bg-(--surface-panel) px-2 text-(--text-primary)"
					>
						{options.map(c => (
							<option key={c.id} value={c.id}>
								{c.label}
							</option>
						))}
					</select>
					<button
						type="button"
						disabled={
							selected === app.category ||
							!options.some(c => c.id === selected)
						}
						onClick={() => onMove(app.id, selected)}
						className="min-h-11 rounded-lg bg-(--surface-raised) px-3 text-(--text-primary) transition-colors focus-visible:outline-(--accent-strong) enabled:hover:bg-(--utility-accent) disabled:opacity-50 motion-reduce:transition-none"
					>
						Apply
					</button>
				</div>
			)}
		</details>
	)
}
