import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppsClient, FolderSize } from '../../../entities/app'
import { formatBytes } from '../../../shared/lib/bytes'

type FolderSizeState =
	| { status: 'idle' }
	| { status: 'measuring' }
	| { status: 'done'; size: FolderSize }
	| { status: 'failed' }

export function folderSizeLabel(size: FolderSize): string {
	const files = `${size.files.toLocaleString('en-US')} ${size.files === 1 ? 'file' : 'files'}`
	const total = `${formatBytes(size.bytes)} in ${files}`
	return size.complete ? total : `At least ${total}`
}

export function useFolderSize(
	appId: string,
	appsClient: Pick<AppsClient, 'measureAppFolder'>,
	expectedIdentity?: string,
) {
	const [state, setState] = useState<FolderSizeState>({ status: 'idle' })
	const key = JSON.stringify([appId, expectedIdentity])
	const current = useRef({ key, version: 0 })
	const { measureAppFolder } = appsClient

	useEffect(() => {
		current.current = { key, version: current.current.version + 1 }
		setState({ status: 'idle' })
		return () => {
			current.current = { key: '', version: current.current.version + 1 }
		}
	}, [key])

	const measure = useCallback(async () => {
		if (!measureAppFolder || current.current.key !== key) return
		const requested = { key, version: current.current.version + 1 }
		current.current = requested
		setState({ status: 'measuring' })
		try {
			const size = await (expectedIdentity === undefined
				? measureAppFolder(appId)
				: measureAppFolder(appId, expectedIdentity))
			if (current.current === requested)
				setState({ status: 'done', size })
		} catch {
			if (current.current === requested) setState({ status: 'failed' })
		}
	}, [appId, key, expectedIdentity, measureAppFolder])

	const label =
		state.status === 'done'
			? folderSizeLabel(state.size)
			: state.status === 'failed'
				? 'Could not measure the folder.'
				: null

	return {
		available: Boolean(measureAppFolder),
		measuring: state.status === 'measuring',
		label,
		measure,
	}
}
