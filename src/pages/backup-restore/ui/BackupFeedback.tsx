import type { BackupFeedback as Feedback } from '../types'

export function BackupFeedback({
	feedback,
}: {
	feedback?: Feedback | undefined
}) {
	return (
		<>
			{feedback?.message && (
				<p
					role="status"
					className="mt-3 rounded-xl border border-(--category-green)/35 bg-(--category-green)/8 px-3 py-2 text-sm text-(--category-green)"
				>
					{feedback.message}
				</p>
			)}
			{feedback?.warning && (
				<p
					role="alert"
					className="mt-3 rounded-xl border border-(--category-orange)/40 bg-(--surface-inset) px-3 py-2 text-sm wrap-anywhere text-(--text-primary)"
				>
					{feedback.warning}
				</p>
			)}
			{feedback?.error && (
				<p
					role="alert"
					className="mt-3 rounded-xl border border-(--category-red)/40 bg-(--category-red)/8 px-3 py-2 text-sm wrap-anywhere text-(--category-red)"
				>
					{feedback.error}
				</p>
			)}
		</>
	)
}
