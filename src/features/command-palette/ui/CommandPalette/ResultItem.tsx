import { AppWindow, CornerDownLeft, Play } from 'lucide-react'
import type { ResultItemProps } from './types'

export function ResultItem({
	result,
	disabled,
	selected,
	onHover,
	onActivate,
}: ResultItemProps) {
	const scenario = result.kind === 'scenario' ? result.scenario : null
	const name = result.kind === 'app' ? result.app.name : result.scenario.name
	const icon = result.kind === 'app' ? result.app.iconBase64 : null
	const FallbackIcon = scenario ? Play : AppWindow
	return (
		<li
			id={`cp-option-${result.key}`}
			role="option"
			aria-selected={selected}
			aria-disabled={disabled || undefined}
			onMouseMove={onHover}
			onClick={disabled ? undefined : onActivate}
			className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${selected ? 'palette-result-selected' : 'text-slate-700 hover:bg-slate-500/10'}`}
		>
			<span className="grid size-7 shrink-0 place-items-center rounded-md bg-white/70 ring-1 ring-slate-200 ring-inset">
				{icon ? (
					<img src={icon} alt="" className="size-5 object-contain" />
				) : (
					<FallbackIcon
						size={15}
						className="text-slate-500"
						aria-hidden="true"
					/>
				)}
			</span>
			<span className="min-w-0 flex-1">
				<span className="block truncate" title={name}>
					{name}
				</span>
				{scenario && (
					<span className="block truncate text-xs opacity-85">
						{disabled
							? 'Scenario · another run in progress'
							: `Scenario · ${scenario.launchIdentities.length} launch · ${scenario.closeIdentities.length} close`}
					</span>
				)}
			</span>
			<CornerDownLeft
				size={14}
				className={`shrink-0 text-violet-100 ${selected && !disabled ? '' : 'invisible'}`}
				aria-hidden="true"
			/>
		</li>
	)
}
