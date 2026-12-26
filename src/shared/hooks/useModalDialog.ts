import { useLayoutEffect, useRef, useEffect, type RefObject } from 'react'
import { restoreFocus } from '../lib/focus'
import { isTopmostModal } from '../lib/modalLayering'
import { useBodyScrollLock } from './useBodyScrollLock'
import { useFocusTrap } from './useFocusTrap'

interface ModalDialogOptions {
	ref: RefObject<HTMLElement | null>
	initialFocusRef?: RefObject<HTMLElement | null>
	restoreFocusTo?: RefObject<HTMLElement | null>
	onDismiss?: () => void
	dismissible?: boolean
}

export function useModalDialog({
	ref,
	initialFocusRef,
	restoreFocusTo,
	onDismiss,
	dismissible = true,
}: ModalDialogOptions) {
	useBodyScrollLock()
	useFocusTrap(ref)

	const restoreTarget = useRef<Element | null | undefined>(undefined)
	useLayoutEffect(() => {
		if (restoreTarget.current === undefined)
			restoreTarget.current =
				restoreFocusTo?.current ?? document.activeElement
		const target =
			initialFocusRef?.current ??
			ref.current?.querySelector<HTMLElement>('button')
		target?.focus()
	}, [initialFocusRef, ref, restoreFocusTo])
	useEffect(() => {
		const opener = restoreTarget.current ?? null
		return () => restoreFocus(opener)
	}, [])

	useEffect(() => {
		if (!onDismiss || !dismissible) return
		function onKeyDown(event: KeyboardEvent) {
			if (
				event.key !== 'Escape' ||
				event.isComposing ||
				event.defaultPrevented
			)
				return
			if (ref.current && !isTopmostModal(ref.current)) return
			event.preventDefault()
			onDismiss?.()
		}
		document.addEventListener('keydown', onKeyDown)
		return () => document.removeEventListener('keydown', onKeyDown)
	}, [dismissible, onDismiss, ref])
}
