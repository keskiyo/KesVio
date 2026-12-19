# Privacy

KesVio has no telemetry, no account, and no server of its own. Nothing it learns about your machine
is sent anywhere. This file states exactly what it stores and what it sends, so the claim can be
checked rather than trusted.

## What KesVio stores, and where

KesVio stores each Windows user's data in `%LOCALAPPDATA%\keskiyo.kesvio`.
Choosing another installation drive changes where the program runs.

| Data                                                                                  | Location inside the user folder |
| ------------------------------------------------------------------------------------- | ------------------------------- |
| Catalog, learned metadata, icons, scan folders, shortcut and window state             | `data`                          |
| Favorites, scenarios, categories, launch history, tray pins and interface preferences | `EBWebView` local storage       |
| Diagnostic logs                                                                       | `logs`                          |
| Storage version and checksums of previous files                                       | `data\layout.json`              |

When upgrading from older builds, KesVio can copy documents from
`KesVioData\data` beside the program or from `%APPDATA%\keskiyo.kesvio`.
The originals remain for recovery. If both catalogs differ, choose which to restore.

The catalog describes software installed on the machine, and the launch history says which of it
you use. Both are ordinary personal data in the sense that they say something about you, which is
why they stay on the machine. Launch history orders suggestions and powers the
"Not launched for" filter. Launch counts also break ties between equally relevant results
in the catalog and Quick launch. Your preferences export includes this history.

The catalog also keeps tracked-volume identities and saved application records from disconnected
drives so they can be recognized when reconnected. Disconnecting a drive does not erase those
local records. A removable-drive scan offer does not upload information. After you choose a
folder, KesVio saves it in application discovery settings and starts scanning.

**Clear browser cache** asks WebView2 to clear its disk cache. The size shown
covers that cache alone. Favorites, history and scenarios stay in local storage.

Ordinary removal keeps your profile and removes active diagnostic logs.
**Delete the application data** also removes the local and roaming application
folders. Old `KesVioData` folders next to the executable and backups exported
elsewhere remain. Review those separately before disposing of a PC.

## What leaves the machine

Three things, all of them visible in the interface before they happen:

- **Update checks and downloads.** The updater requests
  `https://github.com/keskiyo/KesVio/releases/latest/download/latest.json` and, if you accept an
  update, downloads the installer from the same repository. GitHub sees and logs the request the
  way it logs any download: your IP address, the time, and the user agent. The request carries no
  catalog data, no machine identifier, and no account.
- **The WebView2 runtime.** If Microsoft Edge WebView2 is missing during installation, the
  installer downloads it from Microsoft.
- **Diagnostics you export yourself.** **More → Catalog Health → Advanced → Diagnostics log**
  writes a file where you choose, and **Preview redacted log** shows it first. Nothing is uploaded;
  the file goes wherever you send it. File paths, URLs and your account and computer names are
  replaced by placeholders, but application names remain and the replacement is best-effort, so
  read it before sharing.

Use **Check for updates automatically** in **Settings → Updates & links** to turn off automatic checks. **Check updates** remains available for manual checks.

## What KesVio does not do

- No telemetry, analytics, or crash reporting. The local launch history above is never sent
  anywhere.
- No account, sign-in, or licence check.
- No upload of your application inventory, and no online metadata or artwork enrichment.
- No advertising or tracking identifiers, and no third-party SDK inside the application.
- No reading of documents, browser data, or credentials. KesVio reads what it needs to find and
  launch applications: the registry uninstall keys, Start Menu shortcuts, the Steam library files
  and the folders you list for portable applications.

Folders you add for portable scanning are yours to choose. A network location works, and if you add
one, KesVio reads it over your network like any other folder.

## Children and legal basis

KesVio is a local tool with no service behind it. It processes no data on the maintainer's behalf,
so there is no controller to contact and no data subject request to make: the data is on your
machine and under your control.

## Questions

Open an issue at <https://github.com/keskiyo/KesVio/issues>. For anything security-sensitive, follow
[SECURITY.md](SECURITY.md) instead of a public issue.
