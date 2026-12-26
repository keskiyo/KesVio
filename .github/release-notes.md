KesVio finds and launches desktop, Microsoft Store, Steam, and portable apps on your PC.

## [Download KesVio 0.6.3 for Windows x64 (.exe)](https://github.com/keskiyo/KesVio/releases/download/v0.6.3/KesVio_0.6.3_x64-setup.exe)

## Highlights

This reliability release focuses on catalog discovery, removable drives, safe application operations, preference recovery and keyboard-friendly navigation. Supported existing catalog and preference formats are preserved during upgrade.

## Changed

- Remember explicitly selected removable drives by their volume identity, not just a drive letter. Reconnecting an unambiguously identified, readable drive restores its applications without resetting the catalog. Removing and re-adding a scan folder selects a different physical volume; offline records retain their saved organization.
- Present clearer catalog maintenance choices, tighter narrow-window layouts, stronger keyboard focus and more accessible dialogs.
- Keep saved filters available at the right edge of catalog search, even with no query or presets. The active preset appears beside the match count; the trigger stays neutral and the joined controls share a continuous search focus outline.
- Reduce repeated comparison and normalization work when sorting apps and merging duplicate catalog entries, without changing their order or identity.
- Reveal long Favorites, Hidden, publisher and version-group lists in batches; counts and bulk actions still include the complete list.
- Make selection counts clear when a scenario picker search changes. Preserve selected applications across searches.
- Record more reliable release and diagnostic checks without adding telemetry or dependencies.

## Fixed

- Protect portable app identity, metadata and icons across drive changes and partial scans; do not launch a different file that happens to occupy an old drive letter.
- Recognize ISORUN as a system utility, without classifying unrelated ISO tools by name alone.
- Prevent stale catalog, delta, hydration, updater and tray responses from replacing current state.
- Preserve settings and backups on failed writes, reject unsupported future formats, and avoid reporting a failed import or restore as successful.
- Prevent a stale scenario entry from matching an unrelated application by name; resolve and verify the current target before native operations.
- Close only processes matching trusted targets and original process identities, preserving unrelated newly launched processes and separate application versions.
- Keep folder removal controls and confirmations disabled during a settings save, so an action cannot be silently discarded.
- Preserve known portable records and Steam libraries when transient read failures prevent a complete scan; show the source as stale instead of reporting a successful inventory.
- Keep bounded automatic scan retries responsive and prevent a cancelled scan from scheduling a stale retry.
- Prevent Undo from resurrecting removed categories or reporting a reversal against a moved application as successful. Preserve a scenario's later run timestamp.
- Keep hidden, auxiliary and unavailable applications out of native tray launch actions; refuse stale target selections.
- Block scenario close targets that overlap known executable images launched by the same scenario, including distinct shortcuts to the same executable.
- Avoid implicit mapped-network probes in application details and folder actions, and redact demonstrated path patterns more reliably in exported diagnostics.
- Preserve the last committed catalog when scan settings are missing with volume history, malformed, conflicting or unreadable; show a safe recovery error instead of using guessed defaults.
- Preserve unseen records after a same-volume drive-letter change until a complete scan proves they are absent. Distinguish stale source health from unrelated successful background scans.
- Validate supported stored preferences before accepting or rotating a local backup. Keep recovery warnings after restarting when the backup-status marker can be saved.
- Report unverifiable close targets as failures, not falsely idle; compare exact Unicode executable paths using Windows ordinal matching.
- Keep keyboard focus inside a remaining dialog after deleting a saved filter, and associate confirmation and risk messages with their dialogs.
- Preserve older portable preference identities across a trusted, unambiguous cache migration. Cache schema 13 is readable by this version.

## Interface and usability

- Restore only the reviewed hidden search matches, with an explicit count and stable keyboard focus; clarify auxiliary-tool promotion and installer/document action labels.
- Reveal newly created scenarios even under active filters, wrap long scenario names, and keep each risky close-target confirmation keyboard-accessible without changing close behavior.
- Put backup actions before the scope reference, show file-read and operation feedback beside the relevant control, and preserve focus without altering backup contents or restore semantics.
- Clarify source health and long scan-change lists, keep manual disclosure choices, and show diagnostics progress beside its controls.
- Simplify Settings by removing redundant section shortcuts and compacting project links; keep outlined secondary cache actions and existing catalog focus navigation.
- Keep primary utility rows aligned at a stable height as version branches expand or collapse; later rows shift only by the tallest open branch. Long row titles use one line with a full-name tooltip.
- Keep primary and older-version rows compact and inline. At narrow card widths, the main row actions use icons with full tooltips and accessible names; the version count and menu stay visible. Wider cards retain text labels.
- Center search controls where space permits. Keep **Top**, with its arrow and label, in a reserved slot beside refresh on desktop and at the right of the status row on narrow catalog windows, so search does not shift.
- Use matching compact header actions for Hidden and Scenarios; adapt backup, health, settings, and Favorites layouts to their available content width.

## Install

1. Download `KesVio_0.6.3_x64-setup.exe` above and run it. Setup installs for the current user. Windows SmartScreen may show a reputation warning because the installer lacks an Authenticode signature.
2. If Microsoft Edge WebView2 is missing, its bootstrapper downloads it from Microsoft.

**Before upgrading:** With KesVio closed, make a separate backup of your current profile at `%LOCALAPPDATA%\keskiyo.kesvio`, if present, and any older `KesVioData\data` folder beside the program or `%APPDATA%\keskiyo.kesvio` files. If prompted to restore, choose the copy you used; select **Cancel** if unsure. Keep the originals until you have checked your catalog and settings. To roll back, restore the pre-upgrade profile rather than opening the updated profile with an older build.

Use the title bar notice or **Settings → Updates & links → Check updates** to update an installed copy.

<details>
<summary>Verification and technical files</summary>

- The in-app updater uses the [manifest](https://github.com/keskiyo/KesVio/releases/download/v0.6.3/latest.json) and the [detached signature](https://github.com/keskiyo/KesVio/releases/download/v0.6.3/KesVio_0.6.3_x64-setup.exe.sig).
- Compare the installer hash with `Get-FileHash KesVio_0.6.3_x64-setup.exe -Algorithm SHA256`. [SHA-256 checksums](https://github.com/keskiyo/KesVio/releases/download/v0.6.3/SHA256SUMS.txt)
- The SBOM lists npm runtime and Windows x64 Rust normal dependencies. [Dependency inventory](https://github.com/keskiyo/KesVio/releases/download/v0.6.3/KesVio_0.6.3_sbom.cdx.json)
- Verify build provenance with `gh attestation verify KesVio_0.6.3_x64-setup.exe --repo keskiyo/KesVio`.
- GitHub provides source archives for inspecting the code at this release tag.

</details>