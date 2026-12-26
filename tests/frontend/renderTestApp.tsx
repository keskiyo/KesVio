import { render } from '@testing-library/react'
import { vi } from 'vitest'
import { App } from '../../src/app/App'
import { createAppStore } from '../../src/app/store/appStore'
import type { AppInfo, AppsClient } from '../../src/entities/app'
import type { SystemClient } from '../../src/entities/system'

export function app(
	value: Partial<AppInfo> &
		Pick<AppInfo, 'id' | 'name' | 'path' | 'category'>,
): AppInfo {
	return {
		iconBase64: null,
		launchKind: 'executable',
		sourceKind: 'registry',
		platformKind: null,
		description: null,
		version: null,
		publisher: null,
		installLocation: null,
		canUninstall: false,
		...value,
	}
}

export function renderTestApp(
	apps: AppInfo[],
	overrides: Partial<AppsClient> = {},
	systemOverrides: Partial<SystemClient> = {},
) {
	const client: AppsClient = {
		getApps: vi.fn().mockResolvedValue({ apps, hasCache: true }),
		refreshApps: vi.fn().mockResolvedValue({ apps, generation: 1 }),
		cancelScan: vi.fn().mockResolvedValue(undefined),
		launchApp: vi.fn().mockResolvedValue(undefined),
		closeApps: vi.fn().mockResolvedValue({
			closed: 0,
			notRunning: 0,
			unavailable: 0,
			failed: 0,
		}),
		onScanProgress: vi.fn().mockResolvedValue(() => undefined),
		getAppDetails: vi.fn().mockResolvedValue({
			fileSizeBytes: null,
			fileCreatedAt: null,
			fileModifiedAt: null,
			architecture: 'unknown',
			signature: 'unavailable',
			executableExists: null,
			installLocationExists: null,
		}),
		openAppFolder: vi.fn().mockResolvedValue(undefined),
		...overrides,
	}
	const systemClient: SystemClient = {
		getSettings: vi.fn().mockResolvedValue({
			version: '0.1.0',
			shortcut: { available: true, label: 'Win+Shift+Q', error: null },
			scanSettings: {
				autoScanFixedDrives: true,
				includedPaths: [],
				excludedPaths: [],
			},
			fixedDrives: ['C:\\'],
			hideToTrayOnClose: true,
			startupEntry: 'disabled',
		}),
		setScanSettings: vi.fn().mockImplementation(async s => s),
		setCloseBehavior: vi.fn().mockImplementation(async value => value),
		setGlobalShortcut: vi.fn().mockResolvedValue({
			available: true,
			label: 'Win+Shift+Q',
			error: null,
		}),
		setStartupEnabled: vi.fn().mockResolvedValue('disabled'),
		savePreferencesBackup: vi.fn().mockResolvedValue(true),
		exportDiagnosticsLog: vi.fn().mockResolvedValue(true),
		previewDiagnosticsLog: vi
			.fn()
			.mockResolvedValue('<diagnostics redacted="true" />'),
		pickFolder: vi.fn().mockResolvedValue(null),
		openTelegram: vi.fn().mockResolvedValue(undefined),
		openGithub: vi.fn().mockResolvedValue(undefined),
		openAppsSettings: vi.fn().mockResolvedValue(undefined),
		...systemOverrides,
	}
	const store = createAppStore(client, localStorage)
	render(
		<App store={store} systemClient={systemClient} appsClient={client} />,
	)
	return { client, store }
}

export function prepareKeyboardTest() {
	localStorage.clear()
	document.body.style.overflow = ''
	Object.defineProperty(window, 'matchMedia', {
		configurable: true,
		value: vi.fn(() => ({
			matches: false,
			media: '',
			onchange: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		})),
	})
	Object.defineProperty(Element.prototype, 'scrollIntoView', {
		configurable: true,
		value: vi.fn(),
	})
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
		cb(0)
		return 1
	})
}

export function prepareAppTest() {
	prepareKeyboardTest()
	Object.defineProperty(window, 'scrollTo', {
		configurable: true,
		value: vi.fn(),
	})
	Object.defineProperty(Element.prototype, 'scrollTo', {
		configurable: true,
		value: vi.fn(),
	})
}
