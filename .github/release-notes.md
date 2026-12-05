KesVio is a local-first Windows app catalog for finding, organizing, and launching desktop, Microsoft Store, Steam, and portable apps.

## [Download KesVio 0.6.0 for Windows x64 (.exe)](https://github.com/keskiyo/KesVio/releases/download/v0.6.0/KesVio_0.6.0_x64-setup.exe)

## Highlights

KesVio 0.6.0 adds a faster tray launcher, navigation history, and direct ways to check for a missing app or find the exact card after a scan.

## Added

- **Quick launch from the tray.** Search apps and scenarios in one place. Scenarios that close applications ask for confirmation when started from Quick Launch.
- **Create a scenario from the launcher.** New scenario opens the Scenarios page with the name field ready to type.
- **Tray pins.** Pin and reorder up to three apps or scenarios. An unavailable app keeps its spot and becomes launchable again when its catalog entry returns.
- **Back in the title bar.** Return to the previous section at its saved scroll position without opening the drawer.
- **Check now.** Refresh the catalog from Find missing app while keeping the search query. Results distinguish an incomplete check from a completed search with no match.
- **Show in catalog.** Select an added or updated item in Catalog Health to reveal and focus its exact card, including entries inside a collapsed group.

## Changed

- Windows Setup uses the KesVio logo and a new welcome screen. The update progress window shows **Updating KesVio**.
- Compact windows show the installed version in the title bar. An available update takes its place and shows the installed version in its tooltip.
- The tray has shortcuts to all scenarios and Catalog Health. Full scan is under Catalog.
- Scan progress appears below search and the scan control switches to Cancel during a scan.

## Fixed

- Long names in Unrecognised applications wrap without cutting off the Move to control in narrow windows.
- Long app and category labels wrap inside App info and Move to. Confirmation buttons stay in reach when a long path needs scrolling.
- The search and window controls stay visible when you scroll to a setting and resize KesVio.
- More keeps previews aligned, clarifies first-seen dates and visually separates publisher groups in Recently added. Empty scenarios link directly to their setup controls.
- Quick Launch loads app icons for its results and keeps the list in place when you move the pointer between rows.
- The focus outline stays inside the search box and result rows in **Tray pins**.
- Restoring the default global shortcut asks for confirmation, and the tray tooltip follows the active shortcut.
- Tray list updates keep the latest selection when updates overlap and can recover from a failed menu refresh.
- Requests from the tray wait for blocking dialogs to close, preserving open edits.

## Install

1. Use the download link above to get `KesVio_0.6.0_x64-setup.exe`.
2. Run the installer. It installs for the current user and allows another destination. Windows SmartScreen may show a reputation warning because the installer is not Authenticode-signed.
3. If Microsoft Edge WebView2 is missing, its bootstrapper downloads it from Microsoft and requires internet access.

In an installed copy, use the update notice or **Settings → Updates & links → Check updates**.

<details>
<summary>Verification and technical files</summary>

- The in-app updater uses the [manifest](https://github.com/keskiyo/KesVio/releases/download/v0.6.0/latest.json) and the [detached signature](https://github.com/keskiyo/KesVio/releases/download/v0.6.0/KesVio_0.6.0_x64-setup.exe.sig).
- Compare the installer hash with `Get-FileHash KesVio_0.6.0_x64-setup.exe -Algorithm SHA256`. [SHA-256 checksums](https://github.com/keskiyo/KesVio/releases/download/v0.6.0/SHA256SUMS.txt)
- The SBOM lists bundled dependencies. [Dependency inventory](https://github.com/keskiyo/KesVio/releases/download/v0.6.0/KesVio_0.6.0_sbom.cdx.json)
- Verify build provenance with `gh attestation verify KesVio_0.6.0_x64-setup.exe --repo keskiyo/KesVio`.
- GitHub provides source archives for inspecting the code at this release tag.

</details>