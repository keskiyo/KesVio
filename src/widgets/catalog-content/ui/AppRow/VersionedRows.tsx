import { Fragment, useContext, useEffect, useState } from 'react'
import { CollapsiblePanel } from '../../../../shared/ui/CollapsiblePanel'
import { CatalogRevealContext } from '../../model/catalogRevealContext'
import { VersionToggle } from './RowAction'
import type { VersionedRowsProps } from './types'

export function VersionedRows({ groups, renderRow }: VersionedRowsProps) {
	const [expanded, setExpanded] = useState<string[]>([])
	const revealId = useContext(CatalogRevealContext)
	const revealGroup = revealId
		? groups.find(({ older }) => older.some(app => app.id === revealId))
				?.primary.id
		: undefined
	useEffect(() => {
		if (revealGroup)
			setExpanded(open =>
				open.includes(revealGroup) ? open : [...open, revealGroup],
			)
	}, [revealGroup])
	const toggle = (id: string) =>
		setExpanded(open =>
			open.includes(id)
				? open.filter(entry => entry !== id)
				: [...open, id],
		)
	return groups.map(({ primary, older }) => {
		const open = expanded.includes(primary.id)
		return (
			<Fragment key={primary.id}>
				{renderRow(
					primary,
					older.length > 0 && (
						<VersionToggle
							appName={primary.name}
							olderCount={older.length}
							expanded={open}
							onToggle={() => toggle(primary.id)}
						/>
					),
				)}
				{older.map(app => (
					<CollapsiblePanel key={app.id} open={open}>
						{renderRow(app, null)}
					</CollapsiblePanel>
				))}
			</Fragment>
		)
	})
}
