import { Fragment, useContext, useEffect, useId, useRef, useState } from 'react'
import { CollapsiblePanel } from '../../../../shared/ui/CollapsiblePanel'
import { CatalogRevealContext } from '../../model/catalogRevealContext'
import { VersionToggle } from './RowAction'
import type { VersionedRowsProps, VersionGroupProps } from './types'
import './versions.css'

export function VersionedRows({ groups, renderRow }: VersionedRowsProps) {
	const revealId = useContext(CatalogRevealContext)
	return groups.map(group => (
		<VersionGroup
			key={group.primary.id}
			group={group}
			revealId={
				revealId && group.older.some(app => app.id === revealId)
					? revealId
					: undefined
			}
			renderRow={renderRow}
		/>
	))
}

function VersionGroup({
	group: { primary, older },
	revealId,
	renderRow,
}: VersionGroupProps) {
	const panelId = useId()
	const branchRef = useRef<HTMLDivElement>(null)
	const [disclosure, setDisclosure] = useState<
		'closed' | 'open' | 'revealed'
	>(revealId ? 'revealed' : 'closed')
	const open = disclosure !== 'closed'
	useEffect(() => {
		if (revealId) setDisclosure('revealed')
	}, [revealId])

	function toggle(button: HTMLButtonElement) {
		if (open && branchRef.current?.contains(document.activeElement))
			button.focus({ preventScroll: true })
		setDisclosure(current => (current === 'closed' ? 'open' : 'closed'))
	}

	return (
		<div className="app-version-group">
			{renderRow(
				primary,
				older.length > 0 && (
					<VersionToggle
						appName={primary.name}
						olderCount={older.length}
						expanded={open}
						panelId={panelId}
						onToggle={toggle}
					/>
				),
			)}
			{older.length > 0 && (
				<div
					ref={branchRef}
					id={panelId}
					className="app-version-branch"
				>
					<CollapsiblePanel
						open={open}
						animated={disclosure !== 'revealed'}
					>
						<div className="app-version-children">
							{older.map(app => (
								<Fragment key={app.id}>
									{renderRow(app, null)}
								</Fragment>
							))}
						</div>
					</CollapsiblePanel>
				</div>
			)}
		</div>
	)
}
