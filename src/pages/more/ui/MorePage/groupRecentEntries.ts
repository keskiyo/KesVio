import { formatPreviewDate, previewDayLabel } from './data'
import type { MorePreviewItem } from './types'

interface PublisherRun {
	publisher: string | null
	items: MorePreviewItem[]
}

interface DateGroup {
	date: string | null
	label: string
	runs: PublisherRun[]
}

export function groupRecentEntries(
	entries: MorePreviewItem[],
	now = new Date(),
): DateGroup[] {
	const groups: DateGroup[] = []
	for (const entry of entries) {
		const date = formatPreviewDate(entry.firstSeenAt)?.display ?? null
		let group = groups.at(-1)
		if (!group || group.date !== date) {
			group = {
				date,
				label:
					date === null ? 'Date unknown' : previewDayLabel(date, now),
				runs: [],
			}
			groups.push(group)
		}
		const publisher = entry.app.publisher?.trim() || null
		let run = group.runs.at(-1)
		if (!run || run.publisher !== publisher) {
			run = { publisher, items: [] }
			group.runs.push(run)
		}
		run.items.push(entry)
	}
	return groups
}
