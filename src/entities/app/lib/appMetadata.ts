import type { AppVisibilityReason } from '../model/app.types'

export const SOURCE_LABELS = {
	registry: 'Registry',
	start_menu: 'Start Menu',
	start_apps: 'Windows Start Apps',
	msix: 'Microsoft Store / MSIX',
	steam: 'Steam',
	portable: 'Portable executable',
} as const

const TARGET_AVAILABILITY_LABELS: Record<string, string> = {
	'target.present': 'Verified on disk',
	'target.missing': 'Reported missing',
	'target.unverifiable.unmounted_volume':
		'Not checked — the drive is not mounted',
	'target.unverifiable.network': 'Not checked — network location',
	'target.unverifiable.access_denied': 'Not checked — access denied',
	'target.unverifiable.io_error': 'Not checked — the check failed',
	'target.unverifiable.relative_path':
		'Not checked — no base to resolve against',
	'target.not_applicable.aumid': 'Not a file — launched by package identity',
	'target.not_applicable.steam_uri': 'Not a file — launched through Steam',
	'target.not_applicable.protocol':
		'Not a file — launched through a protocol',
	'target.not_applicable.shell_location':
		'Not a file — a Windows shell location',
}

export function targetAvailabilityLabel(reason: string | null | undefined) {
	if (!reason) return null
	return TARGET_AVAILABILITY_LABELS[reason] ?? 'Unknown'
}

export function classificationReasonsLabel(
	reasons: AppVisibilityReason[] | undefined,
) {
	if (!reasons?.length) return null
	return reasons.map(reason => VISIBILITY_REASON_LABELS[reason]).join(', ')
}

export function visibilityReasonLabel(reason: AppVisibilityReason): string {
	return VISIBILITY_REASON_LABELS[reason]
}

const VISIBILITY_REASON_LABELS = {
	start_menu_registration: 'Start Menu registration',
	windows_app_registration: 'Windows app registration',
	steam_registration: 'Steam registration',
	portable_candidate: 'Portable candidate',
	product_metadata: 'Product metadata',
	registered_product: 'Registered product',
	executable_product_match: 'Executable matches product',
	runtime_directory: 'Runtime directory',
	product_component: 'Product component',
	documentation_shortcut: 'Documentation shortcut',
	installer: 'Installer',
	maintenance_executable: 'Maintenance executable',
	framework_package: 'Framework package',
	shell_location_shortcut: 'Shell location shortcut',
	sdk_sample: 'SDK sample',
	command_environment: 'Command environment',
	console_application: 'Console application',
	insufficient_launch_evidence: 'Insufficient launch evidence',
	unknown: 'Unknown',
} as const

export function displayVersion(version: string): string {
	return (
		version.replace(/^\s*v(?:ersion)?[\s.:]*(?=\d)/i, '').trim() || version
	)
}
