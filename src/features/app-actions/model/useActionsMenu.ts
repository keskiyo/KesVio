import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type KeyboardEvent as ReactKeyboardEvent,
	type RefObject,
} from 'react'
import {
	floatingMenuPosition,
	floatingSubmenuPosition,
	requiredMenuScroll,
} from '../../../shared/lib/positioning'
import { topmostModal } from '../../../shared/lib/modalLayering'

const MENU_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End'])

interface Options {
	anchorRef: RefObject<HTMLButtonElement | null>
	onClose(): void
	showCategories: boolean
	branchExpanded: boolean
}

export function useActionsMenu({
	anchorRef,
	onClose,
	showCategories,
	branchExpanded,
}: Options) {
	const [position, setPosition] = useState({ left: 12, top: 48 })
	const [categoryPosition, setCategoryPosition] = useState({
		left: 12,
		top: 48,
	})
	const menuRef = useRef<HTMLDivElement>(null)
	const categoryMenuRef = useRef<HTMLDivElement>(null)
	const adjustedHeightRef = useRef(0)

	useLayoutEffect(() => {
		function placeMenu() {
			const anchor = anchorRef.current?.getBoundingClientRect()
			const menu = menuRef.current?.getBoundingClientRect()
			if (!anchor || !menu || (menu.width === 0 && menu.height === 0))
				return
			const nextPosition = floatingMenuPosition(
				anchor,
				menu.width,
				menu.height,
				window.innerWidth,
				window.innerHeight,
			)
			setPosition(nextPosition)
			const categoryMenu =
				categoryMenuRef.current?.getBoundingClientRect()
			if (
				showCategories &&
				categoryMenu &&
				(categoryMenu.width !== 0 || categoryMenu.height !== 0)
			)
				setCategoryPosition(
					floatingSubmenuPosition(
						{
							left: nextPosition.left,
							right: nextPosition.left + menu.width,
							top: nextPosition.top,
							bottom: nextPosition.top + menu.height,
						},
						categoryMenu.width,
						categoryMenu.height,
						window.innerWidth,
						window.innerHeight,
					),
				)
			const menuHeight = Math.round(menu.height)
			const scrollAmount = requiredMenuScroll(
				anchor.bottom,
				menu.height,
				window.innerHeight,
			)
			const catalog = document.getElementById('catalog-scroll')
			const remaining = catalog
				? Math.max(
						0,
						catalog.scrollHeight -
							catalog.clientHeight -
							catalog.scrollTop,
					)
				: 0
			if (
				catalog &&
				!anchorRef.current?.closest(
					'[role="dialog"], [role="alertdialog"]',
				) &&
				scrollAmount > 0 &&
				remaining > 0 &&
				adjustedHeightRef.current !== menuHeight
			) {
				adjustedHeightRef.current = menuHeight
				catalog.scrollBy({
					top: Math.min(scrollAmount, remaining),
					behavior: window.matchMedia?.(
						'(prefers-reduced-motion: reduce)',
					).matches
						? 'instant'
						: 'smooth',
				})
			}
		}
		placeMenu()
		const observer =
			typeof ResizeObserver === 'undefined'
				? null
				: new ResizeObserver(placeMenu)
		if (menuRef.current) observer?.observe(menuRef.current)
		if (categoryMenuRef.current) observer?.observe(categoryMenuRef.current)
		window.addEventListener('resize', placeMenu)
		window.addEventListener('scroll', placeMenu, true)
		return () => {
			observer?.disconnect()
			window.removeEventListener('resize', placeMenu)
			window.removeEventListener('scroll', placeMenu, true)
		}
	}, [anchorRef, showCategories, branchExpanded])

	useEffect(() => {
		function keydown(event: KeyboardEvent) {
			if (event.key !== 'Escape') return
			const modal = topmostModal()
			if (modal && !modal.contains(anchorRef.current)) return
			event.preventDefault()
			event.stopImmediatePropagation()
			onClose()
		}
		function pointerdown(event: PointerEvent) {
			const target = event.target as Node
			if (menuRef.current?.contains(target)) return
			if (categoryMenuRef.current?.contains(target)) return
			if (anchorRef.current?.contains(target)) return
			onClose()
		}
		document.addEventListener('keydown', keydown, true)
		document.addEventListener('pointerdown', pointerdown)
		return () => {
			document.removeEventListener('keydown', keydown, true)
			document.removeEventListener('pointerdown', pointerdown)
		}
	}, [onClose, anchorRef])

	useEffect(() => {
		const first = menuRef.current?.querySelector<HTMLElement>(
			'[role="menuitem"]:not([disabled])',
		)
		first?.focus()
	}, [])

	function onMenuKeyDown(event: ReactKeyboardEvent) {
		if (!MENU_KEYS.has(event.key)) return
		const menuItems = Array.from(
			menuRef.current?.querySelectorAll<HTMLElement>(
				'[role="menuitem"]:not([disabled])',
			) ?? [],
		)
		const categoryItems = Array.from(
			categoryMenuRef.current?.querySelectorAll<HTMLElement>(
				'[role="menuitem"]:not([disabled])',
			) ?? [],
		).filter(item => item.closest('[inert]') === null)
		const items = categoryItems.length
			? [menuItems[0]!, ...categoryItems, ...menuItems.slice(1)]
			: menuItems
		if (items.length === 0) return
		event.preventDefault()
		if (event.key === 'Home' || event.key === 'End') {
			items[event.key === 'Home' ? 0 : items.length - 1].focus()
			return
		}
		const current = items.indexOf(document.activeElement as HTMLElement)
		const delta = event.key === 'ArrowDown' ? 1 : -1
		const next = (current + delta + items.length) % items.length
		items[next].focus()
	}

	return {
		menuRef,
		categoryMenuRef,
		position,
		categoryPosition,
		onMenuKeyDown,
	}
}
