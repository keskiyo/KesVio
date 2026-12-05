import { AppWindow } from 'lucide-react'
import { formatPreviewDate, previewDayLabel } from './data'
import { previewSubtitleOf } from './previewSubtitle'
import type { MorePreviewRowProps } from './types'

export function MorePreviewRow({
	entry,
	context = 'destination',
}: MorePreviewRowProps) {
	const { app } = entry
	const subtitle = previewSubtitleOf(app, context)
	const firstSeenDate =
		context === 'destination' ? formatPreviewDate(entry.firstSeenAt) : null
	const firstSeenLabel = firstSeenDate
		? `First seen in catalog ${firstSeenDate.display}`
		: undefined

	return (
		<li
			className={`flex min-w-0 items-center gap-3 py-2.5 ${context === 'publisher-group' ? 'px-3' : 'px-5'} ${context === 'destination' ? 'border-t border-(--shell-divider) first:border-t-0' : ''}`}
		>
			<span className="grid size-8 shrink-0 place-items-center">
				{app.iconBase64 ? (
					<img
						src={app.iconBase64}
						alt=""
						className="size-6 object-contain"
					/>
				) : (
					<AppWindow size={16} aria-hidden="true" />
				)}
			</span>
			<span className="min-w-0 flex-1">
				<span
					title={app.name}
					className="line-clamp-2 text-sm font-medium wrap-anywhere text-(--text-primary)"
				>
					{app.name}
				</span>
				{subtitle && (
					<span className="block truncate text-xs text-(--text-muted)">
						{subtitle}
					</span>
				)}
			</span>
			{firstSeenDate && (
				<time
					dateTime={firstSeenDate.iso}
					aria-label={firstSeenLabel}
					title={firstSeenLabel}
					className="ml-auto shrink-0 text-right text-xs whitespace-nowrap text-(--text-muted) tabular-nums"
				>
					{previewDayLabel(firstSeenDate.display)}
				</time>
			)}
		</li>
	)
}
