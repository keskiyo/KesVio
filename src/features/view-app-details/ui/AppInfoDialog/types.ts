import type { LucideIcon } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import type { AppDetails, AppInfo, AppsClient } from '../../../../entities/app'
import type { CategoryDefinition } from '../../../../entities/category'

export interface AppInfoDialogProps {
	onMove?(id: string, category: string): void
	app: AppInfo
	categories: CategoryDefinition[]
	appsClient: Pick<AppsClient, 'getAppDetails' | 'measureAppFolder'>
	onClose(): void
}

export interface AdditionalInformationProps {
	details: AppDetails | null
	isLoading: boolean
	hasKnownPackageInstallLocation: boolean
	hasPackageLaunchTarget: boolean
}

export interface AppIdentityHeaderProps {
	app: AppInfo
	categories: CategoryDefinition[]
	details: AppDetails | null
	closeRef: RefObject<HTMLButtonElement>
	onClose(): void
}

export interface AppInformationCardsProps {
	onMove?: AppInfoDialogProps['onMove']
	app: AppInfo
	categories: CategoryDefinition[]
	details: AppDetails | null
	isLoading: boolean
}

export interface DetailRowsProps {
	rows: [string, string][]
}

export interface DialogActionsProps {
	message: string | null
	onCopyReport(): Promise<void>
	folder: {
		offered: boolean
		measuring: boolean
		label: string | null
		onMeasure(): Promise<void>
	}
}

export interface InfoCardProps {
	icon: LucideIcon
	title: string
	children: ReactNode
}
