import {
	type AppCategory,
	type CategoryDefinition,
	driveCategoryFor,
	isDriveCategory,
	isDefaultDriveLabel,
	stableCustomCategoryAccent,
} from '../../entities/category'
import type { AppInfo } from '../../entities/app'
import type { LegacyCanonicalPreferences } from './preferences'

interface DriveCategories {
	categories: CategoryDefinition[]
	categoryOrder: AppCategory[]
	collapsedCategories: AppCategory[]
	categoryOverrides: Record<string, AppCategory>
	categoryOverrideIdentities: Record<string, AppCategory>
	legacyCanonicalPreferences?: LegacyCanonicalPreferences
}

function replaceCategoryReferences(
	record: Record<string, AppCategory>,
	rekeys: Map<AppCategory, AppCategory>,
	removed: Set<AppCategory>,
): Record<string, AppCategory> {
	return Object.fromEntries(
		Object.entries(record)
			.filter(([, category]) => !removed.has(category))
			.map(([key, category]) => [key, rekeys.get(category) ?? category]),
	)
}

function uniqueDriveLabel(
	label: string,
	categories: CategoryDefinition[],
	except?: AppCategory,
): string {
	const labels = new Set(
		categories
			.filter(category => category.id !== except)
			.map(category => category.label.toLocaleLowerCase()),
	)
	let next = label
	for (let suffix = 2; labels.has(next.toLocaleLowerCase()); suffix++)
		next = label + ' (' + suffix + ')'
	return next
}

export function reconcileDriveCategories(
	current: DriveCategories,
	apps: AppInfo[],
	removeMissing = true,
): DriveCategories | null {
	let categories = current.categories
	let categoryOrder = current.categoryOrder
	const rekeys = new Map<AppCategory, AppCategory>()
	const added: CategoryDefinition[] = []
	const drives = new Map(
		apps.flatMap(app => {
			const drive = driveCategoryFor(app)
			return drive ? [[drive.id, drive] as const] : []
		}),
	)
	const present = new Set(drives.keys())
	const letterCounts = new Map<AppCategory, number>()
	for (const drive of drives.values())
		letterCounts.set(
			drive.letterId,
			(letterCounts.get(drive.letterId) ?? 0) + 1,
		)
	for (const [letterId, count] of letterCounts)
		if (count > 1) present.add(letterId)
	const removed = new Set(
		categories
			.filter(
				category =>
					removeMissing &&
					isDriveCategory(category) &&
					isDefaultDriveLabel(category.label) &&
					!present.has(category.id) &&
					!letterCounts.has(category.id),
			)
			.map(category => category.id),
	)
	categories = categories.filter(category => !removed.has(category.id))
	categoryOrder = categoryOrder.filter(category => !removed.has(category))
	let changed = removed.size > 0
	for (const drive of drives.values()) {
		const existing = categories.find(category => category.id === drive.id)
		if (existing) {
			const label = uniqueDriveLabel(
				drive.label,
				[...categories, ...added],
				existing.id,
			)
			if (
				isDefaultDriveLabel(existing.label) &&
				existing.label !== label
			) {
				categories = categories.map(category =>
					category === existing ? { ...category, label } : category,
				)
				changed = true
			}
			continue
		}
		const legacy =
			drive.id === drive.letterId ||
			letterCounts.get(drive.letterId) !== 1
				? undefined
				: categories.find(category => category.id === drive.letterId)
		if (legacy) {
			categories = categories.map(category =>
				category === legacy
					? {
							...category,
							id: drive.id,
							label: isDefaultDriveLabel(category.label)
								? uniqueDriveLabel(
										drive.label,
										[...categories, ...added],
										legacy.id,
									)
								: category.label,
						}
					: category,
			)
			rekeys.set(legacy.id, drive.id)
			changed = true
			continue
		}
		added.push({
			id: drive.id,
			label: uniqueDriveLabel(drive.label, [...categories, ...added]),
			builtIn: false,
			accent: stableCustomCategoryAccent(drive.id),
		})
	}
	if (!changed && added.length === 0) return null
	return {
		categories: [...categories, ...added],
		categoryOrder: [
			...added.map(category => category.id),
			...categoryOrder.map(id => rekeys.get(id) ?? id),
		],
		collapsedCategories: current.collapsedCategories
			.filter(id => !removed.has(id))
			.map(id => rekeys.get(id) ?? id),
		categoryOverrides: replaceCategoryReferences(
			current.categoryOverrides,
			rekeys,
			removed,
		),
		categoryOverrideIdentities: replaceCategoryReferences(
			current.categoryOverrideIdentities,
			rekeys,
			removed,
		),
		...(current.legacyCanonicalPreferences
			? {
					legacyCanonicalPreferences: {
						...current.legacyCanonicalPreferences,
						categoryOverrides: replaceCategoryReferences(
							current.legacyCanonicalPreferences
								.categoryOverrides,
							rekeys,
							removed,
						),
					},
				}
			: {}),
	}
}
