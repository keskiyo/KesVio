import { SEARCH_INTENT } from '../../../../../shared/lib/searchIntent'
import { useCallback, useEffect, useState } from 'react'
import type { GlobalShortcutBinding } from '../../../../../entities/system'
import { readCapture } from './binding'
import { DEFAULT_BINDING } from './data'
import { formatBinding } from './format'
import type { CaptureProblem, CaptureResult } from './types'

export function useShortcutRecorder(
	current: string | undefined,
	onSave: (binding: GlobalShortcutBinding) => Promise<void>,
) {
	const [recording, setRecording] = useState(false)
	const [picking, setPicking] = useState(false)
	const [interrupted, setInterrupted] = useState(false)
	const [held, setHeld] = useState('')
	const [problem, setProblem] = useState<CaptureProblem | null>(null)
	const [candidate, setCandidate] = useState<GlobalShortcutBinding | null>(
		null,
	)
	const [attempt, setAttempt] = useState<GlobalShortcutBinding | null>(null)

	const review = useCallback(
		(result: CaptureResult) => {
			if (result.kind === 'cancel') stop()
			else if (result.kind === 'binding' || result.kind === 'reset') {
				const binding =
					result.kind === 'reset' ? DEFAULT_BINDING : result.binding
				const label = formatBinding(binding, binding.key)
				if (label === current) {
					setProblem({ kind: 'active', label })
					return
				}
				stop()
				setCandidate(binding)
			} else if (result.kind !== 'hold' && result.kind !== 'pass')
				setProblem(result)
		},
		[current],
	)
	useEffect(() => {
		if (!recording) return
		function interrupt() {
			stop()
			setInterrupted(true)
		}
		function intercept(e: Event) {
			e.preventDefault()
			if (current) setProblem({ kind: 'active', label: current })
		}
		function blockBack(event: MouseEvent) {
			if (event.button === 3) {
				event.preventDefault()
				event.stopPropagation()
			}
		}
		function preview(event: KeyboardEvent) {
			setHeld(
				formatBinding({
					win: event.metaKey,
					ctrl: event.ctrlKey,
					alt: event.altKey,
					shift: event.shiftKey,
				}),
			)
		}
		function onKeyDown(event: KeyboardEvent) {
			if (
				picking &&
				!event.ctrlKey &&
				!event.altKey &&
				!event.metaKey &&
				event.key !== 'Escape'
			)
				return
			preview(event)
			const result = readCapture(event)
			if (result.kind === 'pass') return
			event.preventDefault()
			event.stopPropagation()
			review(result)
		}
		window.addEventListener('keydown', onKeyDown, { capture: true })
		window.addEventListener('keyup', preview, true)
		window.addEventListener('blur', interrupt)
		window.addEventListener(SEARCH_INTENT, intercept)
		window.addEventListener('mouseup', blockBack, true)
		return () => {
			window.removeEventListener('blur', interrupt)
			window.removeEventListener(SEARCH_INTENT, intercept)
			window.removeEventListener('mouseup', blockBack, true)
			window.removeEventListener('keyup', preview, true)
			window.removeEventListener('keydown', onKeyDown, { capture: true })
		}
	}, [recording, current, picking, review])

	function start() {
		setInterrupted(false)
		setPicking(false)
		setHeld('')
		setRecording(true)
		setProblem(null)
	}

	function stop() {
		setRecording(false)
		setProblem(null)
	}

	function confirm() {
		if (!candidate) return
		setCandidate(null)
		setAttempt(candidate)
		void onSave(candidate)
	}

	function dismiss() {
		setCandidate(null)
	}

	return {
		interrupted,
		review,
		picking,
		togglePicker: () => {
			setPicking(!picking)
			setProblem(null)
			setHeld('')
		},
		preview: held ? held + '+…' : 'Press keys',
		recording,
		problem,
		candidate,
		attempt,
		start,
		stop,
		requestReset: () => {
			setInterrupted(false)
			setCandidate(DEFAULT_BINDING)
		},
		confirm,
		dismiss,
	}
}
