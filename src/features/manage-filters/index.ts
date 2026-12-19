import { lazy } from 'react'

export const SavedFilterDialog = lazy(() =>
	import('./ui/SavedFilterDialog/SavedFilterDialog').then(module => ({
		default: module.SavedFilterDialog,
	})),
)
export { SavedFilters } from './ui/SavedFilters'
export type {
	SavedFilterDialogProps,
	SaveFilterResult,
} from './ui/SavedFilterDialog/types'
