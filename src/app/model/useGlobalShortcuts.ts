import { useEffect } from 'react'
import { QUICK_LAUNCH_SHORTCUT_OWNER } from '../../features/command-palette'
import { SCENARIO_LAUNCHER_SHORTCUT_OWNER } from '../../features/manage-scenarios'
import { topmostModal } from '../../shared/lib/modalLayering'
import { isTypingTarget } from '../../shared/lib/typingTarget'

interface GlobalShortcuts {
	onBack?: () => void
	onToggleQuickLaunch: () => void
	onToggleScenarios: () => void
	onSearchFromShortcut: () => void
	onFocusSearch: () => void
	onUndo?: () => void
}

export function useGlobalShortcuts({
	onBack,
	onToggleQuickLaunch,
	onToggleScenarios,
	onSearchFromShortcut,
	onFocusSearch,
	onUndo,
}: GlobalShortcuts) {
	useEffect(() => {
		function mouseBack(event: MouseEvent) {
			if (
				event.button !== 3 ||
				event.defaultPrevented ||
				event.ctrlKey ||
				event.metaKey ||
				event.altKey ||
				event.shiftKey
			)
				return
			event.preventDefault()
			if (
				event.type === 'mouseup' &&
				!topmostModal() &&
				!isTypingTarget(event.target)
			)
				onBack?.()
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.defaultPrevented || event.isComposing) return
			const typing = isTypingTarget(event.target)
			const modal = topmostModal()
			const behindModal = (owner?: string) =>
				modal !== null &&
				(owner === undefined || modal.dataset.shortcut !== owner)
			if (event.altKey) {
				if (
					event.key === 'ArrowLeft' &&
					!event.ctrlKey &&
					!event.metaKey &&
					!event.shiftKey
				) {
					event.preventDefault()
					if (!typing && !behindModal() && !event.repeat) onBack?.()
				}
				return
			}
			const commandOrControl = event.ctrlKey !== event.metaKey
			const isUndoShortcut =
				commandOrControl &&
				!event.shiftKey &&
				!event.altKey &&
				(event.code === 'KeyZ' || event.key.toLowerCase() === 'z')
			if (isUndoShortcut) {
				if (typing || !onUndo || behindModal()) return
				event.preventDefault()
				event.stopPropagation()
				if (!event.repeat) onUndo()
				return
			}
			const pressedK =
				event.code === 'KeyK' || event.key.toLowerCase() === 'k'
			const isScenarioShortcut =
				commandOrControl && event.shiftKey && pressedK
			const isQuickLaunchShortcut =
				commandOrControl && !event.shiftKey && pressedK
			const isSearchShortcut =
				commandOrControl &&
				!event.shiftKey &&
				(event.code === 'KeyF' || event.key.toLowerCase() === 'f')
			const isPrintShortcut =
				commandOrControl &&
				(event.code === 'KeyP' || event.key.toLowerCase() === 'p')
			if (isPrintShortcut) {
				event.preventDefault()
				event.stopPropagation()
				return
			}
			if (isScenarioShortcut) {
				event.preventDefault()
				event.stopPropagation()
				if (
					!event.repeat &&
					!behindModal(SCENARIO_LAUNCHER_SHORTCUT_OWNER)
				)
					onToggleScenarios()
				return
			}
			if (isQuickLaunchShortcut) {
				event.preventDefault()
				event.stopPropagation()
				if (!event.repeat && !behindModal(QUICK_LAUNCH_SHORTCUT_OWNER))
					onToggleQuickLaunch()
				return
			}
			if (isSearchShortcut) {
				event.preventDefault()
				event.stopPropagation()
				if (!event.repeat && !behindModal()) onSearchFromShortcut()
				return
			}
			if (
				event.key === '/' &&
				!event.ctrlKey &&
				!event.metaKey &&
				!event.shiftKey &&
				!typing &&
				!behindModal()
			) {
				event.preventDefault()
				if (!event.repeat) onFocusSearch()
			}
		}
		document.addEventListener('keydown', onKeyDown, { capture: true })
		document.addEventListener('mouseup', mouseBack, true)
		document.addEventListener('auxclick', mouseBack, true)
		return () => {
			document.removeEventListener('mouseup', mouseBack, true)
			document.removeEventListener('auxclick', mouseBack, true)
			document.removeEventListener('keydown', onKeyDown, {
				capture: true,
			})
		}
	}, [
		onBack,
		onToggleQuickLaunch,
		onToggleScenarios,
		onSearchFromShortcut,
		onFocusSearch,
		onUndo,
	])
}
