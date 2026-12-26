import assert from 'node:assert/strict'

const folderKey = path =>
	path
		.trim()
		.replace(/[\\/]+$/, '')
		.replaceAll('/', '\\')
		.toLowerCase()

export function expectedVolumeBindings(settings, serialForFolder) {
	return Object.fromEntries(
		settings.includedPaths.map(folder => {
			const serial = serialForFolder(folder)?.toLowerCase()
			assert.match(serial ?? '', /^[0-9a-f]{8}$/)
			return [folderKey(folder), serial]
		}),
	)
}

export function assertScanSettingsMigration(before, after, volumes, expected) {
	const { volumeBindings, ...oldFields } = after
	assert.deepEqual(oldFields, before)
	assert.deepEqual(
		Object.keys(expected).sort(),
		before.includedPaths.map(folderKey).sort(),
	)
	for (const path of before.includedPaths) {
		const key = folderKey(path)
		assert.match(expected[key] ?? '', /^[0-9a-f]{8}$/)
		const matches = volumes.filter(
			volume =>
				folderKey(volume.folder) === key &&
				volume.mountedAt &&
				folderKey(volume.mountedAt) === key,
		)
		assert.equal(
			matches.length,
			1,
			'Expected exactly one tracked fixture volume',
		)
		assert.equal(matches[0].serial, expected[key])
	}
	assert.deepEqual(volumeBindings, expected)
}
