import { useLayoutEffect, useRef } from 'react'

export function useRecoveryFocus() {
	const triggerRef = useRef<HTMLButtonElement>(null)
	const headingRef = useRef<HTMLHeadingElement>(null)
	const returnFocus = useRef(false)

	useLayoutEffect(() => {
		if (!returnFocus.current) return
		returnFocus.current = false
		const trigger = triggerRef.current
		if (trigger?.isConnected && !trigger.disabled) trigger.focus()
		else headingRef.current?.focus()
	})

	function finish(action: () => void) {
		returnFocus.current = true
		action()
	}

	return { triggerRef, headingRef, finish }
}
