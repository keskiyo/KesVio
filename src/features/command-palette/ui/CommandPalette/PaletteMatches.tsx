import { Search } from 'lucide-react'
import { useMemo, useRef, useState, type RefObject } from 'react'
import { useSearchIndex } from '../../../../entities/app'
import { MAX_RESULTS, paletteResults } from './data'
import { ResultItem } from './ResultItem'
import type { CommandPaletteProps, PaletteResult } from './types'
import { usePaletteIcons } from './usePaletteIcons'

interface PaletteMatchesProps extends Pick<
	CommandPaletteProps,
	| 'apps'
	| 'suggestions'
	| 'scenarioSearch'
	| 'iconHydration'
	| 'appLaunchStats'
> {
	inputRef: RefObject<HTMLInputElement>
	suspended: boolean
	onActivate(result: PaletteResult, elevated: boolean): void
}

export function PaletteMatches({
	apps,
	suggestions,
	appLaunchStats,
	scenarioSearch,
	iconHydration,
	inputRef,
	suspended,
	onActivate,
}: PaletteMatchesProps) {
	const listRef = useRef<HTMLUListElement>(null)
	const [query, setQuery] = useState('')
	const [selectedKey, setSelectedKey] = useState<string | null>(null)
	const search = useSearchIndex()
	const results = useMemo(() => {
		const term = query.trim()
		return paletteResults(
			term
				? search.rankAppsByQueryTop(
						apps,
						term,
						MAX_RESULTS,
						appLaunchStats,
					)
				: suggestions.slice(0, MAX_RESULTS),
			term,
			scenarioSearch,
		)
	}, [apps, query, scenarioSearch, search, suggestions, appLaunchStats])
	const index = Math.max(
		0,
		results.findIndex(result => result.key === selectedKey),
	)
	const selected = results[index]
	const includesScenarios = Boolean(scenarioSearch?.scenarios.length)

	usePaletteIcons(suspended ? undefined : iconHydration, results)

	function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
		if (
			event.nativeEvent.isComposing ||
			event.shiftKey ||
			event.altKey ||
			event.metaKey
		)
			return
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault()
			if (!results.length) return
			const delta = event.key === 'ArrowDown' ? 1 : -1
			const next = (index + delta + results.length) % results.length
			setSelectedKey(results[next].key)
			listRef.current?.children[next]?.scrollIntoView({
				block: 'nearest',
			})
		} else if (event.key === 'Enter') {
			event.preventDefault()
			if (selected && !event.repeat) onActivate(selected, event.ctrlKey)
		}
	}

	return (
		<>
			<div className="flex items-center gap-3 border-b border-slate-200 px-4 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-(--accent-strong)">
				<Search
					size={18}
					className="text-slate-500"
					aria-hidden="true"
				/>
				<input
					ref={inputRef}
					hidden={suspended}
					value={query}
					onChange={event => {
						setQuery(event.target.value)
						setSelectedKey(null)
						if (listRef.current) listRef.current.scrollTop = 0
					}}
					onKeyDown={onKeyDown}
					placeholder={
						includesScenarios
							? 'Search apps and scenarios…'
							: 'Search apps to launch…'
					}
					role="combobox"
					aria-expanded="true"
					aria-controls="command-palette-list"
					aria-activedescendant={
						selected ? `cp-option-${selected.key}` : undefined
					}
					aria-label="Quick launch search"
					className="h-13 w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-500"
				/>
				<kbd className="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[0.65rem] font-medium text-slate-500 sm:block">
					Esc
				</kbd>
			</div>
			<ul
				ref={listRef}
				id="command-palette-list"
				role="listbox"
				aria-label={
					includesScenarios
						? 'Applications and scenarios'
						: 'Applications'
				}
				className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
			>
				{results.length === 0 ? (
					<li className="px-3 py-6 text-center text-sm text-slate-500">
						No {includesScenarios ? 'apps or scenarios' : 'apps'}{' '}
						match “{query}”
					</li>
				) : (
					results.map(result => (
						<ResultItem
							key={result.key}
							result={result}
							disabled={
								result.kind === 'scenario' &&
								Boolean(scenarioSearch?.isScenarioRunning)
							}
							selected={result.key === selected?.key}
							onHover={() => setSelectedKey(result.key)}
							onActivate={() => onActivate(result, false)}
						/>
					))
				)}
			</ul>
		</>
	)
}
