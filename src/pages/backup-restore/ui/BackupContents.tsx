import { Check, ShieldCheck } from 'lucide-react'
import { BACKUP_CONTENTS } from '../data'

export function BackupContents() {
	return (
		<section
			aria-label="What a backup holds"
			className="rounded-2xl border border-(--border-neutral) bg-(--surface-panel) p-5"
		>
			<h2 className="flex items-center gap-4 font-medium text-(--text-primary)">
				<span className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--border-neutral) bg-(--surface-raised)">
					<ShieldCheck size={19} aria-hidden="true" />
				</span>
				What a backup holds
			</h2>
			<ul className="mt-4 flex flex-wrap gap-2">
				{BACKUP_CONTENTS.map(item => (
					<li
						key={item}
						className="inline-flex items-center gap-1.5 rounded-lg border border-(--border-neutral) bg-(--surface-inset) px-2.5 py-1 text-xs font-medium text-(--text-primary)"
					>
						<Check size={13} aria-hidden="true" />
						{item}
					</li>
				))}
			</ul>
		</section>
	)
}
