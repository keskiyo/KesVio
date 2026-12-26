# Catalog

**Owns:** Application discovery, source synchronization, scan coordination, retries, watchers, volumes, generations, cache use, hydration, and deduplication.

**Read this when changing:**

- catalog sources or scan modes;
- watcher, retry, cancellation, or bounded work;
- generations, deltas, hydration, or cache use;
- removable drives, install roots, or deduplication.

**Main code:**

- `src-tauri/src/catalog/`
- `src-tauri/src/app_state/`
- `src/app/store/actions/catalogSyncActions.ts`
- `src/app/store/catalogGeneration.ts`

**Main tests:**

- backend catalog and golden tests under `src-tauri/src/catalog/`
- `tests/frontend/app/store/`
- `tests/frontend/entities/app/catalogSelectors.test.ts`

**Related:**

- [IPC and data](ipc-and-data.md)
- [Classification](classification.md)
- [Search](search.md)
- [Troubleshooting](troubleshooting.md)

## Sources and scan modes

Sources are Start Menu shortcuts, uninstall registry entries, Start Apps and packaged applications, installer caches, Steam libraries, explicitly configured portable folders, and optional fixed-drive discovery. Watchers trigger refreshes of these sources rather than forming another source. Each source reports health independently; failed or stale sources retain their last valid snapshot where safe.

`SourceHealth` distinguishes **Up to date**, **Unavailable**, **Incomplete**, **Failed**, **Not scanned**, **Unknown**, and **Scanning…**. A successful empty result is up to date, not unavailable. The store keeps the newest diagnostics by `completedAt`, so a late result cannot replace a newer recovery. Manual refresh uses the ordinary coordinator path; scoped retries are reserved for the retry scheduler. Diagnostics retain each source's last known result and the last portable unreachable-folder count until that source is attempted again. A successful unrelated watcher scan neither clears a stale source nor resets/replaces its pending retry. Transient retries remain bounded to 5/20/60 seconds. While a timer is pending, new diagnostics replace its failed-source scope without postponing it; a retry attempt is charged only when the coordinator admits it.

Missing source details and unknown or never-run source states do not establish a healthy catalog. Catalog Health, search recovery, and manual scan feedback describe their status as unavailable; known failures and unreachable folders still take precedence.

Background deltas update the catalog silently. Manual scans use diagnostics from their own result and report a partial refresh when a source needs attention or a folder was unreachable. The notification opens Catalog Health, which owns the source and last-scan detail. The page layout is documented in [UI and workflows](ui-and-workflows.md#catalog-health-and-settings).

For an application on a disconnected volume, icon hydration may reuse its single cached icon scoped by catalog id and volume serial. Ambiguous, legacy unscoped, or oversized entries are ignored for tracked volumes. Offline or mismatched volumes do not supply executable metadata or new icons. Connected targets continue to require the current source fingerprint.

During a portable root walk the progress event reports the number of folders
visited at most once per second. This is an activity count, not a percentage:
the total number of folders is not known in advance. The root count advances
when the root walk finishes or reaches a scan limit. Root completion logs also
include visited folders, enumerated directories, entries and inspected executables.

Normal startup is cache-first. If scan settings are malformed, unreadable,
conflicting, or missing while explicit volume history already exists, cached
records remain available with unknown scan health rather than projected through
default settings. Scans, save, reset, watcher restarts and hydration persistence
require a valid settings snapshot; they do not overwrite unreadable settings or
erase the last committed catalog. Restore the valid settings file before
retrying. A new setup without explicit volume history can use defaults.

Background validation and incremental scans keep
the UI usable while source work runs. Startup, watchers and ordinary refreshes
scan only explicitly configured portable folders. Fixed-drive discovery is on
by default and runs during **Force full scan**. It also runs on a startup or
refresh whose catalog holds no portable snapshot at all — a fresh install or a
reset cache — because "retain what the last walk found" retains nothing there,
and a first scan that returned no portable applications read as a broken
scanner. A snapshot that exists but is empty does not trigger the walk, so a
machine with no portable software keeps its routine scans cheap. Watch-triggered
scans never walk the drives. For the same reason the first-run **Scan for apps**
prompt requests a full scan rather than a refresh: that button is the one place
where the user has asked for everything to be found. An ordinary
refresh retains already discovered fixed-drive portable applications while the
option remains enabled, but drops their large directory index; disabling the
option removes those retained records on the next refresh. A configured portable
folder that is currently unavailable on a mounted drive remains retained rather
than being treated as removed from settings; a configured folder whose drive
letter is not mounted at all — a pulled stick, `F:\` itself or `F:\Apps` while
`F:` is gone — is not scanned. Its cached applications remain visible as
unavailable while the tracked volume and folder are still configured. While
automatic drive coverage is enabled, cached automatically discovered local drive roots that are absent
from Windows drive discovery and inaccessible are also retained. Former explicit folder records cannot create automatic drive scope. Root planning
probes each cached drive once, does not infer drive
coverage from UNC or relative targets, and never scans an unavailable root. On
return, that drive follows the normal refresh/force policy. Confirmed missing
application targets still follow the existing target-availability filter.
Configured exclusions also remove matching retained applications and index entries, including during incomplete walks. Changed configured exclusions invalidate the old index; a child name may be remembered without reading its excluded subtree, so a later permitted walk can discover it.

A portable root with directory enumeration, metadata or fingerprint I/O errors
keeps its previous records and index for the incomplete walk, merging newly
observed records and excluding paths intentionally removed from scope. It
does not install an incomplete directory index. Confirmed `NotFound` still
allows successfully checked missing targets and directories to disappear.
Provider status is not Fresh for an unreadable root; the existing bounded
retry handles transient failures. An adopted partial snapshot reports the
actual count of records it serves. If the same tracked serial moves to another
drive letter and a scan cannot cover its root completely, unseen prior records
stay unavailable at their old paths. Observations from the new letter replace
matching volume-relative targets, and a complete walk removes confirmed absent
records; the old paths are never restamped as current launch targets.

Steam library discovery is complete only when the library list can be read
and validated. A failed or truncated list does not remove previously cached
Steam games: their known libraries also stay excluded from the portable walk
while discovery is incomplete. A missing list on first install without
known secondary libraries can still use the main installation; a successful
list can remove a previously known secondary library. Registry access
errors are distinct from an absent Steam installation.

The directory index caches the cards a walk built, and an incremental scan
reuses them for a directory whose timestamp and children are unchanged without
reading the executables again. A cached card's display name is not trusted
across builds: it is re-derived from the facts the record carries — path,
parent folder and product name — every time the record is reused, so a naming
rule that changed after the walk, such as `7-Zip SFX` no longer counting as a
product name, reaches every cached card on the next ordinary scan instead of
waiting for a forced walk to rebuild the index.

Each root prepares case-normalized exclusions once. The walk reads the directory
timestamp from the same metadata used to reject reparse points. It still validates
each cached child against its parent and checks the directory again at entry.
Reusing a record traverses the old child list without copying the updated record
again. Cached child and executable checks now observe cancellation, the deadline and the shared entry budget; no partial directory fingerprint record is installed after interruption. One blocking native filesystem call can still delay cancellation.

A volume watcher owns one hidden top-level window on its own thread and receives
the `WM_DEVICECHANGE` volume arrival and removal broadcasts Windows sends to
every top-level window; the window is a stock `STATIC` control subclassed
through `SetWindowSubclass`, so no window class is registered, and the drive
letters come from `dbcv_unitmask`. It starts once at startup, lives in
`AppState`, and reads the scan settings at event time. A change whose letters
touch a configured scan folder runs an ordinary refresh through the scan
coordinator — not a forced walk of the fixed drives — so a pulled stick's
applications become unavailable within the delta of that scan and become
available again on return. An arrival also restarts the change watcher against the resolved roots. Windows-removable drive directories no longer receive a persistent directory-watch handle; their arrival/removal and manual scans remain available. This does not establish physical safe-eject behavior or classify every USB SSD that Windows reports as fixed. A letter that touches no configured folder still refreshes when it holds
a tracked volume (an arrival, identified through `GetVolumeInformationW` at
event time) or when a tracked volume was last mounted there (a removal);
anything else changes nothing.

## Recovery after a transient failure

A scan that commits with a source that did not answer (`provider_failed`), a
stage that timed out (`timed_out`) or a configured folder that could not be
reached (`unreachableFolders` in the diagnostics: a folder that is missing on
a mounted drive or a UNC share that does not answer, both retained rather
than dropped) schedules one bounded retry through `catalog/sync/retry.rs`: the
first 5 seconds later, then 20, then 60. After those attempts the scheduler stops retrying; ordinary watcher events, manual refreshes or returning volumes can still run scans. A retry is a
`SyncRequest::Watch` scoped to the failed sources (start-menu, registry-backed
sources, portable, or every source for Steam), so it never walks the fixed
drives, and it coalesces through the coordinator like any other request. A
scan that commits with no transient failure resets the budget; a cancelled
stage and a hit entry bound are not transient and do not retry; cancelling the
scan or resetting the catalog cancels the pending retry. The pending attempt
lives in `AppState.scan_retry` as a guard whose drop stops the timer at once,
and a superseded attempt (a reset, a cancel, a newer schedule) never fires. The timer only admits a current
attempt to the coordinator and releases scan execution to a separate worker;
generation checks cover planning, timer installation and admission. Cancellation
invalidates the pending generation and cancels admitted scans before joining the
detached timer, so it cannot admit a late retry or join itself.
Retained records stay exactly as the source retention policy leaves them; an
unreachable share does not delete anything.

## Removable volumes

A scan folder's drive letter is where the medium is mounted today, not what it
is. `platform/windows/volumes.rs` reads the volume serial, label and filesystem
of a root through `GetVolumeInformationW` and enumerates the mounted local
letters (fixed and removable; never CD-ROM, network or unreadable ones).
`catalog/volumes.rs` keeps one `TrackedVolume { folder, serial, label,
filesystem, mountedAt }` per configured folder with a drive letter, persisted
in the catalog cache and mirrored in `AppState` for the watcher. `scan-settings.json` also retains authoritative private `volumeBindings` by normalized configured folder. A new explicit folder learns the mounted serial if available and otherwise remains unlearned. Removing it forgets that binding; re-adding explicitly selects anew even without an intervening scan. Existing legacy bindings learn from the prior document, not a foreign replacement. Settings writes and scan commits share their synchronization lock. Cold-cache and backup recovery project away removed or incompatible roots and their index before publication. Force and Reset do not silently select a foreign volume. Every configured folder is resolved before the portable walk:

- the configured letter has the expected unique serial, or an unbound folder learns the unique serial there → the folder is scanned at that letter and its records carry the volume key (eight hex digits). A folder bound to another serial (a reformat, or a different stick taking the letter) keeps its binding and logs a warning. If the original serial is uniquely mounted at another letter, the scan follows it. Otherwise that configured scope is not scanned, including during fixed-drive discovery, and its tracked applications remain unavailable; the replacement is not trusted as the old volume;
- the configured letter is not mounted but the tracked serial is mounted at
  exactly one other letter → the folder follows it (`F:\Apps` scans as
  `G:\Apps`), and
  `scanFolder` names the place the record actually is;
- the same serial at two letters (a clone) is an ambiguity: no remap, a warning
  naming both letters, the folder counts as unmounted;
- a UNC folder is never a tracked volume. Explicit network paths retain their existing policy; a local explicit folder whose identity cannot be read is unavailable for this scan rather than acquiring unverified records.

The scan checks the tracked serial again after walking. If a volume departed or changed, its scanned records and index are discarded before stamping, while the still-configured prior records remain unavailable and unrelated roots survive.

The volume key leaves the letter out of the preference identity: for a record
that carries `volumeId`, every path the identity hashes that starts with the
record's scan-folder letter is anchored to `volume:<key>` instead, so the same
stick at `F:` and at `G:` yields one identity while a shortcut on the stick
that points at `C:\` keeps its letter. Canonical ids stay letter-based on
purpose: the first scan after the update sees the same ids with new
identities, and the frontend carries favorites, hidden marks, overrides and
first-seen stamps over by id (`app/store/identityRekey.ts`);
when the letter changes later, ids change and identities stay, which the
identity-keyed reconciliation already handled. The golden corpora carry no
volume, so their recorded identities are unchanged.

On the frontend a drive category is keyed `drive:<key>` when the record has a
volume and `drive:<letter>` otherwise, labelled `Disk <LETTER>` from the current letter (with a numeric suffix if needed to avoid a label collision). `app/store/driveCategories.ts` creates a missing definition, migrates a legacy `drive:<letter>` definition to the volume key in place (name, accent and order position kept) when exactly one observed volume owns that letter, and updates a label still in the generated form to the current letter
after a remap while leaving a renamed category alone. Not done by design: no
manual mapping dialog (a reformatted stick is a new category; remove and re-add
the folder to follow it), Settings still lists the configured path (the
resolved letter is in the log and in `scanFolder`), and the directory index is
keyed by path, so a remapped stick is walked once at its new letter.

The Windows change watcher combines registry and directory notifications after
eight quiet seconds and dispatches at most one background scan every thirty
seconds. It retains notifications received during that interval instead of
starting overlapping scans. Known Start Menu and configured portable roots scan
only their affected source group, while registry notifications scan registry,
Start Apps and installer-cache sources. Registry metadata is refreshed for every
classified watcher scan. An unknown or overflowing notification falls back to
all routine sources. Sources outside the selected group keep their cached apps
and health state.

Within a resolver pass, each immutable candidate caches its system-tool alias for equality blocking and pairwise merge evidence. Shortcut-target evidence reuses the candidate's normalized path and launch-mode identity; generic interpreter targets still use the original normalization. Winner scoring remains unchanged and may independently evaluate a Start Apps alias. Merge rules, evidence scores, ordering and repeat-until-stable passes are unchanged.

Deduplication applies auxiliary-tool reasons after merging records for the same
executable. A merged card therefore cannot remain primary until the next cache
load merely because a secondary record supplied its tool classification. Reasons
from a different executable still cannot demote the main application. When
equal-ranked shortcuts resolve to the same executable, the ordinary shortcut
without launch arguments wins over a specialized mode such as remote or startup.
Cache sanitation and migration remain active.

### Catalog diagnosis

`npm run catalog:diagnose -- "app name"` reads the current production cache and
traces matching per-source records into the final catalog card. Pass
`--catalog <apps-cache.json>` before the name to inspect another cache. The
report includes each discovered target and launch mode, the final winner,
visibility reasons, and one result:

| Result                 | Meaning                                                             |
| ---------------------- | ------------------------------------------------------------------- |
| `FOUND`                | A final card still matches the requested name.                      |
| `FINAL_NAME_MISMATCH`  | Discovery found it, but dedup selected a differently named card.    |
| `LOST_AFTER_DISCOVERY` | Source snapshots contain it, but no correlated final card survived. |
| `NOT_DISCOVERED`       | No source snapshot contains the requested identity.                 |

Debug builds also attempt to write `dedup-report.json` in the report directory when at least 30 records reach the resolver. Every merged group records its winner, raw launch arguments, paths, candidate score, merge evidence, and the winner-selection reason. This local developer report is not a redacted user-facing diagnostics export; review its contents before sharing.

A force scan bypasses
the previous filesystem index and shares the same three-minute cooperative
traversal budget across portable roots that a refresh uses. Only cancellation
discards a portable run: a run stopped by
the time or entry bound still adopts what it found, because an incompletely
walked root keeps its previously known applications. Scan work is cancellable and generation-aware; no
stale result may overwrite a newer generation. The rule holds in both
directions, so a scan hands its records and the generation that produced them
back as one value: the interface adopts that generation with the records, and
hydration patches from the same generation cannot be mistaken for stale work.
The delta lists upserts and removals in ID order. A change in the last
published target availability can require an upsert even when the catalog
record is otherwise unchanged. The commit counts it once and restores ID
order only if it appended such records.

Every successful background commit publishes its delta, including an empty
delta, so the interface advances to the generation used by subsequent hydration.
Once an active scan is cancelled, new requests wait for its replacement rather
than joining the cancelled result. Completion and waiter registration share the
coordinator lock, so a request cannot attach after the completed waiters drain.

Generations are monotonic for the life of the process. `AppState` keeps the
highest generation it has observed — the cached document `get_apps` loads, the
previous document at each commit, and the stored generation a cache reset reads
before deleting the file — and every commit numbers its document one past the
larger of that and the document on disk, so a reset cannot hand out a number the
interface has already seen. The interface applies one predicate to everything
that carries a generation: an older snapshot, scan result or delta is ignored, a
snapshot or scan result of the same generation keeps the records already held
so hydration patches survive it. An explicit same-generation get_apps observation can reconcile only availability of an already witnessed volume target. A newer snapshot replaces the catalog (identical rows keep their reference), and a
hydration patch applies only to the generation currently shown. A refresh that
answers after a delta already moved the catalog on therefore changes nothing,
and `isRefreshing` stays set until the last of several overlapping scan calls
has finished rather than falling when the first one returns.

Scanning starts no interpreter. Start Apps and packaged applications are read
through the shell itself: `platform/windows/apps_folder.rs` enumerates
`shell:AppsFolder` over `IShellItem`/`IEnumShellItems` and reads each entry's
display name, parsing name, `System.Link.TargetParsingPath` and — for packaged
entries — `System.AppUserModel.PackageFullName` and `PackageInstallPath`. The
executable behind a packaged entry comes from the read-only application map in
`platform/windows/registry/package_registry.rs`. Nothing about this path spawns
`powershell.exe`, so a scan no longer looks like a process launching a hidden
interpreter — behaviour that reputation-based antivirus scores against unsigned
binaries. The package map is best-effort: when it cannot be read, packaged
entries keep their name, publisher, version and install location, and lose
only the resolved executable.

| Stage          | Invariant                                                                                                                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Traversal      | Explicit folders on routine scans; fixed drives on forced scans and on the first routine scan of a catalog with no portable snapshot; shared time, depth, entry and cancellation bounds; no reparse-point recursion. |
| Classification | Artifact, visibility and category decisions are deterministic and explainable.                                                                                                                                       |
| Deduplication  | Canonical identity and launch evidence prevent unrelated same-name applications from merging.                                                                                                                        |
| Install root   | A record keeps an install location only while that location contains its own launch target.                                                                                                                          |
| Cache          | Source-aware generation document; invalid data degrades safely.                                                                                                                                                      |
| Hydration      | Icons/details are lazy, size-limited, trusted-ID-only and processed in bounded batches.                                                                                                                              |
| Search         | Current view/category only; literal matches rank above corrected, transliterated and fuzzy matches.                                                                                                                  |

Before a legacy catalog reset, missing explicit folder bindings are carried from the most recent trustworthy committed or published tracked-volume evidence into scan settings. An explicit unbound setting is not replaced; conflicting/unreadable evidence stops reset rather than learning the drive currently occupying a letter. Before deleting cache slots, the reset checks both readable generation headers against its trusted document and refuses orphan or mismatching app/source volume witnesses for missing legacy bindings. A serial seen on multiple mounted local volumes is ambiguous even at its original letter; native paths and cached availability must not treat it as verified. Cold-cache observations clear ambiguous mount availability in memory so removal of a clone can trigger recovery without Reset. Watchers are replaced only by the latest restart ticket, using the current stored settings; drive-arrival invitations require a successful current scan and rechecked configured ownership, rather than a stale tracked vector.

Steam library and manifest records are interpreted structurally as KeyValues pairs and objects. A malformed or truncated response, including a manifest with a blank name, is incomplete rather than an authoritative empty source. Deduplication keeps different explicitly tracked volume owners separate; a currently witnessed target takes precedence over an offline record at the same path. Product duplicate ranking also prefers a witnessed available copy over an unavailable sibling. Registry metadata enrichment skips offline tracked records and requires an absolute resolved target within an absolute, normalized install root that is not the drive root; ambiguous uninstall signatures do not enrich the record. Within an admitted dedup group, existing uninstall evidence may be combined, and inherited install locations are checked against the selected file target.

## Install roots and portable products

The install location is part of the durable preference identity, so a wrong one
does not merely mislabel a card — it silently rewrites the key that favorites,
hidden state, category overrides and scenario membership are stored under. Two
rules keep it honest. Traversal skips any directory unpacked from an Electron
archive (`*.asar.unpacked`), which is where a vendored helper tree would
otherwise be catalogued as installed software. And a record adopts an install location for a file target only when that location actually contains its own launch target, so a
merge or a registry match cannot attach a nested component's directory to a
product. Without the second rule, an application that updates itself into a
versioned folder produced a new identity on every update.

Traversal also stays out of three kinds of folder that hold executables no one
installed. A Wine build keeps its stub Windows binaries — `wmplayer.exe`,
`taskmgr.exe`, `msiexec.exe` — under `lib/wine/<arch>-windows`, with Microsoft
version resources that read as applications and installers; the `<arch>-windows`
and `<arch>-unix` names and a `wine` folder directly under `lib` are skipped.
Puppeteer, Playwright and editor sandboxes cache one Chrome for Testing per
version under `puppeteer`, `ms-playwright`, `ws-browser` and numbered
`chromium-<n>` and `win64-<version>` folders, a browser nobody launches by hand;
those names are skipped. And uv unpacks interpreters into
`cpython-<version>-windows-<arch>` folders, where `pythonw.exe` is a package
manager's private runtime; a `cpython-` folder naming `-windows-` is skipped. A
folder merely called `Chromium`, `wine` or `cpython` is still walked. Records
these folders already contributed leave the catalog on the next scan that walks
their drive again, which for a fixed drive outside the configured folders is the
next forced scan.

A scan folder that is a whole drive becomes a category. Add `F:\` under
**Additional scan folder**, scan, and every application found on that drive
lands in **Disk F** — a user category with the deterministic id `drive:<volume key>`
(`drive:f` while the volume's identity is unknown), placed
at the top of the sidebar the way a category the user creates is, so it can be
renamed, reordered, collapsed and deleted like any other, and it comes back on
the next scan while the folder is still configured. The backend states
only the fact: every portable record carries `scanFolder`, the deepest added
folder that contains it, or nothing when a forced walk of the fixed drives found
it on its own; the frontend draws the conclusion, and only for a folder that is
a drive root, so `D:\Apps` changes nothing and a fixed drive walked by a forced
scan never becomes **Disk C**. The drive is one exclusive container: whatever
the classifier made of an executable found on it — an installer, a document, an
auxiliary tool, a card with an older "Move to" override — the selector places
it in the drive category as a primary application, so a stick reads as the
whole of what is on it and nothing from it turns up in Installers & Docs or
Tools. The category and the preference identities follow the volume, not the
letter (see _Removable volumes_ above): the same stick mounted under another
letter keeps its category, its name and its favorites, and a
category still called by its default name is relabelled to the new letter. A
detached stick keeps its still-configured, witnessed records as unavailable unless excluded or superseded by a currently witnessed target. Its category is marked disconnected while all its records are unavailable. Reconciliation removes an absent drive category whose name still has the generated **Disk X** form only when it no longer has corresponding records, including its order, collapsed and override references. A
drive category the user renamed survives while empty and returns under its own
name when the stick is plugged back in and scanned.

One more rule reads the Start Menu as evidence about a folder. A shortcut whose
target sits in a folder named after the shortcut's own product — RivaTuner's
`RTSS.exe` in `RivaTuner Statistics Server\` — marks that folder as the
product's own, and every other portable executable found directly in it that no
shortcut references is that product's companion and moves to Tools:
`EncoderServer.exe` and `RTSSHooksLoader.exe` carry no publisher, so the
publisher-based nested rule could not see them, and they are siblings rather than
descendants. A shared folder that names no product — a downloads folder holding
one shortcut target beside unrelated programs — anchors nothing, and a companion
in a subfolder of its own is left to the nested rule and to its own name.

The last rule collapses redundant rows for portable products. Git for Windows stamps thirty
helpers with the product name **Git**, and CrystalDiskInfo ships a 32-bit, a 64-bit
and an ARM build of one program. `catalog/product_duplicates.rs` groups the portable executables that share
a display name, a publisher and a version — applications only; installers with
one product name can be two different downloads, a record without a version is
no evidence of sameness, and one without a publisher joins a group only with
builds in its own folder whose stems differ from its own by nothing but the
architecture marker (`EncoderServer.exe` beside `EncoderServer64.exe`) — and
keeps the highest-ranked member and never drops a target pointed to by a shortcut or App Paths registration (so multiple explicitly referenced members can remain). Witnessed present targets rank ahead of unknown targets, then missing or unmounted targets; among otherwise equal candidates a referenced target wins, then a primary record beats an auxiliary one, an executable named after the product
(`git.exe`, with any architecture marker in the stem set aside) beats a helper,
one whose file description is the product name beats one that describes a
component (`HDSentinel.exe` over `hdsctrl.exe`), the 64-bit build beats an
untagged, a 32-bit and an ARM one in that order, and a shallower or shorter
name settles the rest. The others are rejected with the `product_duplicate`
reason and never reach the catalog, so they also stop counting as Tools. The
rule runs after deduplication on purpose: dedup fills a record's missing version
or publisher from its siblings, and a group decided before that would not be the
group a second sanitize sees. Two versions of one product stay two rows.

## Cache and hydration

Startup is cache-first. Catalog persistence owns the source-aware generation document and keeps its previous known-good copy; the detailed format, migration, backup, and overwrite rules live in [IPC and data](ipc-and-data.md#persisted-stores). Runtime catalog code owns when a cache is reused, when the directory index may be reused, and when records or icons must be hydrated again.

Hydration is lazy, generation-checked, trusted-ID-only, and batched. Icon extraction stages bytes without publishing them; a serialized generation and icon-cache epoch check precedes the final write. Reset and explicit icon-cache clear invalidate stale work. The icon IPC reads the last published in-memory generation instead of reparsing the entire cache for every request. Workers reject older generations, release failed ownership, and finish metadata persistence and icon cleanup on a blocking worker within the serialized generation check. Catalog scans and resets refuse to replace a newer persisted schema; a skipped save cannot publish a delta. Visible views request priority work; background scans do not enqueue an unbounded whole-catalog hydration pass. Catalog reset, icon-cache clear, and preference reset remain separate operations.

The cache keeps metadata learned during hydration apart from the scan results.
It fills missing display fields after classification and comes along on a routine
rescan while the ID, launch target and volume owner still match. A force scan clears the learned-metadata map and requires fresh hydration. For an accessible executable, a verified source fingerprint must also match; a changed file or a legacy entry without a fingerprint is hydrated again. Unavailable volumes can retain witnessed display metadata without reading a replacement target. Source metadata takes priority.

Previously discovered applications on a detached tracked volume remain in the
catalog with an unavailable indicator. Cache-first startup checks mounted volume
identities before presenting them; reconnecting a uniquely identified volume
allows its records to be refreshed at the new letter. Native actions check the
current serial before using a stored target, including after a letter is reused.

The More page requests icons for its destination previews, shown scenario apps,
and the exact Recently added rows it renders. Opening More directly after
cache-first startup does not require visiting an app's catalog category first.

## Related documentation

- [IPC and data](ipc-and-data.md)
- [Classification](classification.md)
- [Search](search.md)
- [Troubleshooting](troubleshooting.md)
