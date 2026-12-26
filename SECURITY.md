# Security Policy

## Reporting a vulnerability

Report privately through GitHub, not in a public issue: open the
[Security tab](https://github.com/keskiyo/KesVio/security) and choose **Report a vulnerability**.
That opens a private advisory visible only to you and the maintainer.

Please include the KesVio version, your Windows build, what you did, what happened, and what you
expected. A crash needs the steps that reproduce it; a data-handling issue needs the file or
registry path involved. Diagnostics from **More → Catalog Health → Advanced → Diagnostics log** help, but read
the export first and remove anything you do not want to share.

Expect a first reply within a week. If a report is confirmed, the fix ships in a new patch release,
because published tags are never moved or replaced. You will be credited in the advisory unless you
ask otherwise.

## Supported versions

Only the latest release receives fixes. KesVio is a single-branch desktop application with an
in-app updater; there are no maintained release lines behind the current one.

## In scope

- Code execution, privilege escalation, or persistence caused by KesVio.
- Anything that lets a value KesVio reads — a registry entry, a shortcut, a filename, an update
  manifest — reach execution as a command, path, or argument.
- Bypassing update signature verification, or any path that installs an unverified package.
- Leaking file paths, command lines, credentials, or user data through the webview, logs, exported
  diagnostics, or the network.
- Loss or corruption of the catalog cache or of saved preferences.

## Out of scope

These are known properties of the project, documented in the
[technical security model](docs/security.md). Reports about
them will be closed as intended behaviour:

- **The installer is not Authenticode-signed.** There is no code signing certificate behind this
  project, so SmartScreen warns on first run. Verify a download with `SHA256SUMS.txt` and the build
  provenance attestation published with every release instead.
- **KesVio enumerates and can terminate processes**, and launches applications and installers
  through the shell, including **Run as administrator**, which uses the Windows Shell’s elevation verb; Windows/UAC policy decides whether and how to prompt. These are documented features the user triggers.
- **If Force close after 5 seconds is enabled, Scenario close can terminate applications that
  ignore a close request**, which can discard unsaved work. New scenarios default to graceful close, and
  the selected policy is stated in the interface before the action runs.
- Findings that require an attacker who already has code execution or administrator rights on the
  machine.

## Antivirus detections

Antivirus engines may flag an unsigned binary through heuristic or reputation-based detection.
A detection is not automatically a false positive: each report needs review of the exact file.
Report it privately using the process above, including the release version, download URL, file
SHA-256, antivirus product and detection name. Check the checksum and build provenance against the
same release; these establish the file's origin, not that it is safe. Suspected false positives can
also be submitted to the antivirus vendor for analysis.

## What the project already does

- The webview is untrusted. For catalog actions, Rust resolves IDs against trusted state and
  checks the expected identity where required. Display paths cannot select execution targets.
  Internal command lines and raw upstream errors stay on the native side.
- KesVio has no dedicated software removal operation and never executes a registered uninstall command through the Uninstall action; it opens Windows Settings.
- Windows APIs live behind `src-tauri/src/platform/windows/`, enforced by
  `scripts/verify-platform-boundaries.ps1`.
- Releases are built by `.github/workflows/release.yml` on GitHub-hosted runners, and each installer
  is published with a minisign updater signature, a SHA-256 checksum, and a build provenance
  attestation. The updater verifies the signature against the public key in `tauri.conf.json`
  before installing anything.
- GitHub Actions are pinned by commit SHA, and dependency advisories are triaged by `.github/workflows/security-audit.yml`. GitHub secret scanning and push protection are repository settings managed separately from the checked-in workflow.

KesVio is local-first: no telemetry, no accounts, and no catalog uploads. Its direct update traffic uses this repository’s Releases. User-selected network folders and external browser/Shell actions are separate; see the [privacy policy](PRIVACY.md).

Implementation trust boundaries and native capability constraints are documented in the
[technical security model](docs/security.md).
