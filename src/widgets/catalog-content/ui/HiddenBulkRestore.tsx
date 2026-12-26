import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type { AppInfo } from '../../../entities/app'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { countLabel } from '../../../shared/lib/countLabel'
import { restoreFocus } from '../../../shared/lib/focus'
import { RowAction } from './AppRow/RowAction'

const NAMES_SHOWN = 5

function hiddenNamesSummary(names: string[]): string {
	const shown = names.slice(0, NAMES_SHOWN).join(', ')
	const rest = names.length - NAMES_SHOWN
	return rest > 0 ? `${shown} and ${rest} more` : shown
}

const restoreLabel = (matches: boolean) =>
	matches ? 'Restore matches' : 'Restore all'
const restoreCount = (count: number, matches: boolean) =>
	matches
		? `Restore ${countLabel(count, 'matching app')}`
		: `Restore all ${countLabel(count, 'app')}`

export function HiddenBulkRestore({
	apps,
	matches,
	onRestore,
}: {
	apps: AppInfo[]
	matches: boolean
	onRestore(ids: string[]): void
}) {
	const [review, setReview] = useState<{
		apps: Pick<AppInfo, 'id' | 'name'>[]
		matches: boolean
	} | null>(null)
	const eligible = review ? new Set(apps.map(app => app.id)) : null
	const reviewed = review?.apps.filter(app => eligible?.has(app.id)) ?? []
	function close() {
		const heading = document.getElementById('hidden-title')
		setReview(null)
		setTimeout(() => {
			if (
				heading?.isConnected &&
				document.activeElement === document.body
			)
				restoreFocus(heading)
		}, 0)
	}
	return (
		<>
			{apps.length > 1 && (
				<RowAction
					icon={RotateCcw}
					compactLabel
					label={
						matches
							? `Restore matches (${apps.length})`
							: restoreLabel(false)
					}
					accessibleLabel={
						matches
							? `Restore matches (${apps.length}) to catalog`
							: `${restoreCount(apps.length, false)} to catalog`
					}
					onClick={() =>
						setReview({
							apps: apps.map(({ id, name }) => ({
								id,
								name,
							})),
							matches,
						})
					}
				/>
			)}
			{review && (
				<ConfirmDialog
					tone="calm"
					label={
						review.matches
							? 'Restore matching hidden apps'
							: 'Restore all hidden apps'
					}
					title={
						reviewed.length
							? `${restoreCount(reviewed.length, review.matches)}?`
							: 'No reviewed apps remain'
					}
					description={
						reviewed.length
							? 'Apps return to their categories. You can undo this.'
							: 'The reviewed apps are no longer in this list. Cancel to see the current list.'
					}
					confirmLabel={restoreLabel(review.matches)}
					confirmDisabled={!reviewed.length}
					confirmIcon={RotateCcw}
					closeLabel={
						review.matches
							? 'Close restoring matching hidden apps'
							: 'Close restoring all hidden apps'
					}
					onClose={close}
					onConfirm={() => {
						close()
						if (reviewed.length)
							onRestore(reviewed.map(app => app.id))
					}}
				>
					{reviewed.length > 0 && (
						<p className="text-sm break-words text-(--text-secondary)">
							{hiddenNamesSummary(reviewed.map(app => app.name))}
						</p>
					)}
				</ConfirmDialog>
			)}
		</>
	)
}
