# KesVio

**Find the app you want without remembering where you installed it.**

KesVio puts desktop programs, Microsoft Store apps, Steam games, and portable apps into one searchable catalog. Press **Win+Shift+Q** (the default shortcut), type `firefox`, and press **Enter** to open the best match.

**[Download for Windows x64](https://github.com/keskiyo/KesVio/releases/latest)** · Windows 10 and 11

![KesVio catalog with developer tools, browsers, and media apps](.github/images/catalog.png)

## Install

1. On the release page, download the **Windows x64 (.exe)** setup and run it.
2. Open KesVio and select **Scan for apps**. Add portable folders under **Settings → Catalog → Application discovery**.

Setup downloads Microsoft Edge WebView2 if it is missing. Once installed, the catalog works offline. Windows SmartScreen may show a reputation warning because the installer lacks an Authenticode signature. [Verify the installer](docs/development.md#verifying-a-downloaded-installer)

To update an installed copy, use the update button beside the version or open **Settings → Updates & links → Check updates**.

## Use KesVio

- **Find an app by what you remember.** Search by name, publisher, or path. Short names like `cmd` and `vscode` work even when they differ from the displayed app name.
- **Keep everyday apps close.** Star apps for Favorites, pin up to three apps or scenarios in the tray, or save a Scenario to launch a set together.
- **Keep portable apps in your catalog.** For tracked drives, your categories and favorites follow the drive when its letter changes. You can still browse its saved entries while it is disconnected.
- **Track down missing apps.** **Find missing app → Check now** refreshes the catalog without clearing your search. In **Catalog Health**, **Show in catalog** takes you from a scan change to the matching card.

Press **Ctrl+K** inside KesVio or select **Quick launch…** in the tray to search apps and scenarios from the same panel.

<img src=".github/images/quick-launch.png" width="460" alt="Quick launch finds Firefox, Private Browsing, and a matching scenario">

Your catalog stays on your PC. No account or telemetry. [Privacy](PRIVACY.md) · [Security](SECURITY.md)

## Development

Use the Node.js version in [`.node-version`](.node-version), the Rust toolchain in [`rust-toolchain.toml`](rust-toolchain.toml), and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
npm ci
npm run tauri dev
```

[Documentation](Documentation.md) · [Contributing](CONTRIBUTING.md) · [MIT License](LICENSE)
