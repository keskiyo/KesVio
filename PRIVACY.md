# Privacy

KesVio has no telemetry, no account, and no server of its own. Nothing it learns about your machine
is sent anywhere. This file states exactly what it stores and what it sends, so the claim can be
checked rather than trusted.

## What KesVio stores, and where

KesVio keeps its files in a `KesVioData` folder beside the executable whenever that location accepts
writes, and falls back to your Windows user profile when it does not.

| Data                                                                                                   | Location                                                         |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Application catalog cache: names, executable and shortcut paths, icons, categories, your marks         | `KesVioData\data\apps-cache.json`, or `%APPDATA%\keskiyo.kesvio` |
| Window size and position                                                                               | `KesVioData\data\`, or `%APPDATA%\keskiyo.kesvio`                |
| Global shortcut, scan folders                                                                          | `KesVioData\data\`, or `%APPDATA%\keskiyo.kesvio`                |
| Interface preferences: card density, ordering, favorites, scenarios, tray pins, saved filters, updates | WebView2 local storage for the application                       |
| Launch history: how often and when last you started each app through KesVio                            | WebView2 local storage for the application                       |
| Diagnostics log                                                                                        | `KesVioData\logs\`, or `%LOCALAPPDATA%\keskiyo.kesvio\logs`      |

The catalog describes software installed on the machine, and the launch history says which of it
you use. Both are ordinary personal data in the sense that they say something about you, which is
why they stay on the machine. The launch history only orders suggestions and powers the
"Not launched for" filter; it is included in a preferences export you create yourself.

The catalog also keeps tracked-volume identities and saved application records from disconnected
drives so they can be recognized when reconnected. Disconnecting a drive does not erase those
local records. A removable-drive scan offer does not upload information. After you choose a
folder, KesVio saves it in application discovery settings and starts scanning.

Uninstalling always removes the application, its Startup shortcut, its registry state and the
diagnostics logs. Your catalog and preferences are removed only if you tick **Delete the application
data** in the uninstaller.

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
