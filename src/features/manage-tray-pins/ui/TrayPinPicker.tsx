import { Pin } from 'lucide-react'
import { useState, type RefObject } from 'react'
import {
	appIdentity,
	type AppInfo,
	useSearchIndex,
} from '../../../entities/app'
import type { Scenario } from '../../../entities/scenario'
import {
	MAX_TRAY_PINS,
	trayPinKey,
	type TrayPin,
} from '../../../entities/system'

interface TrayPinPickerProps {
	inputRef: RefObject<HTMLInputElement>
	apps: AppInfo[]
	scenarios: Scenario[]
	draft: TrayPin[]
	onAdd(pin: TrayPin): void
}

export function TrayPinPicker({
	inputRef,
	apps,
	scenarios,
	draft,
	onAdd,
}: TrayPinPickerProps) {
	const [query, setQuery] = useState('')
	const search = useSearchIndex()
	const term = query.trim()
	const matchApps: TrayPin[] = term
		? search.rankAppsByQueryTop(apps, term, 8).map(app => ({
				kind: 'app',
				identity: appIdentity(app),
				label: app.name,
			}))
		: []
	const matchingScenarios: TrayPin[] = scenarios
		.filter(
			scenario =>
				!term ||
				scenario.name
					.toLocaleLowerCase()
					.includes(term.toLocaleLowerCase()),
		)
		.slice(0, 5)
		.map(scenario => ({
			kind: 'scenario',
			identity: scenario.id,
			label: scenario.name,
		}))
	const taken = new Set(draft.map(trayPinKey))
	const available = [...matchingScenarios, ...matchApps].filter(pin => {
		const key = trayPinKey(pin)
		if (taken.has(key)) return false
		taken.add(key)
		return true
	})

	return (
		<>
			<input
				ref={inputRef}
				type="search"
				aria-label="Find an app or scenario to pin"
				placeholder="Find an app or scenario…"
				value={query}
				onChange={event => setQuery(event.target.value)}
				className="mt-3 w-full rounded-xl border border-(--border-neutral) bg-(--surface-inset) px-3 py-2 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-(--accent-strong)"
			/>
			{term && available.length === 0 && (
				<p className="mt-2 text-sm text-(--text-muted)">
					No additional matches.
				</p>
			)}
			<ul aria-label="Available actions" className="mt-2 space-y-1">
				{available.map(pin => (
					<li key={trayPinKey(pin)}>
						<button
							type="button"
							disabled={draft.length >= MAX_TRAY_PINS}
							onClick={() => onAdd(pin)}
							className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-(--surface-raised) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent-strong) disabled:opacity-50"
						>
							<Pin
								size={14}
								className="shrink-0"
								aria-hidden="true"
							/>
							<span className="min-w-0 flex-1 wrap-anywhere">
								{pin.label}
							</span>
							<span className="shrink-0 text-xs text-(--text-muted)">
								{pin.kind === 'app' ? 'App' : 'Scenario'}
							</span>
						</button>
					</li>
				))}
			</ul>
		</>
	)
}
