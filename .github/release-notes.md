KesVio finds and launches desktop, Microsoft Store, Steam, and portable apps on your PC.

## [Download KesVio 0.6.1 for Windows x64 (.exe)](https://github.com/keskiyo/KesVio/releases/download/v0.6.1/KesVio_0.6.1_x64-setup.exe)

## Highlights

Open full categories, return to your previous scroll position, and expand older versions under their main entry.

## Added

- **Full categories.** Open a category from its preview or the sidebar. **Back** restores the previous view and its scroll position.
- **Version branches.** Expand older versions in Auxiliary tools, Hidden, and Installers & Docs. Each version has its own actions.

## Changed

- **Window and navigation.** The title bar holds Back, Home, and the version or update button. On desktop, pages share one search toolbar and **Quick launch** is in the sidebar. Narrow windows use a solid navigation drawer.
- **Catalog and Favorites.** Both use the same three tile sizes. **Filters** opens your saved presets and the filter editor.
- **More.** Maintenance and Catalog use compact lists in narrow windows and previews in wider windows. **Recently added** shows five entries with a **Show all** option.
- **Tray.** Long pin labels are shortened and the Recent section is removed. Quick launch still uses your history.

## Fixed

- App records keep their identities across restarts after background metadata loads.
- Long names in **Unrecognised applications** wrap and leave the category selector visible.
- The catalog fills the window as soon as the sidebar collapses during resizing.
- Updated `serde_json` to `1.0.157` to address three advisories.

## Install

1. Download `KesVio_0.6.1_x64-setup.exe` above and run it. Setup installs for the current user. Windows SmartScreen may show a reputation warning because the installer lacks an Authenticode signature.
2. If Microsoft Edge WebView2 is missing, its bootstrapper downloads it from Microsoft.

To update an installed copy, use the title bar notice or **Settings → Updates & links → Check updates**.

<details>
<summary>Verification and technical files</summary>

- The in-app updater uses the [manifest](https://github.com/keskiyo/KesVio/releases/download/v0.6.1/latest.json) and the [detached signature](https://github.com/keskiyo/KesVio/releases/download/v0.6.1/KesVio_0.6.1_x64-setup.exe.sig).
- Compare the installer hash with `Get-FileHash KesVio_0.6.1_x64-setup.exe -Algorithm SHA256`. [SHA-256 checksums](https://github.com/keskiyo/KesVio/releases/download/v0.6.1/SHA256SUMS.txt)
- The SBOM lists bundled dependencies. [Dependency inventory](https://github.com/keskiyo/KesVio/releases/download/v0.6.1/KesVio_0.6.1_sbom.cdx.json)
- Verify build provenance with `gh attestation verify KesVio_0.6.1_x64-setup.exe --repo keskiyo/KesVio`.
- GitHub provides source archives for inspecting the code at this release tag.

</details>