<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="80" height="80" alt="KesVio logo">
</p>

<h1 align="center">KesVio</h1>

<p align="center">
  <strong>A catalog and launcher for the apps already on your PC.</strong><br>
  Search desktop programs, Microsoft Store apps, Steam games, and portable apps from one window.
</p>

<p align="center">
  <a href="https://github.com/keskiyo/KesVio/releases/latest"><img src="https://img.shields.io/badge/Download_for_Windows_x64-7057BF?style=for-the-badge" alt="Download for Windows x64"></a>
</p>

<p align="center">
  <a href="https://github.com/keskiyo/KesVio/releases/latest"><img src="https://img.shields.io/github/v/release/keskiyo/KesVio?style=flat-square&amp;label=release&amp;color=7057BF" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat-square" alt="Windows 10 and 11">
  <a href="https://github.com/keskiyo/KesVio/actions/workflows/verify.yml"><img src="https://github.com/keskiyo/KesVio/actions/workflows/verify.yml/badge.svg?branch=master" alt="CI Verify"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/keskiyo/KesVio?style=flat-square" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://github.com/keskiyo/KesVio/releases">Changelog</a> ·
  <a href="Documentation.md">Documentation</a> ·
  <a href="PRIVACY.md">Privacy</a>
</p>

![KesVio catalog with developer tools, browsers, and media apps](.github/images/catalog.png)

_Screenshots show KesVio 0.6.3 with an example catalog._

## Install

1. Download the **Windows x64 (.exe)** installer from [GitHub Releases](https://github.com/keskiyo/KesVio/releases/latest) and run it.
2. Open KesVio and select **Scan for apps**. Add portable folders under **Settings → Catalog → Application discovery**.

Setup downloads Microsoft Edge WebView2 if it is missing. Once installed, the catalog works offline. Windows SmartScreen may show a reputation warning because the installer lacks an Authenticode signature. [Verify the installer](docs/development.md#verifying-a-downloaded-installer)

Already using KesVio? Open **Settings → Updates & links → Check updates**. When an update is available, select **Update … available** in the title bar to install it and restart KesVio. [What changed in 0.6.3](https://github.com/keskiyo/KesVio/releases/tag/v0.6.3)

**Upgrading from 0.6.1?** If KesVio asks to restore your catalog on first launch, choose **Yes** to keep your scan folders and settings. If it finds two different copies, choose the one you used or select **Cancel** to check them first. Keep the [original files](PRIVACY.md#what-kesvio-stores-and-where) until you’ve checked your catalog.

## Open an app from the keyboard

While KesVio is running (including in the tray), its default global shortcut **Win+Shift+Q** brings it back from anywhere in Windows. If the combination is unavailable, choose another in Settings. Press **Ctrl+F**, type `firefox`, `vscode`, or `cmd` and press **Enter** to open the best match.

Search also recognizes aliases and common app purposes (for example, `archiver` can find 7-Zip), with English/Russian keyboard-layout correction and Cyrillic-to-Latin transliteration.

Press **Ctrl+K**, select **Quick launch** at the bottom of the desktop sidebar, or use **Quick launch…** in the tray. The same panel searches apps and scenarios.

<p align="center">
  <img src=".github/images/quick-launch.png" width="400" alt="Quick launch shows Firefox, Firefox Private Browsing, and a matching scenario">
</p>

## Organize your apps

- **Categories.** Open a complete category from its preview or the sidebar. Use **Back** to return to the same spot.
- **Favorites and tray pins.** Star the apps you use most. Pin up to three apps or scenarios for one-click access from the tray.
- **Saved filters.** Use **Filters** at the right edge of catalog search, even before typing. Save a preset by source, publisher, availability, or time added to the catalog or last launched through KesVio; the active preset is shown beside the match count.
- **Hidden and tools.** Hide apps from the catalog without uninstalling them, then restore them from **More → Hidden**. Helper programs, installers and documents have their own lists in More.
- **Scenarios.** Open your browser and editor together. A scenario can also request a graceful close for apps you no longer need.
- **Portable drives.** Browse saved entries while a tracked drive is disconnected. Your categories and favorites follow the drive if its letter changes.
- **Missing apps.** **Find missing app → Check now** refreshes the catalog and keeps your query. See source status and diagnostics in **More → Catalog Health**; **Show in catalog** opens the matching card from a scan change.
- **Backup & Restore.** In More, export or recover settings such as categories, favorites, scenarios, and filters. Backups exclude scan folders, tray behavior and Windows startup settings; they do not contain the applications themselves.

<details>
  <summary>See Favorites and More</summary>
  <p align="center">
    <img src=".github/images/favorites.png" width="310" alt="Favorites in a compact window with one scenario and eight apps">
    <img src=".github/images/more.png" width="310" alt="More in a compact window with Maintenance, Catalog, and Recently added">
  </p>
</details>

Your catalog stays on your PC. No account or telemetry. [Privacy](PRIVACY.md) · [Security](SECURITY.md)

Need help? See [Troubleshooting](docs/troubleshooting.md) or [open an issue](https://github.com/keskiyo/KesVio/issues).

## Development

Use the Node.js version in [`.node-version`](.node-version), the Rust toolchain in [`rust-toolchain.toml`](rust-toolchain.toml), and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
npm ci
npm run tauri dev
```

[Documentation](Documentation.md) · [Contributing](CONTRIBUTING.md) · [MIT License](LICENSE)
