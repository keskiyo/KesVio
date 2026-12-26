import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { win32 } from 'node:path'

const trustedBaselines = JSON.parse(
	readFileSync(new URL('./trusted-baselines.json', import.meta.url), 'utf8'),
)

export function assertTrustedBaseline(
	version,
	path,
	productVersion,
	actualHash,
	declaredHash,
) {
	assert.equal(win32.basename(path).toLowerCase(), 'kesvio.exe')
	assert.equal(productVersion, version)
	const pinned = trustedBaselines[version]?.executable
	assert.ok(pinned, 'Unsupported baseline version')
	if (version === '0.6.2')
		assert.equal(
			declaredHash?.toLowerCase(),
			pinned,
			'Explicit trusted 0.6.2 SHA256 required',
		)
	assert.equal(
		actualHash.toLowerCase(),
		pinned,
		'Baseline hash differs from published executable',
	)
}

export function childExited(child) {
	return (
		!child ||
		!child.pid ||
		child.exitCode !== null ||
		child.signalCode !== null
	)
}

export async function stopChild(child) {
	if (childExited(child)) return
	const done = once(child, 'exit', { signal: AbortSignal.timeout(10000) })
	child.kill()
	await done
	assert.ok(childExited(child), 'Isolated child process still running')
}
