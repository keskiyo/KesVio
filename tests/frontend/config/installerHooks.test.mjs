import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

it('keeps the released Windows profile and WebView origin across upgrades', () => {
	const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
	expect(config.identifier).toBe('keskiyo.kesvio')
	expect(config.app).not.toHaveProperty('appDirectoriesOverride')
	const [main] = config.app.windows
	expect(main).toBeDefined()
	expect(main).not.toHaveProperty('dataDirectory')
	expect(main.useHttpsScheme ?? false).toBe(false)
	expect(main.url ?? 'index.html').toBe('index.html')
})

const installerHooks = readFileSync(
	'src-tauri/nsis/autostart-shortcut.nsh',
	'utf8',
)

/**
 * Windows only lists an application under Settings → Apps → Startup once an entry for it exists.
 * The shortcut alone would list it switched *on*, which is not the installer's call to make; the
 * approval value alone would list nothing. Creating both — the shortcut plus a StartupApproved
 * payload whose first byte is 0x03 — is what puts KesVio on that page already switched off, ready
 * for the user to decide.
 */
describe('NSIS startup registration', () => {
	const install = installerHooks.slice(
		installerHooks.indexOf('!macro NSIS_HOOK_POSTINSTALL'),
		installerHooks.indexOf('!macro NSIS_HOOK_POSTUNINSTALL'),
	)

	it('creates the startup shortcut so Windows lists the application at all', () => {
		expect(install).toContain(
			'CreateShortcut "$SMSTARTUP\\${PRODUCTNAME}.lnk"',
		)
		expect(install).toContain('--autostart')
	})

	it('registers that shortcut as disabled rather than switching autostart on', () => {
		expect(installerHooks).toContain(
			'Explorer\\StartupApproved\\StartupFolder',
		)
		expect(install).toMatch(
			/WriteRegBin HKCU "\$\{KESVIO_STARTUP_APPROVED\}" "\$\{PRODUCTNAME\}\.lnk" "030{22}"/,
		)
		expect(install).not.toContain('"02')
	})

	it('leaves the shortcut and the user choice alone while updating', () => {
		const guard = install.indexOf('$UpdateMode <> 1')
		expect(guard).toBeGreaterThan(-1)
		expect(install.indexOf('CreateShortcut')).toBeGreaterThan(guard)
		expect(install.indexOf('WriteRegBin')).toBeGreaterThan(guard)
	})

	// A setup.exe run by hand over an existing copy is not an update, and by then the Settings
	// switch may have turned the entry on. Writing the disabled payload unconditionally reset that
	// choice on every manual reinstall.
	it('writes the disabled payload only when no approval value exists yet', () => {
		const probe = install.indexOf('Call KesVioReadStartupApproval')
		const gate = install.indexOf('$KesVioStartupApprovalExists = 0')
		const write = install.indexOf('WriteRegBin')
		expect(probe).toBeGreaterThan(-1)
		expect(gate).toBeGreaterThan(probe)
		expect(write).toBeGreaterThan(gate)
		expect(install).toContain('Push "${PRODUCTNAME}.lnk"')
	})

	it('finds the approval value by enumerating names, never by reading it as a string', () => {
		const reader = installerHooks.slice(
			installerHooks.indexOf('Function KesVioReadStartupApproval'),
			installerHooks.indexOf('FunctionEnd'),
		)
		expect(reader).toContain(
			'EnumRegValue $1 HKCU "${KESVIO_STARTUP_APPROVED}" $0',
		)
		expect(reader).not.toContain('ReadRegStr')
		expect(reader).not.toContain('${PRODUCTNAME}')
	})

	it('deletes the legacy Run value on every install, update included', () => {
		const guard = install.indexOf('$UpdateMode <> 1')
		expect(install.indexOf('CurrentVersion\\Run')).toBeLessThan(guard)
	})

	// The running program records its install directory under HKCU\Software\<publisher>\<product>.
	// Tauri's uninstall section has never heard of that key, so an uninstall left it behind — the
	// kind of remnant the Microsoft Store "uninstall cleanly" certification test looks for.
	it('removes the install-location key the running program writes', () => {
		const hookBody = installerHooks.slice(
			installerHooks.indexOf('!macro NSIS_HOOK_POSTUNINSTALL'),
		)

		expect(hookBody).toContain(
			'DeleteRegKey HKCU "Software\\${MANUFACTURER}\\${PRODUCTNAME}"',
		)
		expect(hookBody).toContain(
			'DeleteRegKey /ifempty HKCU "Software\\${MANUFACTURER}"',
		)
	})

	it('keeps the publisher key unless it is empty, so a sibling product survives', () => {
		const hookBody = installerHooks.slice(
			installerHooks.indexOf('!macro NSIS_HOOK_POSTUNINSTALL'),
		)
		const publisherKey = hookBody.match(
			/DeleteRegKey (\/ifempty )?HKCU "Software\\\$\{MANUFACTURER\}"/,
		)

		expect(publisherKey?.[1]).toBe('/ifempty ')
	})

	it('removes the shortcut and its approval on a normal uninstall only', () => {
		expect(installerHooks).toContain('NSIS_HOOK_POSTUNINSTALL')
		expect(installerHooks).toContain('$UpdateMode <> 1')
		expect(installerHooks).toContain(
			'Delete "$SMSTARTUP\\${PRODUCTNAME}.lnk"',
		)
		expect(installerHooks).toContain(
			'DeleteRegValue HKCU "${KESVIO_STARTUP_APPROVED}" "${PRODUCTNAME}.lnk"',
		)
	})

	// The reinstall page's default choice runs the old uninstaller with `_?=<dir>`; a user-started
	// uninstall never carries that parameter. Deleting the entry in the first case reset the
	// startup choice on every manual upgrade.
	it('keeps the entry when the installer itself runs the uninstaller', () => {
		const hookBody = installerHooks.slice(
			installerHooks.indexOf('!macro NSIS_HOOK_POSTUNINSTALL'),
		)
		const probe = hookBody.indexOf('${GetOptions} $CMDLINE "_?="')
		const guard = hookBody.indexOf('${If} ${Errors}')
		expect(probe).toBeGreaterThan(-1)
		expect(guard).toBeGreaterThan(probe)
		expect(hookBody.indexOf('Delete "$SMSTARTUP')).toBeGreaterThan(guard)
		expect(
			hookBody.indexOf(
				'DeleteRegValue HKCU "${KESVIO_STARTUP_APPROVED}"',
			),
		).toBeGreaterThan(guard)
		expect(
			hookBody.indexOf('DeleteRegKey HKCU "Software\\${MANUFACTURER}'),
		).toBeGreaterThan(hookBody.indexOf('${EndIf}'))
	})
})

describe('NSIS data-root cleanup', () => {
	it('keeps the absolute profile path when the data folder does not exist yet', () => {
		const check = installerHooks
			.split('!macro KesVioCheckProfile DIR')[1]
			.split('!macroend')[0]
		expect(check).toMatch(
			/GetFullPathName \$R0 "\${DIR}"\s+\${If} \$R0 == ""\s+StrCpy \$R0 "\${DIR}"/,
		)
		expect(installerHooks).toMatch(
			/\$\{If\} \$R3 == ""\s+MessageBox[^\n]+\s+Abort/,
		)
	})

	it('checks both profile roots before installing', () => {
		const pre = installerHooks
			.split('!macro NSIS_HOOK_PREINSTALL')[1]
			.split('!macroend')[0]
		expect(pre).toContain('KesVioCheckProfile "$LOCALAPPDATA\\${BUNDLEID}"')
		expect(pre).toContain('KesVioCheckProfile "$APPDATA\\${BUNDLEID}"')
	})
	const hookBody = installerHooks.slice(
		installerHooks.indexOf('!macro NSIS_HOOK_POSTUNINSTALL'),
	)
	it('records an update only for the current installation and clears the hint on fresh install', () => {
		expect(installerHooks).toMatch(
			/\$UpdateMode = 1\s+WriteRegStr HKCU [^\n]+"StorageUpgrade" "\$INSTDIR"\s+\$\{Else\}\s+DeleteRegValue HKCU [^\n]+"StorageUpgrade"/,
		)
	})
	it('preserves legacy recovery files and never recurses under the selected install path', () => {
		expect(hookBody).not.toContain('KesVioData')
		expect(hookBody).not.toMatch(/RMDir\s+\/r\s+"\$INSTDIR/i)
		expect(hookBody).toMatch(/\$INSTDIR != ""\s+RMDir "\$INSTDIR"/)
	})
	it('restricts recursive cleanup to current user logs outside updates', () => {
		const guard = hookBody.indexOf('$UpdateMode <> 1')
		expect(guard).toBeGreaterThan(-1)
		const paths = [...hookBody.matchAll(/RMDir \/r "([^"]+)"/gi)]
		expect(paths.map(([, path]) => path)).toEqual([
			'$LOCALAPPDATA\\${BUNDLEID}\\logs',
		])
		expect(paths[0].index).toBeGreaterThan(guard)
	})
})
