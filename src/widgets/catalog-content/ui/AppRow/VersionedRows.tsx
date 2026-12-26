import { Fragment, useContext, useEffect, useId, useRef, useState } from 'react'
import { useProgressiveList } from '../../../../shared/hooks/useProgressiveList'
import { CatalogMore } from '../CatalogMore'
import { CollapsiblePanel } from '../../../../shared/ui/CollapsiblePanel'
import { CatalogRevealContext } from '../../model/catalogRevealContext'
import { VersionToggle } from './RowAction'
import type { VersionedRowsProps, VersionGroupProps } from './types'
import './versions.css'

export function VersionedRows({ groups, renderRow }: VersionedRowsProps) {
	const revealId = useContext(CatalogRevealContext)
	const index = revealId
		? groups.findIndex(
				group =>
					group.primary.id === revealId ||
					group.older.some(app => app.id === revealId),
			)
		: -1
	const page = useProgressiveList(groups, index)
	return (
		<>
			{page.visible.map(group => (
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
			))}
			<CatalogMore list={page} />
		</>
	)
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
	const page = useProgressiveList(
		older,
		revealId ? older.findIndex(app => app.id === revealId) : -1,
	)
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
			<div className="app-version-primary">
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
			</div>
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
							{page.visible.map(app => (
								<Fragment key={app.id}>
									{renderRow(app, null)}
								</Fragment>
							))}
							<CatalogMore list={page} />
						</div>
					</CollapsiblePanel>
				</div>
			)}
		</div>
	)
}
