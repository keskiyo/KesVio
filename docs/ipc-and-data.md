# IPC and data

**Owns:** Native transport contracts, events, safe errors, persisted stores, backups, and migration compatibility.

**Read this when changing:**

- Tauri commands or events;
- request, response, or error payloads;
- preferences, catalog-cache, scan-setting, or window-state formats;
- backup, recovery, migration, and reconciliation behavior.

**Main code:**

- `src/entities/app/api/` and `src/entities/system/api/`
- `src-tauri/src/commands/` and `src-tauri/src/app_state/`
- `src/app/store/preferences/`
- `src-tauri/src/catalog/storage/`

**Main tests:**

- `tests/frontend/entities/ipcContract.test.ts`
- `src-tauri/tests/fixtures/ipc/contract.json`
- `tests/frontend/app/store/`
- backend storage and command tests

**Related:**

- [Architecture](architecture.md)
- [Catalog](catalog.md)
- [Security model](security.md)
- [UI and workflows](ui-and-workflows.md)

**Contents:** [Contract at a glance](#contract-at-a-glance) ·
[IPC](#ipc) · [Error model](#error-model) · [Events](#events) ·
[Persisted stores](#persisted-stores) ·
[Compatibility and migrations](#compatibility-and-migrations)

## Contract at a glance

Fallible commands return `Result<T, AppError>`; notification-only commands return nothing and stale-copy status is nullable. Native application actions accept catalog IDs and identity witnesses, not caller-supplied execution paths, commands or registry keys. Other commands accept their own validated settings, display or document payloads. `src-tauri/src/lib.rs` registers them;
`src/entities/app/api/appsClient.ts` and
`src/entities/system/api/systemClient.ts` are the only callers.

| Family                 | Commands                                                                                                                                                   | Takes                                                                                                                           | Answers                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Catalog and scans      | `get_apps`, `refresh_apps`, `force_full_scan`, `reset_catalog_cache`, `start_background_sync`, `cancel_scan`                                               | nothing                                                                                                                         | snapshot or `{ apps, generation, diagnostics }`; nothing for the last two |
| Icons                  | `hydrate_visible_icons`, `clear_icon_cache`                                                                                                                | up to 128 ids / nothing                                                                                                         | nothing; icons arrive as `catalog://patches`                              |
| Launch                 | `launch_app`, `launch_app_elevated`, `can_launch_elevated`                                                                                                 | one id, optional identity witness; launch commands also accept an optional numeric request ID                                   | nothing / nothing / boolean                                               |
| Close                  | `close_apps`                                                                                                                                               | ids (256 examined at most; up to 32 resolved targets), optional `allowForce`, identity witnesses and protected launch witnesses | closed, not running, unavailable, blocked and failed counts               |
| Details                | `get_app_details`, `open_app_folder`, `measure_app_folder`                                                                                                 | one id, optional identity witness                                                                                               | details / nothing / `{ bytes, files, complete }`                          |
| System settings        | `get_system_settings`, `set_scan_settings`, `set_close_behavior`, `set_startup_enabled`, `set_global_shortcut`                                             | nothing / settings / boolean / boolean / modifiers and one physical key                                                         | settings / stored settings / boolean / startup state / shortcut           |
| Window                 | `get_window_backdrop`                                                                                                                                      | nothing                                                                                                                         | `mica` or `solid`                                                         |
| Removable drive offers | `get_untracked_removable_drives`                                                                                                                           | nothing                                                                                                                         | list of id, letter and label                                              |
| Browser cache          | `measure_browser_cache`, `clear_browser_cache`                                                                                                             | nothing                                                                                                                         | bytes or null / completion flag                                           |
| Backup and diagnostics | `save_preferences_backup`, `export_diagnostics_log`, `preview_diagnostics_log`, `log_client_error`                                                         | document text / nothing / nothing / bounded kind and detail                                                                     | saved flag / saved flag / at most 16 KiB of XML / nothing                 |
| Links and copies       | `open_telegram`, `open_github`, `open_apps_settings`, `open_release`, `stale_copy_status`, `open_installed_copy`                                           | nothing, or a validated release version                                                                                         | nothing, or the installed copy's version and location                     |
| Tray                   | `set_tray_scenarios`, `set_tray_favorites`, `set_tray_pins`, `set_tray_running`, `set_tray_scan_state`, `take_tray_search_intent`, `take_tray_view_intent` | bounded display lists, a label, a busy flag / nothing                                                                           | nothing / pending search flag or nullable view                            |

| Event                                                                             | Payload                                                                   | Producer → consumer                                 |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------- |
| `catalog://delta`, `catalog://patches`, `catalog://diagnostics`                   | upserts and removed ids; hydration patches; scan diagnostics              | catalog sync → store                                |
| `scan://progress`                                                                 | stage and root counts; portable walk includes visited folders             | scan → header                                       |
| `launch://status`, `close://progress`                                             | `{ id, state, requestId }`; asking, waiting or terminating with countdown | launch and close → store and scenario runner        |
| `tray://run-scenario`                                                             | `{ id }`                                                                  | tray menu → window, which resolves the scenario id  |
| `tray://launch-app`                                                               | `{ id, expectedIdentity }`                                                | clicked menu row → window, which verifies identity  |
| `tray://search`, `tray://show-favorites`, `tray://force-full-scan`, `tray://view` | none                                                                      | tray menu → window                                  |
| `shortcut://activated`                                                            | none                                                                      | global shortcut → shortcut recorder                 |
| `volumes://arrived`                                                               | `{ volumeIds }` of tracked removable volumes                              | volume watcher, after the refresh → scenario offers |
| `volumes://changed`                                                               | `null`                                                                    | volume watcher → removable-drive offers             |
| `app://frontend-ready`                                                            | none                                                                      | window → backend, which then shows the window       |

| Area                   | Error codes                                                                                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog, scans, icons  | `SCAN_CANCELLED`, `SCAN_COALESCED`, `SCAN_FAILED`, `SCAN_PATH_NOT_ABSOLUTE`, `SCAN_SETTINGS_TOO_LARGE`, `RESET_CATALOG_CACHE_FAILED`, `RESET_ICON_CACHE_FAILED`, `CLEAR_ICON_CACHE_FAILED`, `INVALID_HYDRATION_REQUEST` |
| Launch and close       | `LAUNCH_UNAVAILABLE`, `LAUNCH_DATA_UNAVAILABLE`, `LAUNCH_CANCELLED`, `CLOSE_DATA_UNAVAILABLE`                                                                                                                           |
| Details and copies     | `APP_DETAILS_UNAVAILABLE`, `OPEN_FOLDER_UNAVAILABLE`, `PRODUCT_NAME_MISSING`, `NO_NEWER_COPY`                                                                                                                           |
| Settings               | `SAVE_SCAN_SETTINGS_FAILED`, `SAVE_WINDOW_SETTINGS_FAILED`, `STARTUP_ENTRY_UPDATE_FAILED`, `INVALID_GLOBAL_SHORTCUT`, `GLOBAL_SHORTCUT_UNAVAILABLE`, `SAVE_GLOBAL_SHORTCUT_FAILED`                                      |
| Backup and diagnostics | `SAVE_PREFERENCES_BACKUP_FAILED`, `EXPORT_DIAGNOSTICS_FAILED`, `INVALID_RELEASE_VERSION`                                                                                                                                |
| Any command            | `APP_DATA_UNAVAILABLE`, `OPERATION_INTERRUPTED`, `OPERATION_FAILED`                                                                                                                                                     |
| Legacy reserved        | `WINDOW_ACTIVATION_UNAVAILABLE` (the action was withdrawn)                                                                                                                                                              |
| Raised by the client   | `DESKTOP_RUNTIME_UNAVAILABLE`, `INTERNAL`                                                                                                                                                                               |

The recorded wire contract `src-tauri/tests/fixtures/ipc/contract.json` is the
checked source for recorded response shapes, backend event payloads and error codes above; command registration and signatures also define the void and nullable commands.
[The change checklist](#ipc-change-checklist) says how to change one.

## IPC

Fallible commands return `Result<T, AppError>`; errors expose stable `SCREAMING_SNAKE` codes and static safe messages. Raw internal error details and execution parameters are not exposed in error responses; documented display paths are separate from native action inputs.

`measure_app_folder(id)` answers `{ bytes, files, complete }` for the folder
`open_app_folder` would open, walked off the async runtime without following
links and stopped after 200 000 entries or ten seconds; `complete: false`
reports a total that stopped early or skipped unreadable entries. An unknown id
or an app without a folder is `OPEN_FOLDER_UNAVAILABLE`.

The launch, elevated launch, elevation-check, details, open-folder and folder-size requests accept
`expectedIdentity`; close accepts `expectedIdentities` keyed by catalog id.
Scenario close also accepts optional `protectedLaunches`, at most 32 catalog ids
and their witnessed identities from the preceding launch attempts. The backend
rejects conflicts through trusted executable targets, never paths from the client.
A witness is the current record's volume id (empty if untracked), a pipe,
and its preference identity, falling back to canonical identity and then id.
The native catalog remembers the same value and compares it exactly while
resolving trusted targets. Known-volume targets require a witness; legacy
untracked calls may omit it. Any supplied mismatch rejects the launch with
`LAUNCH_UNAVAILABLE`, counts the close target as unavailable, or returns the
existing details/folder unavailable error as appropriate. The witness
does not authorize an arbitrary path or replace the physical volume check:
for tracked volumes, the captured target's serial must be uniquely mounted at the expected drive letter before the operation.

Both launch commands accept a numeric `requestId` for correlation only. `launch://status` echoes it with the catalog ID. The store ignores stale requests. `ready` means Windows returned input idle and `submitted` means the shell accepted the request without confirmed idle. Errors reject the command. See [launch timing](desktop-operations.md#native-launch-and-close).

`launch_app_elevated` takes one catalog id and starts the stored target through
the shell's `runas` verb; Windows/UAC policy decides whether and how to prompt. An executable or
shortcut on disk is started directly; an AppUserModelId is started as
`shell:AppsFolder\<id>`, the item the Start menu itself elevates. A URI target,
or an item whose shell entry has no `runas` verb, is answered with
`LAUNCH_UNAVAILABLE`, a dismissed prompt with `LAUNCH_CANCELLED`, and any other
shell failure with `OPERATION_FAILED`. `can_launch_elevated` takes the same id
and answers whether that verb exists — true for files on disk, and for an
AppUserModelId only when the shell item's context menu lists canonical `runas`
(`src-tauri/src/platform/windows/execution/launcher/elevation.rs`). Nothing
about the target crosses back to the webview.

The existing-window activation action was withdrawn.

`volumes://arrived` carries `{ volumeIds }` — the 8-hex-digit serials of
tracked removable volumes that just arrived. It is emitted only after the arrival refresh succeeds and the current published generation, scan settings and watcher ticket still agree; the confirmed serial must be uniquely mounted at an expected letter. Untracked or ambiguous drives are never named. A
scenario's optional `triggerVolumeId` (schema 24) holds one such serial; a value
that is not eight hex digits is dropped on read.

`get_untracked_removable_drives` returns display information for currently
connected removable drives without a configured scan folder or tracked identity.
The `volumes://changed` event prompts the client to request a fresh list. Choosing
an offer opens the native folder picker; the existing settings and refresh paths
then add and scan the folder the user chose.

`measure_browser_cache` accepts no input and returns disk cache bytes or null.
It skips redirected profiles, reparse points and excessively large directory trees.
`clear_browser_cache` accepts no input and returns a completion flag. The WebView2
profile API selects DiskCache only. It never requests AllProfile, site storage,
cookies or saved passwords. A timeout means completion could not be confirmed.

`get_window_backdrop` takes nothing and answers `mica` or `solid`, whichever
the backend applied to the main window at setup.

`set_global_shortcut` accepts booleans for Win, Ctrl, Alt and Shift plus one
physical key code from `KeyA`-`KeyZ`, `Digit0`-`Digit9` or `F1`-`F12`. At least
one of Win, Ctrl or Alt is required; `Ctrl+F`, `Ctrl+K` and `Ctrl+Shift+K` are
reserved for fixed in-app actions. The backend validates the bounded payload,
registers the candidate before releasing the active shortcut, persists it, and
returns the same `GlobalShortcutStatus` shape as `get_system_settings`:
`available`, `label`, a static `error` and `pending`, which stays `true` until
the startup registration has answered so the window can tell "not yet" from
"refused" without reading message text.
Validation, Windows conflicts and write failures use
`INVALID_GLOBAL_SHORTCUT`, `GLOBAL_SHORTCUT_UNAVAILABLE` and
`SAVE_GLOBAL_SHORTCUT_FAILED`.

`set_startup_enabled` takes one boolean and answers with the startup state
Windows now holds (`enabled`, `disabled` or `missing`), which
`get_system_settings` also reports as `startupEntry`. It flips only the
`StartupApproved` value of the shortcut the installer registered; no IPC command
creates or removes startup registration, and a missing shortcut is answered with
`STARTUP_ENTRY_UPDATE_FAILED` rather than repaired.

Scenario close actions accept catalog IDs only. The trusted catalog classifies
close targets; only `Safe` targets may be added or executed. Critical Windows
processes and session components are counted as blocked rather than terminated.

A close asks every matching window to shut down and waits five seconds. Remaining original verified process instances are considered for termination only when `allowForce` is explicitly true. The image and creation time are rechecked on the termination handle; newly discovered processes and unverifiable images are not terminated. Unverifiable exact images and surviving processes count as failures, not successful closures. The wait is
reported to the interface as coarse stages over `close://progress` — asking,
a per-second countdown, then terminating — so the pause reads as deliberate
rather than as a hang. A scenario run ends in a single summary notice counting
launches, failures, closures and refusals; nothing is discarded silently.

The tray offers up to five favorite scenarios, and `set_tray_scenarios` is how the window
says which. The scenario itself never crosses to Rust: an entry is an opaque id
and a display label, the backend keeps the menu representation rather than the scenario definition, and picking one emits
`tray://run-scenario` carrying that id back so the window runs it with the data
it already owns. The command is a transport adapter and treats both fields as
untrusted — the list is capped, a blank or over-long id is dropped, and a label
is stripped of control characters, collapsed, truncated and has `&` escaped
before it can reach a native menu as a mnemonic. An entry carries whether it is
starred rather than a label that already shows it, so the marker stays a menu
decision: the submenu prefixes a filled star to starred rows and a hollow one to
the rest, which are a matched pair of the same width and therefore start every
name at one column. It marks nothing when no offered scenario is starred, where
a column of hollow stars would carry no information, and the mark is applied
after truncation so a long name can never lose it. `set_tray_running` names the
running scenario in the tooltip, which is the only feedback a run started from
the tray gets while the window is hidden; the tray never shows the window by
itself. Selection uses the stored favorite order and skips unresolved ids. The
submenu always includes **All scenarios…**, which opens the scenario launcher.

The native menu is rebuilt only for a changed model. The main thread serializes
menu mutations and updates the stored model after installing the menu. A failed
install retains the previous model, and the command reports the failure. The
client coalesces favorite, pin and scenario updates and retries a failed update once unless a newer update supersedes it.
Menu ids are static or carry a checked catalog or scenario id. A label never
decides an action. See [Desktop operations](desktop-operations.md#tray-behavior)
for the menu layout.

Quick launch, All scenarios, Catalog Health, and Manage tray pins share the
`tray://view` wake event. `take_tray_view_intent` consumes the single newest
pending destination, returning `quickLaunch`, `scenarios`, `catalogHealth`,
`managePins`, or null. The window subscribes before draining pending clicks
and serializes drain requests so an early click is applied once.

`set_tray_pins` accepts up to three ordered entries with `kind` (app or scenario),
a sanitized display label and a nullable current id. Available app pins also
carry `expectedIdentity`; scenario pins carry only the scenario id. Unresolved
or unwitnessed app pins stay in place as disabled rows. Pin launches share the
same witnessed app event or scenario-id event as their respective submenus.

**Search** shows the window and emits `tray://search`. The click can land before
the window has a listener, so the backend also raises a one-shot intent that the
window takes with `take_tray_search_intent` when its listener registers and
clears again after handling the event; one click is one focus request whichever
path delivers it. `useTraySearch` focuses and selects the existing search field,
switches to the catalog only when another screen is open, and never changes the
query.

**Favorite apps** lists the first five currently available primary favorites in their stored order as
`{ id, label, expectedIdentity }` through `set_tray_favorites`, pushed by `useTrayFavorites` only
when that list changes, with `more` adding **Show all favorites…** when the
user has more than five eligible favorites. The command caps the list, drops a blank or over-long
id and sanitizes labels the way scenario labels are sanitized; identical labels
get a position suffix so two rows stay tied to their own targets. A click emits
`tray://launch-app` with the id and exact identity from the clicked native
menu row, not a lookup in the newer menu model. The window requires the same
id and witnessed identity in its effective, available primary catalog, then uses the ordinary launch path
with its backend identity check and feedback. A hidden, missing, offline, reclassified or replaced target is
refused with a notice. A malformed or unwitnessed menu id is ignored. The witness
is bounded to 2048 characters; it contains the volume id (or an empty string),
a vertical bar, and the durable preference/canonical identity (or the id). **Show all
favorites…** shows the window and opens the Favorites view (`tray://show-favorites`).

The tray's **Recent** block and its private IPC were removed in 0.6.1.
**Quick launch** and the catalog reuse local launch statistics for [search ranking](search.md#ranking).

Startup and rebind operations share a lock on a worker thread. A replacement must register before it replaces the saved binding and tray label. An abandoned registration releases the Windows binding. While startup is pending the UI retries after 200, 400, 800, 1600 and 3200 ms.

The global shortcut shows the existing window without changing the route, scroll position or query. The shortcut recorder uses `shortcut://activated` to explain a repeated combination. This notification carries no pending search intent.
Favorite scenarios stay in their own submenu.

The tray's **Force scan** opens the main window and emits
`tray://force-full-scan` with a null payload. `useTrayCatalogScan` calls the same
store action used by catalog maintenance, so it preserves scan settings,
exclusions, cancellation, catalog reconciliation and diagnostics. Safe completion,
cancellation and failure messages appear in the window. The menu item is disabled
until the frontend listener is registered and while startup or scanning is busy;
the hook reports that with `set_tray_scan_state { busy }`, the only state the
tray keeps about scanning. Pending requests are guarded against duplicate
clicks, and listener cleanup disables the item. Its native handle belongs to
app-managed `TrayScanState`; every rebuild creates a fresh native item from the
stored enabled state, so it retains no references to destroyed parent menus.

No command removes software. The catalog reports whether Windows has a registered
uninstaller for an entry, and **Uninstall** opens
`ms-settings:appsfeatures` through `open_apps_settings`. The removal itself, its
confirmation and its consequences belong to Windows.

## Error model

The native logger starts before application setup and retains `Info`-level
production diagnostics in the log folder `paths/` resolved for this process. A
root React error
boundary replaces render failures with a static recovery screen; exception
details are not displayed in the webview. The boundary reports the failure kind
and a truncated stack to the native log through `log_client_error`, which strips
control characters and bounds both fields. Dialogs sit behind their own boundary
so a failing panel closes instead of replacing the whole interface.

Catalog reads, refreshes and catalog-update events use a display DTO. The DTO
excludes launch arguments, resolved execution
targets and shortcut icon paths. Rust retains those values only in the catalog
cache and trusted `AppState`; every native action still resolves the catalog ID
there. The DTO derives `platformKind` for Steam, Battle.net, Microsoft Store and
portable entries without persisting a second source field; it is `null` for an
ordinary Windows entry rather than absent, so a client fake cannot drop it
without failing the compiler. Hydration recomputes it from the metadata it read
and carries it in the patch, and because hydration writes that metadata back into
the cache document, the next start derives the same answer without the patch.
Display paths can be shown to the user but never return as action input.

### IPC change checklist

IPC changes update all of these together:

1. Rust request/response type and `#[serde(rename_all = "camelCase")]`;
2. command registration in `src-tauri/src/lib.rs`;
3. owning entity TypeScript type, public API and client method;
4. every complete client fake used by tests;
5. event listener teardown and stale-generation behavior where applicable;
6. the recorded wire contract, `src-tauri/tests/fixtures/ipc/contract.json`.

The sixth point is what makes the other five checkable. Both sides described the
same payloads in two languages and nothing compiled them together, so a scan
command could change the shape of its answer while the typed fake kept returning
the old one — which is how a build shipped with every icon in the catalog blank.
The fixture is serialized from the Rust types themselves; a Rust-side test
compares the wire shape against it and names each added or removed field, and a
frontend test reads the same file and holds it against the interfaces through
`Required<T>` literals the compiler checks. Fields that legitimately live on one
side only — the store's own marks, the backend's rollback switches — are listed
by name in the frontend test rather than passed over in silence. Record a new
contract with `KESVIO_CONTRACT_UPDATE=1` and review the diff before
committing it.

The same fixture carries `errorCodes`, the full list `AppError::code` can return.
Payload shapes were compared across the boundary and error codes were not, so a
code could exist in Rust and be unknown to the webview — which is not a compile
error on either side. `readAppErrorPayload` rejects an unrecognized code and
`toAppClientError` collapses the envelope to `INTERNAL`, so the branch the
backend meant to offer disappears silently. Two codes were in exactly that state,
`SAVE_WINDOW_SETTINGS_FAILED` from `set_close_behavior` and
`EXPORT_DIAGNOSTICS_FAILED` from the diagnostics export. The frontend test now
holds the recorded list against `APP_ERROR_CODES` and allows only the two codes
the client raises without the backend, `DESKTOP_RUNTIME_UNAVAILABLE` and
`INTERNAL`.

## Events

The desktop `SystemClient` additionally exposes a local scan-settings
subscription. Its adapter publishes the canonical result only after a
successful `set_scan_settings` call. Settings owns its subscription and cleanup,
including a save arriving before its initial read resolves. This is an
in-process frontend notification, not a new Tauri event or persisted field;
the IPC command, payload, and cache formats are unchanged.

Events use `namespace://name`. Catalog commands return snapshots or scan results; synchronization events emit deltas with change counts, hydration patches, diagnostics and coarse scan progress.
Progress is coalesced; icon and metadata patches are emitted in bounded batches.
The synchronization lock is released before any event leaves the backend, so a
listener that calls back into the catalog cannot meet a writer still holding it.
Startup uses the payload-free frontend-to-backend `app://frontend-ready` event.
Tauri restores geometry while the configured window remains hidden, and normal
startup registers a one-shot listener before background initialization begins.
After the React shell commits, a readiness gate waits two animation frames and
emits the event; only then does the backend show and focus the window. StrictMode
cleanup suppresses the discarded effect. Tray-backed autostart registers no
listener and remains hidden until the user opens KesVio from the tray, shortcut
or a second ordinary launch.

## Persisted stores

Five stores contain user data:

| Store           | Version                            | Owner                                                       | Rules                                                                                                                                                                                                            |
| --------------- | ---------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog cache   | 13 (`CACHE_SCHEMA_VERSION`)        | `src-tauri/src/catalog/storage/cache/`                      | `apps-cache.json`; atomic, cache-first, backup-aware; corrupt primary data falls back safely.                                                                                                                    |
| Preferences     | 25 (`CURRENT_PREFERENCES_VERSION`) | `src/app/store/preferences.ts`                              | `localStorage` document for categories, marks, scenarios, first-seen data, launch history, saved filters, catalog density, tray pins and unknown fields.                                                         |
| Scan settings   | unversioned                        | `src-tauri/src/catalog/scan/settings.rs`                    | `scan-settings.json`; scan folders, exclusions, the fixed-drive toggle, catalog rollback switches, backend-only volume bindings and preserved unknown root fields; rewritten only when the stored value changes. |
| Window state    | 1                                  | `src-tauri/src/lifecycle/window_state/`                     | `window-state.json`; position, size, maximized flag and the close behaviour, written atomically.                                                                                                                 |
| Global shortcut | 1                                  | `src-tauri/src/platform/windows/shortcuts/global_shortcut/` | `global-shortcut.json`; one validated physical-key binding, replaced only after Windows accepts it.                                                                                                              |

Presentation-only values outside these stores — `kesvio.last-view` and the
update-check keys in `localStorage`, the icon cache and the diagnostics log —
cost nothing when lost and carry no migration.

Missing, malformed or newer-versioned window state restores safe defaults:
the window opens at the configured 446×740, centered, and closing hides to the
tray. Startup never waits for a backup copy. Writes reject newer versions
without changing their bytes; malformed documents may be replaced. Updates
preserve unknown root fields and unknown fields inside an existing geometry
object. Geometry is optional because the close setting must survive a session
in which the window was never moved.

One serialized writer owns the geometry snapshot, atomic file replacement and
commit of the active close preference. A failed write leaves the last durable
close preference active. Settled geometry writes use this same writer; the
timing and follow-up rules are recorded in [Desktop operations](desktop-operations.md#windows-integration-and-updates).

The last open view is the same kind of presentation-only value: one view name
under the `localStorage` key `kesvio.last-view`, outside the versioned
preferences document so it needs no schema version or migration. An unknown or
unreadable value starts the window on All Apps and costs nothing else.

`firstSeenAt` maps a preference identity to the moment the catalog first
carried it, and **Recently added** reads nothing else, so a stamp is written
once and never rewritten. An identity that is absent from the catalog the
frontend currently holds keeps its stamp: the startup snapshot is cache-first
and the scan delta arrives after it, so treating that gap as a removal dropped
stamps and re-issued them at `Date.now()` when the delta brought the records
back — every start moved dozens of long-installed applications into Recently
added. Only a completed scan prunes the map, because its output is the catalog rather than a moment in the middle of one. Disconnected-volume identities, quarantined identities and pending ownership evidence can remain even when absent from the currently published catalog.

Schema 23 adds `firstSeenVolumes`, the volume id (`volumeId`) of every stamped
identity that came from a tracked volume. The catalog now retains
known applications while their volume is unmounted and marks them unavailable.
The preference mapping also preserves stamps when a volume has no catalog
records, and prunes them normally when the volume returns and an app is gone.
`src/app/store/firstSeen.ts` owns stamping and pruning; documents written before
schema 23 upgrade with an empty map, and an entry without a stamp, an empty or non-string volume ID, or an ID over 64 characters, is dropped on read.

Schema 24 adds `appLaunchStats` — per identity, how many times an app was
launched through KesVio and when last — and `launchHistorySince`, the moment
tracking began. An accepted ordinary or administrator launch from a card, the palette or the tray records it (`src/app/store/actions/launchActions.ts`) when the saved history owner still matches the catalog’s volume provenance; a rejected launch or conflicting owner does not receive a stamp. The map follows identity rekeys like `firstSeenAt`, keeps the 500 most
recently launched entries, and drops an entry whose count is not a positive
integer or whose date is not a positive finite number. Documents written before
schema 24 upgrade with an empty map and no start date; the store stamps the
start on load, so "not launched for N days" never counts time before tracking
existed. Both travel with export, import and the local backup. Import and explicit local Restore reconcile the candidate against the current catalog before primary persistence and publish only after it succeeds; foreign volume marks are isolated. A local legacy unversioned backup follows the same normalization as local startup recovery; external import still requires a supported explicit version. Sparse supported version documents retain their existing normalization policy.

During reconciliation, favorites, hidden items, promoted items, installers,
documents and category overrides share one catalog ID index. A legacy
canonical lookup excludes isolated identities. Legacy lookups require a
unique match. Ambiguous marks remain unresolved for later reconciliation.

Schema 25 stores up to three ordered tray pins as a kind, identity and fallback
label. Applications resolve by preference identity, never by display name.
Missing or disconnected pins stay editable. Older preferences upgrade with
an empty list. Pins travel with export, import and the local backup.

Schema 19 adds `lastRunAt` to a scenario. Documents written before it upgrade
unstamped rather than being stamped with the migration time, which would claim
every scenario ran at once and reorder the tray and the Recent filter around a
fiction. A stamp that is not a positive finite number degrades to none.

Persisted-format changes must bump the appropriate version, upgrade every
supported version, default new fields, preserve unknown data, safely handle
malformed input, and test migration paths.

`catalogDensity` arrived with schema 18 and holds `comfortable`, `compact` or
`dense`. It needs no version gate, because no earlier schema gave the field a
different meaning: a document written by any older version simply lacks it and
normalizes to `compact`, and an unrecognized or non-string value does the
same rather than throwing.

The installed application uses `%LOCALAPPDATA%\keskiyo.kesvio`. The chosen install
directory contains the executable and installer resources. Catalog documents,
icons, scan settings, global shortcut and window state use `data`. Diagnostics
use `logs`. Debug builds use a separate `keskiyo.kesvio.dev` root. Desktop tests
select their isolated profile only when the executable and both profile paths
match the workspace layout.

Before opening a window, the process holds an exclusive `storage.lock` and
checks the versioned `data\layout.json` receipt. First launch checks the old
`KesVioData\data` beside the executable and `%APPDATA%\keskiyo.kesvio`.
The NSIS updater records its install path in the current user's StorageUpgrade
value. A matching update can adopt one unambiguous set automatically. Manual
installation offers restoration. Different copies require a choice. The
registry value never supplies a path to open.

Migration reads only the five named files including the catalog backup. It
checks Windows ownership on open handles, rejects reparse points on the input
directories and files, and compares SHA-256 digests of the original and staged
documents. Staged scan settings use the same normalized full-document validator as runtime before a receipt can be written. A bounded copy of recognizable icon files helps disconnected apps keep their
icons. Originals stay in place. The validated directory and receipt are renamed together before
first use. Recovery can read a good backup when the primary catalog is damaged.
Retry starts from the originals. An interrupted process can leave an unused
staging directory. On subsequent launches changed legacy documents require
confirmation, including documents first created by an older build after an
initially empty migration receipt. An unrecognized destination or receipt blocks startup.

NSIS stays per user. Normal removal clears active logs and preserves user
data. **Delete the application data** also removes the Tauri local and roaming
folders. The hook leaves older files beside the executable for recovery,
including when that folder is shared. Upgrades skip uninstall cleanup.
`tests/frontend/config/installerHooks.test.mjs` checks the hook.

A small store also refuses to rewrite itself with the value it already holds.
`scan-settings.json`, `window-state.json` and `global-shortcut.json` compare the parsed document against
what is about to be written and return early when they match, so toggling a
setting back and forth, or closing a window that never moved, leaves the file and
its timestamp alone. A document that is missing, malformed or written at an
unsupported version never counts as a match. Scan settings are fail-closed:
invalid or unreadable settings, or missing settings with explicit volume
history, return the existing `SAVE_SCAN_SETTINGS_FAILED` error instead of
authorizing a default scan, a write, or a cache reset. Restore the valid
settings file first; other small stores retain their own recovery behavior.

Preferences stay in WebView2 local storage under
`%LOCALAPPDATA%\keskiyo.kesvio\EBWebView`. The origin remains unchanged.
Use preference export and import for transfer between machines.

The diagnostics log is separate from the five user-data stores; it is bounded local diagnostic data that may contain personal paths. `diagnostics/` owns it. `tauri-plugin-log` still formats every record at `Info` with the local
date and time, but the file target is the application's own sink: each line is
written as `@<unixSeconds> [date][time][LEVEL][target] message` into a
ten-minute segment file named `kesvio-<segmentStartUnix>-<pid>.log`, with a
`-<n>` suffix once a segment passes four megabytes and a line bounded at eight
kilobytes. The sink keeps the last 256 lines in
memory until `setup` attaches the per-user log folder and flushes them first.

The retention window is two hours for timestamped events, not a guarantee of two hours of history. The XML export drops timestamped lines that are more than two hours old or dated after the export time and reports the window as `windowSeconds` in
its header, so a file the application keeps writing to cannot smuggle old
events into a report. On disk, `prune_expired_logs` removes a segment once its
last possible event is two hours old — a delay of at most one segment plus the
worker interval behind the window — and applies the old modification-time rule
to files from earlier builds (`kesvio.log`, `kesvio_*.log`) until they age out;
a thirty-two megabyte cap on the folder removes the oldest segments first. It
runs at startup, every sixty seconds on a retention thread owned as managed
state, after each committed scan and before an export. A file that cannot be
removed — open by another process — is counted, reported once by the worker
when the count changes, and retried on the next pass; physical removal of a
locked file is not promised. A segment dated in the future is kept while it is
less than two hours ahead of the clock and removed beyond that, so a clock moved
back cannot pin files forever. A line whose prefix does not parse is exported as
a bare `<line>` and lives as long as its segment.

Detailed scan steps are enabled by default, including normal launches and
autostart. The former `--verbose-scan` flag is no longer needed. Every step
still reaches the stall watchdog, but the file receives the first sixteen steps
of a stage and after that at most one line a second, carrying `skipped=N` for
the steps it did not write: a routine scan had written one line per file of
the installer cache — thousands of profile paths per scan — while a stall report
already names the exact step it stopped on. Source outcomes,
counts, portable roots, and assembly steps remain recorded. Per-step lines carry
the worker thread id; untrusted detail is limited to 512 characters and control
characters are removed from these lines. Existing scan paths identify the
location being walked. Start-apps conversion records use the entry index and
hashed identity, with package/target presence and conversion outcome. The
conversion loop also marks each entry with its index and display name, so an
unwind or a stall inside conversion names the entry it stopped on instead of the
whole stage. The display name is bounded and control-stripped like every other
step detail, and is less exposing than the shortcut paths the same log already
records.

`sync/scan_steps.rs` owns the watchdog. `sync/commit.rs` starts it, so it covers
the whole persistence transaction rather than `synchronize` alone: the earlier
placement ended the moment scanning returned, which left the lock wait, the
cached-details merge, the delta and the cache write with no stall reporting at
all — exactly the window a scan was observed to hang in.
It checks the current step once a second, reports a ten-second stall, and repeats
at most every thirty seconds until progress advances. It joins its thread on
exit and reports failure to start the watchdog. Blocking Win32 and COM calls can
outlast cooperative deadlines. Marks before package-registry reads and machine
facts separate these calls from Shell enumeration. Timed operation scopes log
start, ordinary return, or panic with duration and thread id. Ordinary return
means control returned, not necessarily success; explicit outcome records carry
availability and scan errors. Known-folder calls record folder GUIDs, HRESULTs,
and whether the resolved folder is a network path. Registry diagnostics record
counts and numeric OS error codes. They do not dump registry values.

`sync/commit.rs` owns the persistence transaction. Its steps — lock acquisition,
previous-document and settings loading, cached-details merge, delta, cache write,
in-memory publication, and icon/log pruning — are watchdog marks rather than
plain log lines, so a stall inside any of them names the step it stopped on.

A caller that waits for another scan's result waits in `await_scan_result`, not
on a bare `recv()`. It reports the outstanding request every five seconds, so an
unanswered wait is visible in the log while it happens instead of only through a
missing line. A sender the coordinator dropped without answering ends the wait
with `OPERATION_INTERRUPTED` rather than blocking forever. Scan submission
records whether work starts, waits, or is coalesced, and failed synchronization
records the stable error code beside the safe application error. The frontend
appends that code to the refresh failure toast, so the reader can name the
failure without opening the log. These diagnostics do not change cancellation,
scheduling, cache formats, or IPC payloads.

A scan body that panics is contained rather than allowed to unwind through the
coordinator. The panic still reaches the panic hook and is still recorded, but
the scan fails with `SCAN_FAILED` and the coordinator completes the job
normally: the active slot is released, every waiter is answered, and any pending
request is promoted. The next submitted scan therefore starts, runs and
publishes without restarting the application. `SCAN_FAILED` is distinct from
`OPERATION_INTERRUPTED` so that a crashed scan is not read as a cancelled or
shut-down one. The synchronization lock is acquired through `AppState::lock_sync`,
which recovers a mutex poisoned by such a panic; the lock guards a file
transaction rather than in-memory state, and the on-disk document is replaced
atomically, so a recovered guard cannot expose a half-written catalog.

Application names, paths and file metadata arrive from Windows in the user's
language, so slicing a `&str` by a computed byte index can land inside a
multi-byte character and panic. That is what emptied one catalog: `exe_stem` cut
four bytes off a localized resource stub. `clippy::string_slice` is denied
crate-wide to keep the class closed. Each remaining slice carries an
`#[expect(clippy::string_slice)]` with a one-line reason naming why its index is
a character boundary — a `.get()` guard that already returned `Some`, an index
from `char_indices`, a `find` of a one-byte ASCII character, an explicit
`is_char_boundary` check, or an ASCII byte match. A new slice cannot compile
until its author states which of those applies.

A panic hook installed after logger initialization records Rust panic source
location, thread id, and an explicitly captured backtrace, then flushes the logger
and invokes the previous hook. Panic payloads are excluded from the file log.
Backtrace output is capped at 128 lines of 1024 characters each; every frame line
is a normal timestamped record. Release frames are reported as unknown: the
MSVC toolchain keeps symbol names in a separate `.pdb`, the installer ships no
`.pdb`, and no `strip` setting changes that. The panic source location, the
recorded operation and the current scan step are what identify a release panic;
the backtrace only bounds its depth. This hook cannot diagnose an OS process
kill, power loss, or every native crash.

`export_diagnostics_log` flushes logging and prunes expired files before rendering
the newest twenty thousand lines as XML. Each formatted record becomes a dated
`entry`, and unparsed lines remain `line` elements. The document element carries
a `panics` count alongside `entries`, so a reader sees whether the exported
window contains a crash without searching for it; the count only summarises
records already present and collects nothing new. File rotation and the export
line cap bound the retained diagnostic history; particularly busy scans can
rotate earlier records out before the two-hour age limit. Losing the directory
costs only diagnostic history.

The export is redacted before it is escaped, and there is no raw mode.
`diagnostics/log_collection.rs` bounds what is read first — at most 512 files,
4 MiB per file and 16 MiB in all, 20 000 lines and 4 MiB of selected text,
lines over the writer's 8 KiB bound skipped — and reports `truncated="true"`
on the document element when any bound cut. `diagnostics/redaction.rs` then
walks the selected text once with tokens that are stable within one export:
recognized absolute Windows paths, UNC paths and `file:`/`http(s):` URLs become
`[path-n]` or `[url-n]` — the same value, whatever letter case Windows used,
keeps the same number, so the lines that name one folder stay correlated
without naming it; the current `USERNAME`, `COMPUTERNAME` and `USERDOMAIN` are
replaced as whole words by `[identity-n]`; and a `password`, `token`,
`authorization` (with its `Bearer`/`Basic` credential), `user` or `machine`
key's value, quoted or not, even across a line break inside quotes, becomes
`[private-n]`. A quoted path ends at its matching quote or a line break, so an apostrophe inside a double-quoted path or a semicolon does not itself end the path; a bare path keeps going
over a space until the next word is a log key, a connective the logger writes
after a location (`finished`, `stopped`, `thread`, …) or the path already ended
in a file name, so `D:\разный хлам\Git finished in 3ms` reads
`[path-1] finished in 3ms`. Source, generation, error code, duration,
timestamps and thread ids survive untouched. This is bounded best-effort
redaction of known shapes, not a proof against arbitrary prose: a folder whose
name ends in a dotted token, a personal name that is not the account name, or
a secret logged without a recognised key would pass through, which is why the
Settings copy still says to read the file before sharing it, and why nothing
personal belongs in a log line in the first place. **Preview redacted log**
(`preview_diagnostics_log`) renders the same document and returns at most the
first 16 KiB with a note that the export holds the rest; the interface shows it
in a scrollable block, discards a result that arrives after a newer request or
after the section unmounted, and never writes anything — the native save dialog
of the export remains the only owner of a path on disk.

Preferences preserve unknown root fields, which is also how a field this version
stopped reading survives: scenario run history is no longer collected or parsed,
and the records an earlier version wrote are carried through the document
untouched rather than dropped. Invalid primary data falls back to a
one-step backup. Stored documents are validated before normalization and backup
rotation: scalar values, arrays, empty objects and invalid version envelopes do
not hide a valid backup. Current schema v25 automatic recovery and explicit local backup restoration require at least one recognized preference and validate every present known field structure. A malformed mixed document cannot displace a valid backup. Older and unversioned recognizable sparse documents remain readable; explicit external imports retain sparse normalization. Unversioned legacy documents with recognized preference
fields remain readable. A valid primary rotates into the backup only after the
replacement primary write succeeds. A failed primary write keeps both previous
slots intact. An unchanged write does not rotate away the previous backup. A
failed backup rotation after a successful primary write retains the earlier
backup; import and restore report that partial result explicitly. Ordinary saves show a distinct warning until a real backup rotation succeeds. The separate `kesvio.preferences.v1.backup-pending` marker records a pending rotation before replacing a valid primary; it is cleared after the backup is written successfully. It restores the warning after restart when the marker can be persisted. Storage refusal can prevent persistence of the marker, and a crash can leave a conservative warning even after successful backup rotation. The independent storage writes can still leave the new primary and older backup; this is not a two-slot atomic transaction. A read
failure in either slot prevents writes whose schema cannot be checked.
A newer preference schema in either slot blocks replacement, even after a
damaged primary falls back to a newer backup. File imports reject duplicate
category IDs; local recovery retains the first usable definition and reports
the repaired conflict. External JSON backup imports and exports are bounded
to 8 MiB of UTF-8. Export uses a newly created sibling temporary file and
publishes it only after writing and flushing all bytes; failed writes or
renames do not truncate the selected existing backup. The WebView storage quota
is independent; even a file within the export limit may fail to import if local
storage is full.
Export contains preference-backed data only: it does not add the catalog cache, execution targets, the catalog icon store or scan folders. Unknown fields present in imported or older preferences are preserved and re-exported. Each Scenario also
retains a bounded 32 KiB name/icon snapshot per app identity so unavailable
entries remain identifiable and removable; it is presentation data, never a
launch target.

Catalog initialization owns its subscriptions through background startup. A
failure at either registration or background startup releases every listener and
clears the shared initialization attempt so Retry can reconnect. Each consumer
receives an idempotent release function; releasing one twice cannot tear down a
newer initialization. One failing unlisten does not prevent remaining cleanup.

A scenario keeps one `lastRunAt` stamp, overwritten on every run. That is
ordering data, not the run history this version removed: no per-run record, no
counters, and nothing about what a run did. It is written when the run starts
rather than when it ends, so a run interrupted by a quit or a crash still counts
as the last thing the scenario did.

Import and local restore reconcile marks and present drive categories against
the current catalog in a candidate state, then persist before replacing the
live preferences or clearing undo. A failed primary write reports failure
and leaves the user's current settings and both slots unchanged. Ordinary
interactive changes may still remain in memory under the unsaved-changes
banner; that banner distinguishes an in-memory edit from a durable save.

The last user change to preferences can be undone. Hiding or restoring an app,
moving it to a category, renaming a category and every change to a scenario's
definition (create, rename, delete, add or remove an app) run through
`app/store/transaction.ts`: the transaction snapshots the persisted preference
fields, applies the change, and keeps the inverse of what actually changed as
one `UndoEntry` — per list the ids to put back and to take out, per override
map the previous value of each touched key, per category and scenario the
previous record or its absence — together with the preference revision it
produced. Nothing else is copied, and a change that changed nothing records no
entry. `undo()` reverses that patch against the _current_ state, so a scan
delta that reconciled ids or added marks in between is not rolled back; the
catalog generation, the discovered apps and background state are never
touched, and a hidden app that a scan has since removed simply leaves the
hidden lists. A later user transaction replaces the entry; importing or
restoring preferences clears it; favorites, run stamps, collapsing categories,
reordering and density are ordinary persists that neither create nor consume
an entry. Undo preserves a scenario run stamp written after the transaction.
Deleting a category clears the entry so undo cannot recreate a deleted category
or override. A catalog identity rekey or catalog ID remap clears an entry that
still refers to the old key. Removal or migration of a drive category likewise
clears an entry that would restore that category or a reference to it. Unrelated
rekeys and ordinary catalog refreshes keep the entry.
A restored category name that another category has taken meanwhile
is refused with a safe message and the entry is kept; an entry whose revision
no longer matches is dropped rather than applied. The undo persists like any
transaction, so a failed write leaves the undone state in memory, sets
`preferencesPersisted` to false and answers with a message that says so. The
interface offers it one way: **Ctrl+Z** undoes while focus is outside a text
field and only while something can be undone (a text field keeps its own undo),
and answers with one **Undone** notice. A transaction itself raises no notification.

Marks — favorites, hidden, promoted and manual artifact placements — and category
overrides are reconciled against the catalog on every full replacement, not only
at startup. The initial load, the result a refresh, a forced scan or a cache
reset returns, a `catalog://delta` and a preferences import all run the same
reconciliation. A mark matches a record by catalog ID **or** by its durable
identity, so a rescan that reassigns IDs cannot silently clear favorites or
reveal hidden applications. Reconciliation persists only when a set actually
changed, and an empty catalog leaves the stored sets untouched instead of
treating absence as removal. First-seen timestamps follow the same path, so an
application discovered by a background delta appears in Recently added without
waiting for the next startup.

Deleting a user category removes that category's ID, durable identity and
unresolved legacy canonical overrides rather than rewriting them to another
category. The affected applications return to the
category the classifier detected for them.

Catalog writes stage and flush the replacement, rotate a readable primary to `apps-cache.json.bak`, then rename the replacement into place. A failed final rename attempts to restore the prior primary; this is not a two-slot atomic transaction. Only a primary that still parses rotates into the backup: a
corrupt primary is replaced in place, so the backup it fell back to on load stays
the one good copy, and the backup is never deleted ahead of the rename that
replaces it. In-memory catalog state updates only after the replacement
write succeeds. Migration and rotation check both the primary and backup
schema versions. A newer version in either file blocks replacement of both.
An unreadable file stops the write until access returns. A damaged but
readable primary can still recover from a supported backup.
This mirrors the equivalent preference rule above.

Cache schema 11 adds the optional `scanFolder` origin to catalog records. Schema
10 loads with that value absent and upgrades in memory; older supported schemas
continue through the same cumulative migration path. Within schema 11 two
further additive fields default when absent: `volumeId` on a record and the
document-level `volumes` list of tracked volumes (see
[Removable volumes](catalog.md#removable-volumes)); a document written before
them loads with the record field `None` and the list empty.

Cache schema 12 keeps the metadata learned during icon hydration in an optional
`learnedMetadata` map. The record ID, target and volume provenance must match before the metadata can fill an empty display field; when a current fingerprint can be verified, it must also match. The `apps` list remains the input to cache
classification. Schema 11 upgrades in memory with its already recorded fields
and an empty map. Unknown fields at the document level survive a rewrite.

Cache schema 13 also stores an optional learned-metadata source fingerprint; older documents without it remain readable. A verified changed executable does not inherit stale learned fields. Cache schema 13 stores witnessed legacy preference migrations by durable
identity and volume serial, including when a card is temporarily suppressed
from the published catalog. The optional per-card `legacyPreferenceIdentities`
display field is derived from this ledger. A cached portable executable on a
known serial whose physical drive differs from its configured root can supply
its exact v12 canonical and preference hashes. Both are recomputed from the
original record and matched to the new hash; no name or drive-letter guessing.
Only unique claims are eligible. Older schemas cannot supply migration ledger
data. A future schema in either slot still prevents cache replacement.
On adoption, conflicting old/current map entries consume the old alias while
preserving the current value; replay cannot resurrect a removed override.
A foreign record reusing a raw old hash is isolated in frontend preference
lookups when a recorded volume conflicts, preserving the old provenance for
later migration. Isolation stamps survive subsequent refresh/restart. Native
action witnesses remain unchanged and never contain frontend isolation keys or
migration aliases. Missing or ambiguous historical evidence stays unresolved.
Supported schema 12 documents and backups remain readable.
The document a load hands back carries no icons, because hydration owns them and
fills them in afterwards. PNG files in the content-addressed icon cache are the
persistent source; `apps-cache.json` does not keep duplicate base64 payloads.
Hydration persists newly learned textual metadata while clearing icon payloads
before the atomic catalog write.

Cards in the active catalog view request priority hydration through IPC batches
of at most 128 IDs. A new catalog generation repeats that request, so a scan can schedule their images again. Startup, Refresh, Force,
watcher scans, and the former three-hour recovery timer do not enqueue a
whole-catalog pass. Hidden applications and other sections wait until their view
or search makes them active. Hydration reuses scanner metadata instead of
rereading an executable whose descriptive fields are already complete. It reads the already published current-schema document without rerunning structural artifact promotion. Publication checks the catalog generation, hydration epoch and unchanged stored scan settings before accepting a batch or writing metadata. Reset or icon clear increments the epoch, so old workers cannot republish into the new icon cache.

Reset Catalog Cache first refuses newer or unreadable cache schemas and unverifiable legacy volume history. It preserves any trusted legacy volume bindings in scan settings, removes catalog cache/index files and siblings, invalidates hydration and clears generated icons, then forces a scan. Existing scan selections and user preferences remain. Clearing icons alone does not remove the catalog.

## Compatibility and migrations

Persisted-format compatibility is cumulative. A changed format increments its owner version, upgrades every supported predecessor, defaults additive fields, preserves unknown data where required, rejects unsupported newer data without overwriting it, and keeps regression coverage for the old-to-new path.

Transport changes remain additive where practical and keep Rust, TypeScript, the recorded fixture, full-interface fakes, event teardown, and stale-generation behavior synchronized.

### Storage change policy

The paths above describe the shipped implementation. Apply these rules before changing a path, installer default, profile identity, retention rule or cleanup action.

- Classify each store by owner, lifetime, supported inputs, recovery source and deletion trigger. Preserve learned catalog metadata and the first-seen dates in preferences. A directory name containing “cache” does not establish that its contents can be discarded.
- Resolve one storage layout per user and process before readers, writers or recovery jobs start. Treat a location change separately from a schema change. Preserve the existing WebView2 profile and origin unless a tested preference migration covers both primary and backup data.
- For a move, validate the source and ownership, stage on the destination volume, verify the result and publish once. Keep the source intact. A directory's existence is insufficient evidence of completion. A failed or conflicting migration must prevent writes of fresh defaults and offer a retry or recovery path.
- Never infer ownership from a writable installation folder alone. Exclude other users, developer tools, unrelated files and other editions from import and cleanup. Bound cleanup to explicitly owned objects and reject path redirection outside the verified root.
- Updates preserve state. Ordinary removal preserves user records. Explicit data removal must cover the documented owned stores, explain any retained legacy copies and prevent silent reimport. A cache action must preserve user preferences and preference backups; Reset Catalog Cache explicitly removes the catalog backup along with its rebuildable cache.

Record evidence using the [storage release checks](development.md#storage-release-checks).

## Related documentation

- [Architecture](architecture.md)
- [Catalog](catalog.md)
- [Security model](security.md)
- [UI and workflows](ui-and-workflows.md)
