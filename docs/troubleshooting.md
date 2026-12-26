# Troubleshooting

**Owns:** Task-oriented diagnosis routes and the first safe action for common failures.

**Read this when changing:**

- user-facing recovery guidance;
- diagnosis routes between catalog, classification, search, UI, and desktop behavior;
- first actions for common operational failures.

**Main code:**

- no single owner; follow the domain links below
- `src-tauri/src/diagnostics/`
- `src/pages/catalog-health/`

**Main tests:**

- domain tests linked from the relevant document
- diagnostics and error-state tests

**Related:**

- [Catalog](catalog.md)
- [Classification](classification.md)
- [Search](search.md)
- [UI and workflows](ui-and-workflows.md)
- [Desktop operations](desktop-operations.md)

## Quick reference

| Problem                                            | First action                                                                                                                                                                        |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog empty                                      | Use **Scan for apps**; the first complete scan is explicit.                                                                                                                         |
| Duplicate or stale entries                         | Refresh; then use **Settings → Catalog → Reset catalog cache**.                                                                                                                     |
| Missing application                                | Select **Find missing app → Check now**, or add a folder under **Application discovery** when it lives outside a fixed drive.                                                       |
| Old version or icon                                | Refresh; if the stale icon persists, **Settings → Catalog → Reset catalog cache** also clears icons and rebuilds the catalog while preserving preferences.                          |
| Global shortcut fails                              | Windows or another process already owns the combination (most Win+letter ones, such as Win+Q); the Show KesVio row reports it — add Shift or Alt.                                   |
| Uninstall unavailable                              | Windows has no registered uninstaller for the entry, so there is nothing to open.                                                                                                   |
| Catalog stays on placeholders                      | The event connection failed; use **Retry** in the notice. Refresh and launch keep working without it.                                                                               |
| A panel closes by itself                           | That dialog failed to render; the failure is in the application log and the catalog is unaffected.                                                                                  |
| Search finds nothing here                          | Check the counts under the results; a match may live in Tools, Hidden or Installers & docs.                                                                                         |
| Update/download failure                            | Use **Retry update** in the title bar. **Open release** in the toast takes you to the release assets.                                                                               |
| SmartScreen warning                                | Expected for the unsigned NSIS installer; verify the release source and updater signature.                                                                                          |
| Window opens off-screen                            | Restart KesVio; geometry outside all connected monitors is discarded. If the problem persists, report it and keep `window-state.json` intact because it contains other preferences. |
| A scan never finishes                              | Check the newest log under `%LOCALAPPDATA%\keskiyo.kesvio\logs`. A `Scan stalled …` entry names the item.                                                                           |
| A stall must be traced further                     | Detailed scan steps are always logged; use **More → Catalog Health → Diagnostics log → Export log as XML** and read the `Scan step` lines around the stall.                         |
| Closing the window hides it                        | That is the default; turn **Keep running in the tray** off in Settings to quit on close instead.                                                                                    |
| Scrolling or dragging stutters                     | Try turning off **Settings → Personalization → Colors → Transparency effects**. KesVio uses opaque shell surfaces when reduced transparency is requested.                           |
| Disconnected drive is grey                         | Reconnect the tracked drive. Its saved catalog remains visible, but launching and moving applications into that drive are unavailable.                                              |
| A group has fewer tiles than its count             | Counts include every application inside a publisher group; open the group to see its members.                                                                                       |
| No removable-drive scan offer                      | Offers cover untracked removable drives without configured folders. If dismissed, add a folder under **Settings → Catalog → Additional scan folder**, then refresh.                 |
| Drive was replaced or reformatted                  | Remove and re-add its configured scan folder, then refresh. Force scan and Reset do not silently bind a different volume to the old identity.                                       |
| Startup cannot safely prepare catalog and settings | Check disk space, folder permissions and open files, then use **Retry**. **Cancel** closes KesVio without starting a new catalog. Keep existing data intact.                        |
| Portable progress remains at 0/1                   | The counter counts completed roots. Check **Portable folders visited** and the newest portable-root diagnostics for progress within the current root.                               |

## Search result is wrong

Start with [Search](search.md) for query variants, scopes, and ranking. If the query depends on a product nickname, command, moniker, or package identity, follow [Search gap triage](search-aliases.md#search-gap-triage) and preserve the reported record as a regression fixture.

## Application is missing

Search for the app and follow any matches in **Tools**, **Hidden**, or
**Installers & docs**. When nothing matches, select **Find missing app →
Check now** to refresh the catalog and rerun the same search. The result tells
you if the check was incomplete. The same section opens Catalog Health and
the scan folder settings.

Check the source and last scan under **More → Catalog Health**. Use [Catalog](catalog.md) for scan modes, retention, retries, exclusions, and removable volumes. If the record exists but is hidden, auxiliary, or an artifact, use [Classification](classification.md).

## Category or visibility is wrong

Use the Application information dialog to capture the source, effective placement, and classifier evidence. Compare it with [Classification](classification.md); product-specific fixes require positive and negative fixtures rather than a broad name rule.

## Saved filter behaves unexpectedly

Use [UI and workflows](ui-and-workflows.md#saved-catalog-filters) for selection and navigation behavior. Use [IPC and data](ipc-and-data.md#persisted-stores) for schema, normalization, import, recovery, and failed-write behavior. Filters never trigger a scan.

## Scenario close is blocked

Protected and unsafe targets are refused by design. Use [Desktop operations](desktop-operations.md#native-launch-and-close) for native close behavior and [UI and workflows](ui-and-workflows.md#scenario-close-policy) for the saved policy and interaction contract.

## Keyboard or accessibility issue

Use [UI and workflows](ui-and-workflows.md#keyboard-screen-reader-and-forced-colors). Automated tests cover roles, names, focus order, and keyboard paths; Narrator, Windows High Contrast, scaling, minimum-window layout, and long names still require manual verification.

## Update or installer verification issue

After KesVio restarts, check the version in the title bar. Open **Settings → Updates & links → Check updates** again. If the installed version is current, the status reads **You are running the latest version.**

Use [Desktop operations](desktop-operations.md#windows-integration-and-updates) for runtime update behavior. Use [Development and releases](development.md#verifying-a-downloaded-installer) for checksum, signature, and provenance verification.

A malware or potentially unwanted software block is separate from an unsigned
installer's SmartScreen reputation warning. Keep the exact version, file hash,
antivirus product, detection name, and security-intelligence version for review.
Use [Security Policy](../SECURITY.md#antivirus-detections) for reporting; a
suspected false positive is not a confirmed verdict that the file is safe.

## Related documentation

- [Catalog](catalog.md)
- [Classification](classification.md)
- [Search](search.md)
- [UI and workflows](ui-and-workflows.md)
- [Desktop operations](desktop-operations.md)
