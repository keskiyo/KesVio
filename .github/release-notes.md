KesVio finds and launches desktop, Microsoft Store, Steam, and portable apps on your PC.

## [Download KesVio 0.6.2 for Windows x64 (.exe)](https://github.com/keskiyo/KesVio/releases/download/v0.6.2/KesVio_0.6.2_x64-setup.exe)

## Highlights

KesVio now stores the catalog, scan settings and logs in your Windows profile, even when you install the app on another drive.

## Added

- Choose a global shortcut with the mouse using **Change → Pick keys**. Entering the current shortcut explains why it stays unchanged.
- Go back with Alt+Left or the mouse Back button. Preview held keys while changing the global shortcut.
- Find apps by purpose in English or Russian, or search for a printer by model.
- Review how KesVio classified an app and change its category from App info.
- Settings can measure and clear the WebView2 disk cache without resetting the catalog or browser local storage.

## Changed

- Return to the same page and scroll position with your global shortcut after minimizing or hiding KesVio.
- Give Cancel and Restore visible borders and hover states, and shorten backup confirmations.
- Check for updates on startup and when returning to KesVio, at most once every four hours.
- Center the desktop search toolbar, soften action colors and make browser cache controls easier to spot.
- Keep app names visible during launch. Show one delayed indicator on the icon and keep errors actionable.
- Find apps with reordered or partial purpose phrases and printer models such as `hp-428`.
- Identify more printer, scanner and hardware tools in Other. Recognized categories and manual choices stay in place.
- Catalog search and Quick launch use launch counts to break ties between equally relevant results.
- Portable scans reuse folder metadata and prepare exclusions once per root. Scan coverage and limits are unchanged.
- The filter editor and publisher list load when you open the editor.
- The dark theme uses quieter app tiles, clearer keyboard focus and a consistent search field at every window size.
- Group tiles show their app count. The Favorites shortcut shows one total with details on hover.
- Type in search to create your first filter. Once you save one, Filters stays visible in the catalog.
- Compact Settings shows the title once and arranges four shortcuts in two rows.
- Wide More panels stack independently. Favorites and utility pages no longer show the full catalog count when search is empty.
- The in-app update imports a single previous catalog and its backup, scan folders, shortcut and window settings. After a manual install, choose **Yes** if prompted to restore that catalog. Favorites and scenarios stay in the existing WebView2 profile.
- If the installation folder and Roaming contain different catalogs, choose which one to restore. Keep the originals until you verify your data.

## Fixed

- Ignore repeated launcher shortcuts and extra modifiers. Cancel shortcut recording when the window loses focus.
- Prevent a late Windows launch signal from clearing a newer launch indicator.
- Distinguish editions such as Code::Blocks and Code::Blocks with MinGW when they share an executable.
- Searching for AIDA64 Business no longer matches Extreme through their shared executable, and vice versa.
- KesVio preserves both catalog files if the main copy or its backup was written by a newer version.
- Setup checks for overlapping installation and data folders even on a first install.
- A locked settings file can no longer leave a partially copied catalog marked as ready. Retry after unlocking the file or close KesVio without starting a new catalog.

## Install

1. Download `KesVio_0.6.2_x64-setup.exe` above and run it. Setup installs for the current user. Windows SmartScreen may show a reputation warning because the installer lacks an Authenticode signature.
2. If Microsoft Edge WebView2 is missing, its bootstrapper downloads it from Microsoft.

To update an installed copy, use the title bar notice or **Settings → Updates & links → Check updates**.

<details>
<summary>Verification and technical files</summary>

- The in-app updater uses the [manifest](https://github.com/keskiyo/KesVio/releases/download/v0.6.2/latest.json) and the [detached signature](https://github.com/keskiyo/KesVio/releases/download/v0.6.2/KesVio_0.6.2_x64-setup.exe.sig).
- Compare the installer hash with `Get-FileHash KesVio_0.6.2_x64-setup.exe -Algorithm SHA256`. [SHA-256 checksums](https://github.com/keskiyo/KesVio/releases/download/v0.6.2/SHA256SUMS.txt)
- The SBOM lists bundled dependencies. [Dependency inventory](https://github.com/keskiyo/KesVio/releases/download/v0.6.2/KesVio_0.6.2_sbom.cdx.json)
- Verify build provenance with `gh attestation verify KesVio_0.6.2_x64-setup.exe --repo keskiyo/KesVio`.
- GitHub provides source archives for inspecting the code at this release tag.

</details>