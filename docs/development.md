# Development and releases

**Owns:** Local development, repository workflow, verification gates, CI, performance checks, installer verification, and tag-only releases.

**Read this when changing:**

- development commands or toolchain pins;
- tests, boundary checks, CI, or audit gates;
- release workflows, versions, installers, or provenance;
- performance and native-smoke procedures.

**Main code:**

- `package.json` and `src-tauri/Cargo.toml`
- `scripts/`
- `.github/workflows/`
- `tests/`

**Main tests:**

- frontend and backend suites named below
- release-contract and boundary tests under `scripts/` and `tests/frontend/config/`
- native smoke and performance harness tests

**Related:**

- [Architecture](architecture.md)
- [Search aliases](search-aliases.md)
- [Security model](security.md)
- [Troubleshooting](troubleshooting.md)

## Verifying a downloaded installer

Three complementary checks for the downloaded artifact:

- `gh attestation verify KesVio_<version>_x64-setup.exe --repo keskiyo/KesVio`
  — GitHub's own record that this file was produced by `release.yml` in this
  repository, at a named commit. `release.yml` attests the installer after
  `verify-release-assets.ps1` has passed and before the release leaves draft.
- `Get-FileHash -Algorithm SHA256` against the published `SHA256SUMS.txt`, which
  the release workflow generates from the collected installer and
  `verify-release-assets.ps1` re-checks against that same file, so a stale or
  mismatched checksum fails the release rather than reaching the release page.
- The detached updater `.sig`, verified by `scripts/verify-updater-signature.ps1`
  against the public key in `tauri.conf.json`. The script unwraps the Base64-encoded
  Minisign documents and verifies the actual installer bytes. This is the same
  signature the in-app updater checks.

The checksum checks published-byte consistency; the attestation and signature establish provenance and integrity. They do not guarantee that
the file is safe or that SmartScreen or an antivirus will accept it. Antivirus
reports require review of the exact file, as described in
[Security Policy](../SECURITY.md#antivirus-detections).

## Repository workflow

Follow existing seams; do not add dependencies, broad package updates, comments
in production source, path aliases, global utility folders, raw Tauri imports
outside the approved integration modules, or relaxed checks without explicit
approval. [Architecture](architecture.md) states which layer owns what, and the boundary scripts in
`scripts/` fail the `contracts` job when a change crosses one — those are
the reference a clone actually carries.

New frontend behavior receives a lowest-level regression test. Frontend tests
use typed complete client fakes and query observable behavior. The accessibility and UX suites
share `tests/frontend/renderTestApp.tsx` and override only the methods they exercise. Rust unit tests
remain colocated where private crate contracts require them. Performance tests
assert bounded semantic work rather than wall-clock thresholds.

Development commands are defined by `package.json`:

```powershell
npm run dev
npm run tauri dev
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

`npm run verify` runs lint, formatting, typecheck, tests and the production build,
then checks the bundle, catalog diagnosis, documentation and boundaries. It does
not start either development server. `npm run verify:rust` checks formatting,
then runs Clippy with warnings denied and the Rust tests. Both Cargo commands
after formatting use `--locked`. The repository checks are also available as
`npm run verify:bundle`, `npm run verify:catalog-diagnose`,
`npm run verify:docs` and `npm run verify:boundaries`.

Formatting is owned by Prettier through `prettier.config.mjs` and `.prettierignore`.
`endOfLine` is `auto` because `core.autocrlf` is enabled on Windows checkouts while
the hosted runners are not; pinning it to `lf` would make `format:check` disagree
with itself across platforms. Generated files — `package-lock.json`, the golden
catalog baselines re-recorded by `serde_json`, `THIRD_PARTY_NOTICES.md`,
`.github/release-notes.md` and the SHA-pinned workflows — stay ignored so their
generators remain the only writers.

## Verification and releases

Before publication, synchronize the npm manifest and lockfile, Cargo manifest
and lockfile, and Tauri configuration to one version. Refresh the curated
release-note snapshot and the dependency notices when their inputs change.
Keep user documentation aligned with the shipped interface; historical release
references and third-party package versions are not application-version markers.

Run `scripts/verify-release-version.ps1` with the intended tag before packaging.
Tauri takes the installer version from `src-tauri/tauri.conf.json` and uses it
in the filename and Windows version metadata. After bundling, compare the
installer and application `FileVersion` and `ProductVersion` with that value.
The [Windows integration and updates](desktop-operations.md#windows-integration-and-updates)
section describes the setup and update screens.

Run native smoke in addition to the unit suite. Use the reference-machine
soak for extended diagnostics when included in the release plan. A blocked executable leaves native verification incomplete even when its
installer was bundled. A local build without the updater signature is not a
publishable release. Retain the failing command and the exact artifact hash;
do not reuse a scan verdict from another build or change security settings to
make a release check pass. The tag workflow below remains the publication path.

For frontend production changes run lint, formatting check, typecheck, relevant
tests, the full suite for shared behavior, and production build. For backend
changes run format,
Clippy with warnings denied, and relevant/full Rust tests:

```powershell
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

`CI Verify` (`verify.yml`) runs on pull requests and `master`:

- Separate Windows upgrade and rollback jobs for 0.6.1 and 0.6.2 using isolated profiles, as described
  under [Storage release checks](#storage-release-checks).

- frontend: `npm ci`, lint, formatting check, typecheck, coverage test run,
  production build and the entry bundle budget (`npm run verify:bundle`: the
  module entry named in `dist/index.html` must stay within 600 kB; lazy page
  chunks and the search package corpus are not counted);
- backend: tests on `windows-latest` and `windows-2022`, plus format and Clippy;
- MSRV: compile at the `rust-version` declared in `src-tauri/Cargo.toml`;
- contracts: frontend/platform boundaries, the `// SAFETY:` rationale beside
  every `unsafe` (`scripts/verify-unsafe-safety.ps1`), the documentation gate, catalog-diagnosis and release-script
  tests, dependency audit gates and the third-party license gate, including
  updater-signature fixtures, and the safety contract of the native smoke
  harness.

The frontend suite includes `tests/frontend/entities/app/search/catalogQuality.test.ts` for direct hits, function and model queries, editions and launch-count ties. The backend runs `src-tauri/src/catalog/classify/recovery/tests.rs` for classification regressions. Each labeled case must pass. These fixtures measure known examples, not population accuracy.

### Storage release checks

On the disposable GitHub-hosted Windows machine, the upgrade job runs the two executables under a temporary standard account. This keeps WebView2 automation out of elevated processes and gives the synthetic files the same ownership as a normal installation. The local verification script creates no accounts. Two separate first starts precede the upgrade. The candidate must leave protected roots unchanged. On a fresh account, Tauri in 0.6.1 creates an empty local application directory before WebView2 starts. The harness checks that it is empty and then verifies the protected roots again through migration, rollback and reopening.

For each release compare the installer destination, effective data and log roots, WebView2 profile and origin, migration versions and uninstall actions with the previous published build. Record the comparison against the candidate commit and installer SHA-256. Include a restart with saved preferences and a check that a normal update keeps them. Apply the [storage change policy](ipc-and-data.md#storage-change-policy).

When any of these contracts changes, run the following in disposable Windows profiles with synthetic records. Keep the result of each case, Windows and WebView2 versions, package hashes and sanitized before/after inventories. Distinguish an installed update from a test that launches a copied executable.

| Case                                    | Required evidence                                                                                                                                               |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean install, default and custom paths | Expected files after two starts, no unplanned writes outside the declared roots.                                                                                |
| Previous stable to candidate            | Installer and updater routes preserve the chosen install path, startup choice, preferences, backups, history, catalog metadata, scan settings and shortcut.     |
| Interrupted migration                   | A retry after each interrupted phase converges to the same data. Conflicting, unreadable or newer records remain recoverable.                                   |
| Isolation                               | A second account, a developer run and an unrelated sentinel outside the root remain unchanged. Test a redirected directory and a read-only source.              |
| Maintenance and uninstall               | Verify cache cleanup, update, uninstall with retention, explicit deletion and reinstall independently. Reinstall after deletion must not revive discarded data. |

Record failures and untested routes explicitly. Data loss, cross-user access, writes outside the agreed roots or an unverified recovery path block a storage change. Keep the current shipped behavior documented until its replacement passes these checks.

### Documentation gate

`scripts/verify-docs-links.mjs` reads this documentation set — the entry
documents plus the domain documents allow-listed in `.gitignore` — and fails the
`contracts` job on four things: a relative link whose target is missing, an
anchor no heading produces, a quoted `src/…`, `src-tauri/…`, `scripts/…` or
`tests/…` path that does not exist, and a link that would send a reader to a
git-ignored working file such as `.1localDocuments` or `docs/superpowers`. It
also checks that every `npm run …` named in the documentation exists in
`package.json`, and that the index routes to every allow-listed document. Its
own behaviour is pinned by `scripts/test-verify-docs-links.mjs`, which builds
throwaway repositories for each failure mode.

The same run also reads the maintainers' local instruction files named in the
script's `LOCAL_INSTRUCTIONS` list — git-ignored, so not part of the
repository — when they exist: their links and anchors, quoted paths whose first
segment exists on disk, `Name.md §N` section references and `npm run …`
scripts. A checkout without them, such as CI, passes unchanged.

A verification script is trusted only after it has been seen to fail: run a new
or changed one against a probe it must reject, and prefer a `scripts/test-*`
companion that keeps doing so. A script that shells out to a missing tool and
exits 0 checks nothing.

`scripts/run-native-smoke.ps1` is the native smoke run for a built executable
(`npm run tauri build` → `src-tauri/target/release/KesVio.exe`, or a
`cargo build --release --features tauri/custom-protocol` binary; a plain
`cargo build` binary is a dev-mode build that expects the Vite dev server). It
copies the executable into `%TEMP%\kesvio-smoke\<stamp>\App`, pre-creates
`KesVioData\data` to simulate an older installation, seeds an empty
catalog so the interface requests the ordinary startup scan, points the scan
settings at a fixture folder of copied System32 executables, and then proves
state from the log and the cache: the migrated data folder in the isolated local profile, the
tray icon, the volume watcher, a published generation with fixture records and
a `portable` snapshot, a visible `KesVio` window that `WM_CLOSE` hides while
the process lives, a second launch that exits and is forwarded to the first
(`Second instance forwarded to this process`), a warm restart that reuses the
cache (`previous generation=N`) with a stable scan, and unchanged per-user
and installed stores, the WebView2 profile under `EBWebView` included. Every
log assertion reads only the current smoke process's files, with time buckets
and segment sequences sorted numerically; process IDs do not imply start order. Every
build shares the `keskiyo.kesvio` identifier, so the smoke process would
otherwise open the installed copy's WebView2 profile — the `localStorage` that
holds the user's preferences — and prune them against the fixture catalog; the
harness launches it with `WEBVIEW2_USER_DATA_FOLDER` and `LOCALAPPDATA`
pointing inside its workspace. This isolates the WebView2 profile and keeps
the fixture folder outside the portable scanner's standard profile exclusions;
the harness records that the profile was created there.
Evidence is written to `.1localDocuments/native-smoke-<stamp>.json`. It stops
only the process it started, after checking its path lies in the workspace,
and deletes only that workspace; `scripts/test-run-native-smoke.ps1` holds it
to that. The installer, the signed update and tray clicks remain manual.

In CI, `scripts/test-upgrade-baseline.ps1` checks the pinned SHA256 digests of
the public 0.6.1 and 0.6.2 installers and extracted executables, using the single trusted baseline table in `tests/e2e/trusted-baselines.json`. Hosted CI runs each previous version in its own matrix job. It uses 7-Zip and a
Microsoft-signed WebDriver matching the installed WebView2 build. A missing
or mismatched prerequisite fails the job. The candidate is built without
packaging or signing. When changing the baseline, verify both hashes and
update the job label and migration assertions together.

The upgrade check uses a trusted previous executable at `KESVIO_PREVIOUS_APP`,
the candidate at `KESVIO_E2E_APP` and a matching `KESVIO_E2E_DRIVER`.
Run `node --test tests/e2e/upgrade.e2e.mjs` with KesVio closed. It uses a temporary
WebView2 profile, checks primary and backup preferences, replaces only the copied
executable and reopens it ten times. Each restart samples private bytes, icon count
and document size after a refresh. It compares both portable fixtures by ID
and path, plus custom category assignments, saved filters, launch history,
favorites, scenarios and tray pins. The test switches back to the previous EXE,
then reopens the candidate. It checks shared preferences and compares the inactive
legacy documents byte for byte. Scan settings keep all old fields, including
unknown extras; only the normalized fixture-volume binding may be added. The
binding and tracked mounted volume must both match the independently captured fixture drive serial before the candidate starts, and settings remain byte-stable on subsequent
restarts. The synthetic assertion tests reject missing or wrong bindings.

For the 0.6.2 in-place layout, also set `KESVIO_PREVIOUS_VERSION=0.6.2`
and `KESVIO_PREVIOUS_SHA256` to the independently verified digest of the explicit
previous executable. The old release migrates the schema-12 beside-executable seed itself and produces its own layout receipt before in-place upgrading. The same command checks storage in LocalAppData, including
hidden marks, window and shortcut preferences, while retaining a pre-upgrade
snapshot. Rollback opens a disposable copy of the upgraded profile; the candidate
snapshot is restored before re-opening. This is **not** a supported in-place
downgrade: the old scan-settings writer can discard the new volume bindings.
No startup registration changes are tested on the host. The isolated run
bypasses interactive source selection and does not exercise NSIS or signature checks.

### Desktop E2E smoke

`npm run test:e2e` drives the real window through WebDriver
(`tests/e2e/smoke.e2e.mjs`, `node:test` plus `webdriverio`): the window opens,
the startup scan of a fixture folder renders app cards, **Ctrl+F** selects the
search field, a query makes the best-match row name the app **Enter** would open and
**↓**/**↑** move between the field and the cards (Enter itself is not pressed,
so no real program starts), a card's actions menu opens and closes, Settings lists the global
shortcut, and the title bar's Back button restores the visit and scroll position
from More. **Top** returns to the start without shifting the search shortcut.
At desktop width, More shares the catalog toolbar, and its destinations use the
single title-bar Back button. Ctrl+F
from More focuses the catalog search. The Filters button is available at the right edge of catalog search before typing and remains available after clearing the query.
The header remains clickable after revealing the shortcut control and resizing to
the minimum window. At that width, the More actions stack before the catalog
views, a long unrecognised app name wraps, and its category control fits the card
without horizontal overflow. At 900 px, the More actions and catalog cards each
use two columns. In a compact window, **View all** opens the complete category
and **Back** restores the overview's scroll position. The per-user and
installed stores stay untouched. The test blocks launch and close requests
from the test window and fails if it attempts either. It reuses the
native smoke isolation (`tests/e2e/workspace.mjs`): a copy of the executable in
`%TEMP%\kesvio-e2e\<stamp>\App` beside a pre-created `KesVioData`, its own
WebView2 profile and `LOCALAPPDATA`, the workspace removed afterwards unless
`KESVIO_E2E_KEEP` is set. It refuses to start while any KesVio or dev instance
runs, because the single-instance guard would end the test app.

One-time setup on a developer machine, outside the repository's dependencies:
`cargo install tauri-driver --locked`, and the `msedgedriver.exe` whose version
equals the installed WebView2 runtime, placed at
`src-tauri/target/e2e/msedgedriver.exe` (or named by `KESVIO_E2E_DRIVER`).
Build the executable with `npm run e2e:build` (frontend build plus
`cargo build --release --features tauri/custom-protocol`), or point
`KESVIO_E2E_APP` at another one. Use the same WebView2 build for the Microsoft-signed
driver; keep development drivers in ignored target directories and verify the
publisher and version before using them. The real-window suite requires a
standard user and no other KesVio instance. It uses synthetic fixture apps and
blocks real application launch and close requests. It does not certify physical
drive removal, actual elevated execution, or a signed installer update.
The suite is local only: it is not part of
`npm test`, `npm run verify` or any workflow, because the hosted runners carry
their own WebView2 version and the driver must match it.

`scripts/measure-performance.ps1` is the performance baseline protocol: it
records the commit, machine, OS, WebView2, node and rustc versions, runs the
ignored `catalog::golden::timings::stage_timings` (p50/p95 over 11 samples of
the cached-startup pipeline stages on the pinned 2000-record corpus, printed
as one `KESVIO_PERF` JSON line, release profile by default) and
`vitest bench --run tests/perf` (search ranking on a seeded 2000-record
catalog), and writes `.1localDocuments/perf/perf-<stamp>.json`. Bench files
under `tests/perf/` are never part of `npm test` and assert no threshold; a
regression is judged by comparing artifacts of the same profile and machine.
The separate warm-search test checks top-eight parity and a coarse time limit during normal tests. In PowerShell, set `$env:KESVIO_SEARCH_BUDGET='1'` and run `npm test -- tests/frontend/entities/app/search/searchPerformance.test.ts` in isolation for p95 limits of 10, 25, 50 and 100 ms at 500, 2000, 5000 and 10000 synthetic records. Remove the environment variable before parallel runs. This measures ranking only.

The log line `Frontend ready: N ms after the window was prepared` is the
clock for the native cached-startup measurement.

`THIRD_PARTY_LICENSES.txt` is the license text that ships with the installer,
distinct from `THIRD_PARTY_NOTICES.md`, which is the human-readable inventory.
It is generated by `scripts/generate-third-party-licenses.ps1` from
`npm ls --omit=dev --all` and from `cargo tree -e normal,build --target
x86_64-pc-windows-msvc`, takes each package's text from what upstream actually
ships, falls back to `scripts/license-texts/` for packages that ship no license file,
and fails rather than emitting a package with no license at all. Identical
texts are printed once and referenced by id. MPL-2.0 dependencies get a source
availability section naming the repository each one is obtained from, which is
what section 3.2 requires of a distributor of executables.
`scripts/verify-third-party-licenses.ps1` regenerates the file and fails on
drift, so a lockfile change cannot leave the bundled texts describing the
previous dependency graph. `bundle.resources` in `tauri.conf.json` maps the file
into the installed directory.

The signed updater-signature fixtures under `src-tauri/tests/fixtures/` are
byte streams, not text. `.gitattributes` marks that directory `binary` so a
checkout with `core.autocrlf` enabled cannot rewrite line endings and invalidate
the detached signature; `test-verify-updater-signature.ps1` also compares each
fixture against its size in the index and names that failure explicitly.

The same file pins `tests/search-aliases/fixtures/`, `golden/` and `ipc/` to
`text eol=lf`. Those fixtures are recorded by generators that write LF and are
compared byte for byte, so a CRLF checkout turns an unchanged fixture into a
failing snapshot — which is how the alias index snapshot failed on a Windows
runner while passing locally.

`.node-version` pins Node.js for local builds and CI. The `engines.node` field
in `package.json` gives the minimum version for development and tests.
Vitest workers disable Node.js Web Storage so jsdom supplies isolated browser
storage during tests.
`rust-toolchain.toml` pins Rust `1.96.0`. Cargo verification uses `--locked`.
The separate MSRV job builds with Rust `1.90.0`, the declared minimum for the
current Tauri stack.

Release preparation also provides `scripts/run-release-soak.ps1`.
It binds to one exact application PID, executable path and UTC process creation time, records operator-confirmed
Refresh/Cancel outcomes separately from aggregate log milestones, samples memory, handles, threads and CPU during the idle/watcher window, and writes
local evidence under `.1localDocuments` with start/end source and executable fingerprints. Supply only the explicitly isolated log directory; without one no logs are read. It never controls or terminates the target
process. This record is reference-machine evidence, not a replacement for CI or the
clean Windows acceptance matrix.

Runtime `npm audit --omit=dev --audit-level=high` admits no exceptions. High or
critical development-only advisories require dated entries in
`.github/npm-audit-exceptions.json`; stale or undocumented exceptions fail CI.
`scripts/verify-npm-audit.ps1` rejects registry errors, missing vulnerability
reports and entries without an advisory chain. Retry a failed registry request
before evaluating the reported advisories.
The Rust side follows the same rule: every advisory ignored in
`src-tauri/.cargo/audit.toml` sits under a `reviewBy` date, and
`scripts/verify-cargo-audit-ignores.ps1` fails the `contracts` job and the weekly
security audit once that date has passed or an entry has none
(`scripts/test-verify-cargo-audit-ignores.ps1` pins the gate).

Release is tag-only: a `v*` tag on the exact `master` SHA triggers
`release.yml`. The latest master-push `CI Verify` run for that SHA must be
completed successfully before the tag build starts. The public GitHub Actions
workflow-run API is read without requesting additional token permissions;
missing, failed, pending, malformed, or inaccessible status blocks publication. The run response requires exact scalar fields and unique numeric run numbers before latest-run selection. Retry the
release workflow after CI succeeds, rather than moving the tag. Version values
must agree across npm/Cargo manifests, lockfiles and `tauri.conf.json`.
The tag workflow independently reruns critical gates — lint, formatting,
both boundary scripts, the frontend and locked Rust suites, catalog-diagnosis,
build, and third-party license checks. It builds and signs the NSIS bundle with
locked Rust dependencies, verifies its detached updater signature against the
configured public key, and creates/verifies `latest.json`. Draft cleanup requires exact tag and expected title; an ambiguous draft or incomplete list blocks cleanup before any delete. Each failed native
upload stops the workflow, and the draft must contain all five nonempty uploaded
assets (installer, detached signature, manifest, checksum, SBOM) with matching
sizes and SHA-256 digests of the verified local files before it is published.
The workflow-contract tests exercise the actual shell blocks with
synthetic API results and failed upload responses. Draft cleanup validates all pages and unique numeric IDs, exact tag/title/draft, duplicate JSON members, and the same exact record on a fresh GET before deletion. Publication validates raw JSON draft and asset types, duplicate members, and all required local digests before marking the release published; ambiguous data fails closed.

It also publishes `KesVio_<version>_sbom.cdx.json`, a CycloneDX 1.5 inventory of
the npm runtime packages and the normal Windows x64 Cargo dependency graph,
written by `scripts/generate-sbom.ps1` using `npm ls --omit=dev` and Cargo.
The bundled license inventory is broader: it also covers Cargo build dependencies
(`npm sbom --omit=dev` drops react, which the lockfile also reaches through
development tooling). `verify-release-assets.ps1`
refuses a release without it and `scripts/test-generate-sbom.ps1` pins its
content in the `contracts` job. Runs for one tag are serialized by a
`concurrency` group that never cancels a run already publishing.
Published tags are immutable; corrections use a new patch version. The project
source is MIT-licensed; third-party notices are recorded in
`THIRD_PARTY_NOTICES.md`.

## Runtime measurement

`scripts/measure-runtime.ps1` prints one JSON line with two identity-bound samples. Pass the
exact PID, executable path and UTC process start time for either dev or release:
`-ProcessId <PID> -ProcessPath <EXE> -ProcessStartTimeUtc <ISO UTC timestamp>`.
Use only an isolated run's explicit `-LogDirectory <folder>` for timestamped startup
and scan milestones. It includes KesVio and its own WebView2 descendants (not
applications launched by KesVio), marks unavailable CIM evidence incomplete, and
omits total memory and CPU when attribution is incomplete. CPU is an endpoint-matched
sampled process estimate normalized by
elapsed monotonic time and logical processor count, and requires unchanged process
identities at both sample endpoints. Processes born and terminated within an interval
are not included; this is not continuous process-tree CPU accounting. Estimated and
unavailable intervals are counted separately. Record private bytes, working set, handles, threads,
sample timestamps and the source/executable fingerprint. The source fingerprint is
the checkout at measurement time, not proof of which source built the executable.
Compare equivalent workloads and profiles; synthetic tests assert arithmetic and
attribution, not machine-specific timings or memory targets.

## Search-alias maintenance

The alias corpus has its own generation, audit, diagnosis, and benchmark workflow. Follow [Search aliases](search-aliases.md#alias-sources) rather than duplicating those commands here.

## v0.6.3 release checks

[KesVio v0.6.3](https://github.com/keskiyo/KesVio/releases/tag/v0.6.3) was published on 26 December 2026 from [`c757a5e`](https://github.com/keskiyo/KesVio/commit/c757a5e364261472eaa8ab8eed6e58c530e02246).
[CI Verify](https://github.com/keskiyo/KesVio/actions/runs/51964631325) passed all seven jobs, including isolated upgrades and rollbacks from 0.6.1 and 0.6.2.
The [Release workflow](https://github.com/keskiyo/KesVio/actions/runs/51967494251) published five assets.

- The Windows x64 installer `KesVio_0.6.3_x64-setup.exe` is 8,201,711 bytes. Its SHA-256 is `7d90ad054654ab91ec8f80999ab412cc5ef930b9dfdcd1f4bfdeddc3e7c7464b`. This digest applies only to the published binary.
- All five public downloads matched the sizes and digests reported by GitHub. The installer matched `SHA256SUMS.txt`, its detached updater signature and the build attestation. The CycloneDX SBOM identifies version 0.6.3.
- At publication the stable updater endpoint served the same [manifest](https://github.com/keskiyo/KesVio/releases/download/v0.6.3/latest.json) as the tag. Both Windows targets referenced the same installer and signature. The release page and manifest included the curated notes and changelog.
- A per-user installation updated from 0.6.2 through the title bar and restarted in the original directory. The executable and uninstall entry reported 0.6.3. A [second update check](troubleshooting.md#update-or-installer-verification-issue) confirmed the installed version was current.

## Related documentation

- [Architecture](architecture.md)
- [Search aliases](search-aliases.md)
- [Security model](security.md)
- [Troubleshooting](troubleshooting.md)
