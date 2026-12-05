import { lazy } from 'react'

export const preloadAppInfoDialog = () =>
	import('./ui/AppInfoDialog/AppInfoDialog')

export const AppInfoDialog = lazy(() =>
	preloadAppInfoDialog().then(module => ({ default: module.AppInfoDialog })),
)
export { useAppInfoDialog } from './model/useAppInfoDialog'
