# README screenshots

These screenshots stay outside `public/` so Vite does not bundle them with the app.

## Current README

Captured from the v0.6.3 working tree on 2026-12-26. The frames render the production frontend in the dark theme using an isolated Chromium profile, a synthetic example catalog, and mocked Tauri IPC. They do not show a real user catalog or certify the native installer.

| File               | Size       | Content                                                 |
| ------------------ | ---------- | ------------------------------------------------------- |
| `catalog.png`      | 1060 × 624 | Categories, app icons, publisher groups, and Favorites. |
| `quick-launch.png` | 500 × 529  | App and scenario matches for `firefox`.                 |
| `favorites.png`    | 520 × 724  | One scenario and eight apps in Favorites.               |
| `more.png`         | 520 × 724  | Compact Maintenance, Catalog, and Recently added.       |

## Earlier captures

`app-info.png`, `scenarios.png`, and `settings.png` were captured
from KesVio v0.5.6 (`0050b4b`) on 2026-10-09 at 1600 × 900 through WebView2.
`compact-titlebar.png` was rendered from the v0.6.0 working tree
on 2026-12-05.
`social-preview.png` is the separate 1280 × 640 repository preview.

## Refresh guidance

- Refresh an image when the pictured controls or branding change. Record the version and capture date here.
- Use an isolated example catalog and keep its fixtures outside application source and user preferences.
- Inspect the resulting image. Exclude personal paths, account names, machine names, and private software.
- Keep README image paths in sync. The repository social preview is configured separately in GitHub settings.
