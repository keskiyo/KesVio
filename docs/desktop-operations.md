# Desktop operations

**Owns:** Native launch and close behavior, Windows uninstall handoff, tray, startup, window lifecycle, WebView2, and runtime updater behavior.

**Read this when changing:**

- application launch or scenario close;
- tray menus, global shortcuts, or startup integration;
- window geometry, hide/quit behavior, or single-instance handling;
- update checks, downloads, installation, restart, or WebView2 setup.

**Main code:**

- `src-tauri/src/platform/windows/`
- `src-tauri/src/lifecycle/`
- `src-tauri/src/commands/`
- `src/features/update-app/`
- `src/entities/system/`

**Main tests:**

- backend lifecycle, platform, process, and updater tests
- `tests/frontend/features/update-app/`
- `tests/frontend/entities/system/`
- installer configuration tests under `tests/frontend/config/`

**Related:**

- [IPC and data](ipc-and-data.md)
- [Security model](security.md)
- [UI and workflows](ui-and-workflows.md)
- [Development and releases](development.md)

## Native launch and close

Launch uses a trusted catalog target through the Windows shell. Normal and elevated launches share a reservation by catalog ID. Same-mode callers with the same operation identity witness share the pending result; a different physical target with the same catalog ID does not. A conflicting request is rejected until the pending command completes and the reservation clears. Errors release it immediately.

When the shell provides a process handle, up to eight background workers can wait for input idle for two seconds each. Input idle does not prove a window is visible. Without a handle or free slot, or when the wait times out or fails, KesVio only reports shell acceptance. The client clears feedback after three seconds if no signal arrives. This does not cancel the launch or permit duplicate pending commands.

Close operates on trusted process identities, not visible windows alone. It
first requests normal close and waits five seconds. Only if force close is
explicitly enabled does it attempt termination of verified original survivors,
then recheck them in one bounded window. Otherwise survivors are reported as
failed. Portable records, records bound to a removable volume, unverified
installation folders, and the Steam
client use their exact executable only. A matching installation location or
a packaged application can include processes in its dedicated executable
directory only while the catalog names no other distinct executable within that scope.
Same-image aliases do not create an additional owner; nested independent targets
and separately listed WindowsApps versions disable the shared scope.
Non-ASCII installation roots also remain exact-only; the ownership index folds
Unicode case conservatively to narrow potentially overlapping ASCII roots. Only a
WindowsApps package identity may match a different version.
Store/URI entries without a safe executable target are reported unavailable.
The current application, statically protected images and dynamically critical
processes are excluded from both direct and grouped close requests.

A scenario close also receives the exact witnessed IDs of preceding launch
attempts (up to 32 entries). The backend refuses any trusted close image or
dedicated process scope overlapping the resolved launch target, including
distinct shortcut identities pointing at one executable. A supplied protection
map containing stale or missing target witnesses or more than 32 entries, or an
executable/shortcut without a required close target,
refuses the remaining batch. Standalone close may omit the map.
Known URI or AppUserModelID launches with no resolved executable have no
direct image to compare; this does not track arbitrary descendant processes.

The initial enumeration keeps query/synchronization handles to the original
process objects and records their creation times. Window ownership is
rechecked before requesting close. Force termination opens a separate handle
with query and terminate rights, verifies its creation time and image, checks
that it is not critical and terminates through that same handle. It never
selects a process that appeared after the initial enumeration, even when its
image or reused PID matches. All originals share one bounded recheck window.
Only a signalled original process handle proves closure; an inaccessible or
unverifiable survivor counts as failed rather than closed. At initial enumeration, a full exact executable image obtained from a handle whose creation time cannot be verified may contribute a report-only failure for that target; it never becomes a termination candidate. Unknown or basename-only images are not associated. Independent
instances launched during the operation remain running. A process that cannot
be identified in the initial snapshot is not a safe target for closing.

## Uninstall handoff

KesVio does not uninstall anything, and deliberately never will: removing
software is the highest-consequence code a catalog could carry, it would mean
keeping a persisted record of what the user had removed from their PC, and
Windows already does the job. What exists instead is `canUninstall`, which
reports that Windows has a registered uninstaller for the entry; a
registry-sourced entry earns 35 visibility points
for that evidence. The menu item opens the Windows page. Reading the
`…\CurrentVersion\Uninstall` hives continues, because that is how installed
software is discovered.

KesVio no longer spawns PowerShell as an internal helper; users can still launch
PowerShell through the trusted catalog. When the last internal call site was removed,
Clippy exposed the unused `exec_target::system_powershell` helper under `-D warnings`,
so the helper was removed. Clippy is not a guard against introducing new call sites.

## Windows integration and updates

- Tray, global shortcut and window lifecycle are backend-owned. The tray menu is
  the one part rebuilt at runtime: the icon keeps its `kesvio` id, and a menu
  update reaches it through `tray_by_id` on the main thread. Menu updates wait
  for main-thread confirmation; failures are logged and returned to the frontend
  retry queue, and the previous model remains committed until a successful install.
- The global Show KesVio shortcut defaults to **Win+Shift+Q** and is user
  configurable. A replacement is registered on its own owned message-loop
  thread before the active guard is released. Registration or persistence
  failure drops the candidate and leaves the previous shortcut active; startup
  reads the saved binding before registration and reports a Windows conflict in
  Settings without changing the saved choice. Registration is the first step of
  the startup thread; once it answers, the tray tooltip reads
  `KesVio — <shortcut>` (or plain `KesVio` when nothing is registered, and
  `KesVio — running …` while a scenario runs). When the window loads,
  `useShortcutNotice` reads the status once and, if Windows refused the saved
  binding, shows one warning with **Choose another** opening Settings; a status
  still `pending` at that moment stays silent rather than risk a false alarm.
- The main window is transparent and, on Windows 11 (build 22000 or later, read
  from `CurrentBuildNumber`), gets the dark Mica backdrop at setup
  (`src-tauri/src/lifecycle/backdrop.rs`). `get_window_backdrop` tells the page
  whether Mica was applied; only then does `:root[data-backdrop='mica']` let the
  desktop tint show through the shell, and never under
  `prefers-reduced-transparency`. Windows 10, a refused effect or an older
  WebView2 keep the opaque surfaces, so the window never turns see-through.
- A fresh direct installation registers startup and leaves it **switched off**.
  Windows lists nothing it has no entry for, so the installer creates
  `$SMSTARTUP\KesVio.lnk` and, in the same guarded block, writes a
  `StartupApproved\StartupFolder` payload whose first byte is `0x03` — the value
  Explorer itself writes for a disabled entry. The result is a row under
  **Settings → Apps → Startup** that the user can switch on. Both installer hooks
  are guarded on `$UpdateMode <> 1`, so an update through the updater neither
  recreates the shortcut nor resets the choice. A `setup.exe` run by hand over
  an existing copy is not an update: there the install hook writes the disabled
  payload only when no `KesVio.lnk` value exists yet (NSIS has no `ReadRegBin`,
  so it enumerates the key's value names), and the uninstall hook keeps the
  shortcut and the value when the installer itself runs the uninstaller — that
  run carries `_?=<dir>`, which a user-started uninstall from Apps & features
  never does. So a fresh install lands switched off, a reinstall or manual
  upgrade keeps the choice, and only a real uninstall removes the entry.
  Uninstallers shipped with 0.5.1 and earlier still delete it on the "uninstall
  first" path, after which the new installer registers the entry disabled again.
- **Launch when Windows starts** on the Settings page flips that same value and
  nothing else: `platform/windows/registry/startup_approval.rs` writes the
  twelve-byte payload with `0x02` (on) or `0x03` (off) under
  `HKCU\…\Explorer\StartupApproved\StartupFolder\KesVio.lnk`, and reads the state
  back from Windows every time `get_system_settings` runs — an absent value or an
  even first byte is on, an odd one is off. The next settings read reflects the
  same approval value Windows uses. The shortcut itself is never created, moved or
  deleted by the program: when `Startup\KesVio.lnk` is missing (another user on a
  per-machine install, or a hand-deleted file) the switch is disabled and the row
  says to reinstall. No window opens.
- A launch from that shortcut (`--autostart`, tray ready) is a **quiet start**:
  the process lowers itself to `BELOW_NORMAL_PRIORITY_CLASS` before the window is
  prepared, and `start_background_sync` waits up to 60 seconds on a `Condvar`
  gate (`lifecycle/quiet_start.rs`) before the startup scan; the cached catalog,
  the tray and the global shortcut do not wait for the startup scan. The first
  `show_main_window` — tray click, Win+Shift+Q or a second launch — ends the quiet
  start: priority returns to normal and the gate releases the scan at once.
  Watcher and volume scans are never deferred.
- The running executable still has no startup-registration API.
  `scripts/verify-platform-boundaries.ps1` fails the build if `CurrentVersion\Run`,
  `FOLDERID_Startup`, `shell:startup`, `SMSTARTUP` or `StartupApproved` appears
  in any Rust file other than `startup_approval.rs` (and `FOLDERID_Startup` in
  `known_folders.rs` for its read-only lookup), and fails again if
  `startup_approval.rs` itself names `IShellLink`, the Run key, a file write, a
  file copy or removal, `Command::new` or `ShellExecute`. What Kaspersky scored as
  `PDM:Trojan.Win32.Generic` was a running unsigned binary writing its own
  persistence; flipping the approval bit of an entry the installer declared is
  the one write the program keeps.
- The main window is created hidden and painted with the canvas colour, and it
  is shown on ordinary startup only after saved geometry has been applied and
  the frontend readiness event arrives. A window created visible
  first flashed white and then jumped to its restored position; there is nothing
  to see between those two moments, so it is not shown.
- Position, size and the maximized flag are remembered per user. The window is
  restored onto whichever connected monitor holds most of it, clamped inside
  that monitor and to the minimum window size. That minimum is read from
  `minWidth`/`minHeight` in `tauri.conf.json` and converted to the physical
  pixels a stored geometry is measured in; the restore enforces that minimum
  where the monitor can accommodate it. A second
  constant in the restore path had drifted below it and reopened the window
  sixteen pixels too narrow. Geometry that no longer overlaps
  any monitor — the second display was unplugged — is discarded and the window
  opens at its configured default instead. A minimized window keeps the last
  geometry it had, and a maximized one keeps the rectangle it will restore to
  rather than the screen it currently fills. The geometry is tracked in memory
  while the window moves and written when the window closes, when the tray
  quits, and half a second after a move or resize has stopped. The settled write
  exists because an update, a Windows shutdown or a kill ends the process with
  no close event: with the close as the only write, the next start restored the
  size from the last close rather than the size the window had, which read as
  the window reopening larger than it was left. One waiter serves a burst of
  events, it writes after at most ten seconds of continuous movement, and the write
  is the same no-op-when-unchanged write the close performs, so a drag costs one
  file write at its end. If geometry changes during that write, one bounded
  settled follow-up is scheduled after the current waiter releases ownership.
  Restore logs include the geometry; persistence logs report completed writes
  and failures. The stored size is the inner size, because `set_size` restores an inner
  size: storing the outer one instead added the invisible resize border —
  sixteen pixels wide, nine tall — back on every start, and the window grew by
  that much each time it was reopened. The position is the outer position, which
  is what `set_position` takes.
- Closing the window hides KesVio in the notification area, and
  **Settings → Keep running in the tray** turns that into an ordinary quit. The
  flag lives in `LifecycleState`, so the close handler reads it without touching
  the disk; `set_close_behavior` commits the active value only after the shared
  serialized writer succeeds. Persistence and forward-version protection are
  recorded in [IPC and data](ipc-and-data.md#persisted-stores). Quitting from the tray still
  quits whatever the setting says.
- Startup does no discovery work on the main thread. After diagnostic
  initialization, tray creation and window preparation, saved global-shortcut
  registration, cache loading, the change and volume watchers, and installed-copy
  registry sync run on one background task. Settings can report the shortcut
  as pending before registration completes.
- When WebView2 is missing, the installer runs Tauri's embedded bootstrapper
  (`embedBootstrapper`). The bootstrapper downloads the runtime from Microsoft,
  so this installation step requires internet access. A machine with WebView2
  already installed can use the local catalog offline.
- Setup checks the installation directory against both the Local and Roaming
  profile paths before copying files. It rejects the profile itself, its
  parents and its descendants, including when a profile does not yet exist.
- The Windows installer uses the KesVio logo on the welcome and finish pages.
  The same branded header appears on the installation and update progress pages.
  Applying an update displays **Updating KesVio**.
  The artwork uses the standard NSIS bitmap options in `src-tauri/tauri.conf.json`.
- Automatic checks, when enabled, and **Check updates** in Settings fetch
  the release manifest over HTTPS. To install an available version, use the
  **Update X available** pill in the title bar at every window size
  (`src/features/update-app/ui/UpdatePill.tsx`, see
  [UI and workflows](ui-and-workflows.md)). One click downloads, verifies,
  installs and restarts; there is no confirmation dialog, no shell banner and no
  dismiss. Both were withdrawn together, and a version dismissed through the old
  banner (`kesvio.dismissed-update-version`, left unread in storage) is
  announced again. The app stays usable while the download runs.
- Installer verification follows the trust contract in
  [Security model](security.md#update-and-release-integrity) before installation.
- While installing, the pill becomes a progress bar: the download shows its
  real percentage when the size is known, verification, installation and
  restart show a full bar with the stage name. Manifest checks have a
  thirty-second request timeout and user-started downloads have a
  fifteen-minute timeout. A failure turns the pill into **Retry update X** and
  raises one toast with the safe error message and an **Open release** action
  (`src/app/model/useUpdateFailureNotice.ts`).
- Manual checks and installation are mutually exclusive. The install action
  belongs to the exact update handle presented in the UI; a stale click cannot
  select a newer release. A completed check showing a different version clears
  the previous release failure presentation.
- The downloaded installer runs in NSIS passive mode: non-interactive, but with
  a visible progress window. An unsigned installer that runs itself with no
  window at all is the shape of behaviour that heuristics score, and the user
  has no way to tell the update apart from something else starting.
- Automatic update checks are silent offline and when current; checks are
  unavailable outside the desktop runtime used by browser development/tests.
  A manual check reports its result in Settings.
- With automatic checks enabled, KesVio checks at startup and when its window regains focus, including returns from the tray. Automatic requests are limited to one every four hours and skipped while an update is already available. The clock is
  recorded whether the check succeeded or failed. Recording only successes would
  leave the throttle disengaged wherever the release endpoint is unreachable, so
  a managed network that blocks GitHub would see a blocked outbound connection
  from an unsigned binary on every single launch. Consecutive failures then
  double the interval — four hours, eight, sixteen — capped at a day, and one
  success resets the count. **Check for updates automatically** in Settings turns the
  automatic check off entirely; it is on by default, persists in
  `kesvio.automatic-update-checks`, and survives restarts and updates. The
  switch lives in the updater slice rather than the preferences document because
  the slice already owns its own storage keys and the answer is per-machine: a
  managed workstation that must not reach GitHub should not carry that setting
  into a backup restored on a personal one. **Check updates** remains available
  for manual checks. Automatic checks run at application start, with the
  interval acting as a minimum time between attempts.

## Tray behavior

The backend owns the tray model and rebuilds the native menu only when it changes. Left click opens KesVio. The context menu starts with **Open KesVio**, **Quick launch…**, and **Search**. Optional pinned actions, **Favorite apps**, and **Scenarios** follow. **Catalog** holds **Catalog Health…** and **Force scan**. **Manage tray pins…** and **Quit** complete the menu. The top-level pin labels have a 30-character display budget, including the status suffix for unavailable pins. Full names appear in the pin editor. Labels are presentation only; static or checked IDs decide actions. The global shortcut restores the current view. Use **Search** to focus the query ([IPC and data](ipc-and-data.md#ipc)).

The frontend sends bounded, sanitized IDs and labels for pins, favorites and scenarios. App rows carry their expected identity in the actual native menu item id and click event. An old menu row cannot silently select a replacement volume with the same catalog id; both the frontend and launch command verify the witnessed identity. Scenario clicks still return only scenario IDs, and other intents are fixed events. Pins, favorites, scenarios and scenario running state serialize IPC updates through the latest-value queue and retry a failed send once, without replaying older queued values. The scenario running IPC now waits for the main thread to confirm the tooltip update, so an unavailable tray or native failure reaches that retry path. Search and view intents survive listener registration races through one-shot backend intent state. Force scan reuses the ordinary store action and is disabled before listener readiness and while startup or scanning is busy. Tray-backed autostart stays hidden; the first explicit show restores normal priority and releases the deferred startup scan.

While the window is hidden — closed to the tray or started quietly — the WebView2 controller is marked invisible and asked for its low memory target (`src-tauri/src/platform/windows/webview_memory.rs`, called from `src-tauri/src/lifecycle/webview_presence.rs`); every show restores both. The webview is deliberately not suspended, because tray favorites, scenarios and search are handled by its script while the window is hidden. On a 357-app catalog in a debug build this took the hidden working set from about 470 MB to 90 MB and private memory from 256 MB to 217 MB, measured with `scripts/measure-runtime.ps1`. This was a historical debug-build measurement, not a v0.6.3 release benchmark. WebView2 runtimes without the memory-target interface still receive the visibility changes.

Detailed tray payload and event contracts are recorded in [IPC and data](ipc-and-data.md#ipc). Interaction copy and scenario behavior are recorded in [UI and workflows](ui-and-workflows.md).

Tray Search registers its event listener before draining the pending native command; a transient registration failure gets one bounded retry. The mailbox is drained serially, so duplicate wakes do not duplicate commands. Update-failure notifications are dismissed when a newer operation supersedes them.

## Related documentation

- [IPC and data](ipc-and-data.md)
- [Security model](security.md)
- [UI and workflows](ui-and-workflows.md)
- [Development and releases](development.md)
