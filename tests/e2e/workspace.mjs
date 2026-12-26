import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	lstatSync,
	readdirSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, resolve } from 'node:path'

const repoRoot = resolve(import.meta.dirname, '..', '..')

export const defaults = {
	application: join(repoRoot, 'src-tauri', 'target', 'release', 'app.exe'),
	nativeDriver: join(
		repoRoot,
		'src-tauri',
		'target',
		'e2e',
		'msedgedriver.exe',
	),
}

export const alphaFixtureFolder = 'Alpha ' + 'LongPortableAppName'.repeat(5)

const FIXTURES = [
	[alphaFixtureFolder, 'app.exe', 'notepad.exe'],
	['Beta', 'Beta.exe', 'charmap.exe'],
]

export function otherKesVioProcesses() {
	const output = execFileSync(
		'powershell',
		[
			'-NoProfile',
			'-Command',
			"Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -in @('KesVio','app') -and $_.Path } | ForEach-Object { $_.Path }",
		],
		{ encoding: 'utf8' },
	)
	return output
		.split(/\r?\n/)
		.map(line => line.trim())
		.filter(Boolean)
}

export function prepareWorkspace(application, { seedSchema = 11 } = {}) {
	const parent = join(tmpdir(), 'kesvio-e2e')
	mkdirSync(parent, { recursive: true })
	const root = mkdtempSync(join(parent, 'fixture-'))
	const appDirectory = join(root, 'App')
	const dataDirectory = join(appDirectory, 'KesVioData', 'data')
	const fixtureDirectory = join(root, 'Fixtures', 'Portable')
	mkdirSync(appDirectory, { recursive: true })
	mkdirSync(dataDirectory, { recursive: true })
	mkdirSync(join(root, 'LocalAppData'), { recursive: true })
	const executable = join(appDirectory, basename(application))
	copyFileSync(application, executable)
	for (const [folder, name, source] of FIXTURES) {
		const target = join(fixtureDirectory, folder)
		mkdirSync(target, { recursive: true })
		copyFileSync(
			join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', source),
			join(target, name),
		)
	}
	writeFileSync(
		join(dataDirectory, 'scan-settings.json'),
		JSON.stringify({
			autoScanFixedDrives: false,
			includedPaths: [fixtureDirectory],
			excludedPaths: [],
			catalogTargetAvailabilityV1: true,
			catalogPortableFingerprintV1: true,
		}),
	)
	writeFileSync(
		join(dataDirectory, 'apps-cache.json'),
		JSON.stringify({
			schemaVersion: seedSchema,
			generation: 0,
			apps: [],
		}),
	)
	return {
		root,
		executable,
		environment: {
			KESVIO_TEST_WORKSPACE: root,
			WEBVIEW2_USER_DATA_FOLDER: join(root, 'WebView2'),
			LOCALAPPDATA: join(root, 'LocalAppData'),
		},
	}
}

export function folderStamp(path) {
	if (!existsSync(path)) return 'absent'
	const digest = createHash('sha256')
	let entries = 0
	const visit = directory => {
		for (const entry of readdirSync(directory, {
			withFileTypes: true,
		}).sort((a, b) => a.name.localeCompare(b.name))) {
			const full = join(directory, entry.name)
			const metadata = lstatSync(full)
			entries++
			digest.update(
				JSON.stringify([
					relative(path, full),
					metadata.mode,
					metadata.size,
					metadata.mtimeMs,
				]),
			)
			if (entry.isDirectory()) visit(full)
		}
	}
	visit(path)
	return entries ? digest.digest('hex') : '0'
}

export function protectedFolders() {
	return [
		join(process.env.APPDATA ?? '', 'keskiyo.kesvio'),
		join(process.env.LOCALAPPDATA ?? '', 'keskiyo.kesvio'),
		join(process.env.LOCALAPPDATA ?? '', 'KesVio'),
	]
}
