# UI and workflows

**Owns:** Stable interaction contracts for navigation, settings, More, dialogs, scenarios, saved filters, feedback, keyboard use, and accessibility.

**Read this when changing:**

- Settings, More, Catalog Health, or Backup & Restore;
- dialogs, focus restoration, confirmations, or the navigation drawer;
- scenarios, saved filters, command palette, or catalog utility views;
- keyboard, screen-reader, forced-colors, or responsive behavior.

**Main code:**

- `src/pages/`
- `src/widgets/`
- `src/features/`
- `src/shared/ui/` and `src/shared/hooks/`

**Main tests:**

- `tests/frontend/pages/`
- `tests/frontend/widgets/`
- `tests/frontend/features/`
- `tests/frontend/app/App.test.tsx`

**Related:**

- [Architecture](architecture.md)
- [IPC and data](ipc-and-data.md)
- [Search](search.md)
- [Desktop operations](desktop-operations.md)
- [Troubleshooting](troubleshooting.md)

**Contents:** [Interaction contracts at a glance](#interaction-contracts-at-a-glance) ·
[Scenario editor lists](#scenario-editor-lists) ·
[Catalog density and badges](#catalog-density-and-badges) ·
[Artifact placement](#artifact-placement) ·
[Category presentation](#category-presentation) ·
[Catalog Health and Settings](#catalog-health-and-settings) ·
[First-run catalog state](#first-run-catalog-state) ·
[Scenario picker](#scenario-picker) ·
[Destructive confirmations and focus](#destructive-confirmations-and-focus) ·
[More and catalog utility pages](#more-and-catalog-utility-pages) ·
[Scenario launcher](#scenario-launcher) · [Favorites](#favorites) ·
[Application information](#application-information) ·
[Saved catalog filters](#saved-catalog-filters) ·
[Effective classification and drive placement](#effective-classification-and-drive-placement) ·
[Scenario close policy](#scenario-close-policy) ·
[Drive-triggered scenarios](#drive-triggered-scenarios) ·
[Scenario import](#scenario-import) ·
[Keyboard, screen reader and forced colors](#keyboard-screen-reader-and-forced-colors)

## Interaction contracts at a glance

**Go back** at the left of the title bar returns to the previous section in the current
session. Opening a dialog or editing a search within a section does not add a
visit. The arrow keeps its place and is disabled until a previous section is
available. Returning restores the scroll position for that visit. Scan
progress is shown below the search field or beside the title in the compact
toolbar. More, Settings, Scenarios, Catalog Health and Backup & Restore have
a compact toolbar whose search button opens the full catalog and selects the
query. The catalog and its app lists keep the search field in view. At wide desktop widths (1280 px and up, fine pointer), secondary views center the search and refresh controls together. All Apps and medium desktop widths keep a stable left-aligned layout with space for status. Applying or clearing a filter and showing the Top action do not change the search geometry within a view.

Search results are grouped in category order. The **Enter** row above the results
shows the full name of the highest-ranked launch target once ranking has caught
up with the typed query. The header also announces the target to screen readers.
**Enter** launches through the same path as a click, including installer
confirmation. A disconnected drive is skipped when another ranked result is
available. Arrow keys move between launch targets by their position on
screen and step over a card that is still launching. Held Enter and Ctrl+Enter
do not repeat a launch, and a pending launch blocks another search submission
for the same application. The shared reservation is recorded in
[Desktop operations](desktop-operations.md#native-launch-and-close).

Catalog and Quick launch ignore Shift+Enter, Alt+Enter and repeated Enter. Holding a launcher shortcut does not toggle it repeatedly. Launching keeps the card title and version in place. One small icon indicator appears after 280 ms. The top progress line remains exclusive to scans. Only errors and cancellations require launch notifications.

| Keys                       | Where it works                                      | Action                                                                            |
| -------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Alt+←** / **Mouse Back** | outside text fields and dialogs                     | return through the title bar history                                              |
| **Win+Shift+Q**            | anywhere in Windows; editable in Settings           | restore the current page and scroll position after hiding or minimizing           |
| **Enter**                  | the search field, while a query has matches         | launch the best match named in the status line                                    |
| **Ctrl+Enter**             | the search field, a focused card, Quick launch      | run as administrator where the ⋮ menu would offer it, otherwise explain why not   |
| **↓** / arrows             | the search field / a focused card                   | move to the first card / move between cards; ↑ from the top row returns to search |
| **Ctrl+F**                 | the window, unless a dialog is open; not with Shift | select the search field, switching to the catalog if needed                       |
| **/**                      | the window, outside a text field and dialogs        | focus the search field                                                            |
| **Ctrl+K**                 | the window; closes its own launcher                 | toggle Quick launch                                                               |
| **Ctrl+Shift+K**           | the window; closes its own launcher                 | toggle the scenario launcher                                                      |
| **Ctrl+Z**                 | outside a text field, while an entry is undoable    | undo the last preference transaction                                              |
| **Ctrl+P**                 | the window                                          | swallowed; the webview never prints                                               |
| **Escape**                 | the topmost dialog only                             | close it and restore focus                                                        |
| **Enter** / **Space**      | a sidebar category                                  | open it / pick it up for keyboard reordering                                      |

| ⋮ menu item              | Offered for                                                                                                                 | Not offered for                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| **App info**             | every record                                                                                                                | —                                                     |
| **Run as administrator** | executables and shortcuts at once; an AppUserModelId once Windows confirms its `runas` verb                                 | `steam:` links, hidden apps, installers and documents |
| **Open folder**          | executables, shortcuts and Windows Start Apps                                                                               | packaged Store app ids, installers and documents      |
| **Copy path**            | every record that is not an installer or document                                                                           | installers and documents, whose row shows the folder  |
| **Move back**            | a tool the user promoted out of Auxiliary tools; names "to Auxiliary tools" on hover or focus                               | everything else                                       |
| **Uninstall**            | an installed program with a registered uninstaller; opens Windows Settings; disabled as **Uninstall unavailable** otherwise | installers, documents and hidden records              |

Details and the reasons behind each row live in the sections below:
[More and catalog utility pages](#more-and-catalog-utility-pages) for the menu,
[Keyboard, screen reader and forced colors](#keyboard-screen-reader-and-forced-colors)
for modal layering.

## Scenario editor lists

Category and scenario names use `src/shared/ui/InlineNameEditor.tsx`. Enter
saves and Escape cancels outside IME composition. A rejected name keeps the
editor open, returns focus to the input and announces the error. Each caller
supplies its own labels and validation.

Launch and close tiles share the icon, label and removal control in
`src/features/manage-scenarios/ui/ScenarioTileContent.tsx`. The surrounding
tiles own their list-specific interactions.

A scenario's launch and close lists keep one row of tiles on screen and hold the
rest behind a count and a control that opens them. Which tiles fit is read from
where the browser actually placed them rather than calculated from widths, so
the count follows the window as it is resized and the row never wraps to a
second line while collapsed. The list itself never changes size — it always
fills its container — so `useTileRowLimit` observes every tile as well (a tile
taking its styles, an icon arriving, an entry added all move the break) and
keeps a measurement only when it says something new, so the observer cannot
drive a render loop. Every tile stays in the list and stays laid out
whatever is hidden — a reading taken from a list that had already been shortened
would only confirm the shorter list and take another tile away on each pass —
and the ones past the first row are clipped by height and removed from the focus
order rather than unmounted. The run dialog never collapses: it states what is
about to happen, so it may not hide half the answer.

## Catalog density and badges

Group previews display the first four distinct icons and the total number of apps.
Ordinary icons keep their aspect ratio without an extra background. Group labels
reserve the same two lines as app labels.

Tile names occupy up to two lines in every density. Tiles within a density keep
the same height; longer names retain their full accessible name and tooltip.

In the dark theme, compact and desktop search use the same inset surface and
focus outline. Only All Apps shows global totals when the search is empty.
Scan progress and search feedback take precedence. Card icons use a neutral
backplate, while selection in Quick Launch includes a left marker and the
Enter indicator. Category colours and the current page remain distinct.

Catalog tile geometry is owned entirely by the `--app-card-*` tokens in
`src/app/styles/index.css`, never by a size class on a card. `.app-card-grid`
lays out `repeat(auto-fill, var(--app-card-width))`, so the column count follows
the window at any tile size. Settings offers three presets — Comfortable,
Compact and Dense — and `App.tsx` stamps the choice as `data-density` on
`.app-shell`; each preset block redefines the whole token set rather than a
subset, because a partly-defined preset would inherit comfortable sizes and
overflow its own shorter card. Compact and Dense hide the version line through
`--app-card-version-display`, which keeps the element and its tooltip in the
tree. A passive badge on the lower-right corner of the app icon identifies
Steam, Battle.net, Microsoft Store and portable entries; ordinary Windows
entries have no badge. It is drawn through the `badge` slot of `CardIcon`, so it
follows the icon at every density and overhangs its corner by
`--app-card-platform-badge-inset`; it used to be pinned to the lower-left corner
of the card, which is where the centred name runs, and hid the first letters of
long names. Steam games and
the trusted Valve Steam client use the Steam classification. Steam and
Battle.net use a gamepad mark, Microsoft Store uses a shopping-bag mark, and
portable entries use a USB-drive silhouette. Every glyph is monochrome white;
the tooltip retains the specific source identity. Badge artwork performs no
runtime network request. A
same-generation hydration patch carries the derived
platform when executable metadata identifies Battle.net after the initial
snapshot. The density setting keeps its copy beside the icon and aligns its
segmented control to the right on the row below.
`tests/frontend/styles/card-density.test.mjs` holds these geometry contracts.

## Artifact placement

Manual placement into Installers & Docs records the specific installer or documentation bucket. The category menu expands an in-place `ArtifactBranch` with two menu items, and keyboard traversal includes them in document order. Scanner-classified artifacts are not offered a manual move. Documents written before the split keep earlier placements in the installer bucket.

## Category presentation

Lists using favorites-first sorting keep favorites before other records and compare names with a reusable default-locale Intl.Collator, sensitivity base and unchanged non-numeric ordering. Equal entries retain encounter order; sorting returns a new array without mutating its input and preserves original application object references.

The All Apps publisher group treats Mozilla, Mozilla Corporation and Mozilla
Foundation as one publisher. Installed Firefox, private browsing and portable
Firefox stay separate launch targets within the Browsers group. When display
names repeat, the portable entry carries a **Portable** label.

All Apps previews up to two rows per category. **View all** and the category
row in navigation open its complete list. Search and catalog counts still use
all matching records. Going back restores the overview position, and catalog
reveal opens the complete category when needed to focus a changed app.

Category delete buttons use the same reveal rule as Edit: hidden until the
category is hovered or contains keyboard focus, with space reserved to avoid
layout movement. Both remain visible on devices without hover; deletion still
requires its existing confirmation.

A category carries an accent colour. The fifteen built-in rows each hold a
distinct hue, except System and Windows Features, which deliberately share one
muted tone to say the software there is not the user's own. A category the user
creates takes a free accent from the same palette and keeps it. The palette was
eight hues and repeated visibly once a machine held more than a handful of
categories, so it is fourteen now; a preference document written before the
palette widened keeps no accent of its own, and every category it holds is
redealt across the full range on first read. The accent is derived from the
category id rather than drawn at random, so the colour a category lands on
survives every later start.

A category heading keeps its **Edit** button out of sight until the section is
hovered or holds focus, the same rule the card corner controls follow, and
always shows it where nothing can hover (`.category-header-action` in
`src/app/styles/catalog.css`); the button stays in the tab order, so focusing
it reveals it. An empty category's toggle is dimmed and `aria-disabled`.
Sidebar destinations keep their bordered panel rows: a flat, borderless
variant was tried on 8 October 2026 and withdrawn because the rows lost their
shape against the shell.

## Catalog Health and Settings

In narrow windows the toolbar supplies the visible Settings title. The page
heading remains available to screen readers. Settings opts out of browser scroll anchoring so
loading startup preferences cannot shift a position restored by Back.

Shortcut rows
pair each action with its keys while retaining recording and conflict feedback.
Force rescans configured sources; the Reset confirmation explains that it clears cached apps and icons before rescanning. The source-health
details switch from a table to labelled rows when their own panel becomes
narrow, not merely when the whole window is narrow. Catalog sources and Last scan stay stacked below 58 rem of content width, and source-status tiles use two columns only when their own content has room.

Additional scan folders and exclusions accept typed paths through **Add** or
Enter. Both trim surrounding whitespace, reject blank values and remain
disabled while settings are saving, as do folder removal controls and open
removal confirmations. Cancel remains available. Held Enter and IME composition
do not submit the editor.
Long saved paths truncate inside a zero-minimum-width grid cell, retaining
their full value in a tooltip; input and browse/add controls stay inside the
panel. Scenario drive selectors also shrink to their card width when an
option has a long volume label.

Settings is one scrollable page without redundant section links. General separates
appearance, startup and window behavior, system links, and updates. GitHub and
Telegram are compact project links. Keyboard shortcuts has its own section;
Catalog owns fixed-drive scanning, folders, maintenance and secondary browser
cache actions. Maintenance rows wrap their action group below the description when both would otherwise crowd the same line. Unclassified records follow when present. Configure scan folders
from missing-app recovery focuses Catalog and scrolls only its viewport.
The window shell stays pinned during focus changes and when controls are
scrolled into view.

Keyboard shortcuts lists **Show KesVio**, **Search**, **Quick launcher** and
**Scenario launcher**. Only Show KesVio is editable because it is registered
across Windows and may conflict with another application. **Change** starts
recording and turns into **Cancel**; the user holds the modifiers and presses a
letter, digit or F1-F12. The prompt gives Win+Shift+J as an example and warns
that most Win+letter shortcuts belong to Windows and never reach KesVio, since
Windows consumes those keystrokes before the window sees them. Recording takes
the keystroke ahead of the in-app shortcuts, lets Tab and Enter through to the
buttons and previews held modifiers. Switching windows or moving focus outside the row cancels recording. A bare key asks for a modifier,
**Ctrl+F**, **Ctrl+K** and **Ctrl+Shift+K** are refused as already used inside
KesVio, and Escape cancels. Reusing the active shortcut keeps recording open with an explanation. Tray search also keeps the recorder in Settings while recording. **Pick keys** lets you assemble the combination with the mouse, then **Review** applies the same checks as typing it. Bare Backspace or the reset button opens a confirmation
to restore **Win+Shift+Q**. A captured combination is then checked against a fixed table
and handled by what it would take away:

| Combination                                                  | Result                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| built-in Windows shortcut (Win+letter, Win+digit, Win+Ctrl…) | refused in the row, naming the Windows action and suggesting a free Shift or Alt variant when one exists |
| standard app shortcut (Ctrl+C/V/X/Z/A/S…, Alt+F4)            | refused in the row, naming the action it performs in every app                                           |
| Ctrl+digit, Alt+letter, Ctrl+Alt+letter (AltGr)              | warning confirmation listing what stops working first, then the gain and the freed old shortcut          |
| anything else                                                | calm confirmation with the gain and the freed old shortcut                                               |

Refusals keep recording so the next combination can be pressed at once. The
confirmation saves only through its **Use …** button; Cancel or the close
control leave the current shortcut. Windows cannot report which other program
owns a hotkey, so both confirmations say that saving fails if another app holds
the combination, and such a refusal is reported inside the row with the
attempted combination while the previous shortcut stays active. After saving,
the tray icon's tooltip shows the active shortcut when KesVio is idle. Search,
Quick launcher and Scenario launcher remain fixed at **Ctrl+F**, **Ctrl+K** and
**Ctrl+Shift+K**.

**Catalog Health** lives under More. Its summary owns the primary **Refresh catalog** action plus Applications, Sources, Last scan, and Duration. Catalog sources show a compact labelled list at narrow widths and a table at wider widths; Source details names the number needing attention (or the number of sources). It opens automatically on the first source needing attention, stays open through scanning and recovery, and a deliberate collapse remains collapsed. Long source labels wrap. Last scan owns added, updated, removed, duration, and optional technical detail without repeating the total application count.

Scan changes lists the names added, updated and removed by the latest catalog
delta, bounded to 100 entries. Each added, updated or removed group names its listed count and previews five rows, with a disclosure to show all listed entries without inventing a total. If a focused disclosure disappears after a scan, focus falls back to its group heading (or the section), rather than moving to the top of the window. An unavailable baseline is reported rather than
inventing names. Added and updated entries that still exist open their exact
application information by catalog id. **Show in catalog** opens the same record
in its owning view and focuses its card or row, revealing a collapsed category,
publisher group or version list as needed. This clears the current search and
active filter selection while preserving the saved filter. Removed or no longer
available entries remain text. These are catalog changes, not proof of software
installation. Diagnostics preview and export show nearby live progress and
completion/error feedback without moving focus or changing log redaction.
Applications on disconnected tracked volumes remain visible with a disabled
launch control. A fully disconnected drive category shows one status beside its
heading; elsewhere an unavailable app keeps its own status label. The existing-window
activation action was withdrawn.

When all known applications for a drive are unavailable because the volume is
disconnected, that drive is disabled as a move destination until it returns.
In sidebar and drawer navigation its category instead keeps opening and
reordering available, with a muted accent and a **Disconnected** label. The
label remains on the drag preview and clears when the drive returns. This
availability is derived from catalog records rather than saved in preferences.
Moving an app from a publisher dialog does not scroll the catalog to a focus
fallback when its group disappears.

In All Apps, each category groups two or more applications with the same
non-empty publisher into a tile. When a shared product name identifies a main
application, the tile uses that name; otherwise it uses the publisher, with
Battle.net identified as the Blizzard launcher. Opening the tile shows the
original cards and their actions in a scrollable dialog; identical names also
show their filenames. Long publisher lists reveal the next batch either through
scrolling or a keyboard-accessible Show more control that focuses the first
newly revealed actionable card. Escape and clicking outside close the dialog.
When a card menu is open inside a group, the first Escape closes only that
menu and restores its trigger; the next Escape closes the group. A menu behind
a newer modal cannot consume that modal's Escape.
Categories count applications, including those inside groups. Other views keep
their own layouts. An unknown publisher remains a separate card.

The header offers a smooth return to the top after the catalog is scrolled.
When an unknown removable drive is connected, including at startup, a persistent
notice offers to select a scan folder. Declining explains how to add one in
Settings and refresh later. Selecting a folder saves it and refreshes the catalog.
Successful scan-setting writes also update an already open Settings page, so
changing another discovery control does not overwrite a folder just added by
the removable-drive offer. A late initial settings read cannot replace that
newer scan-settings snapshot.

The More preview and full page consume the shared health verdict. Source-state meaning, diagnostic ordering, retry behavior, and silent background deltas are owned by [Catalog](catalog.md#sources-and-scan-modes).

## First-run catalog state

Before the first scan the catalog shows what will be scanned, that nothing runs
automatically at startup, and that the data stays on the device, with the scan
action and a link to folder settings on the same card.

## Scenario picker

A scenario list is filled from a modal picker that searches the catalog and
switches on several applications at once, each row naming the category the
application sits in and carrying its switch on the right. The dialog is portalled
to `document.body` at a fixed size, so a transformed ancestor cannot become its
containing block and push it off the window. It states which list is being
filled — launch or close — and for which scenario, since both lists open the
same dialog. It offers exactly the applications the All apps
view shows: hidden records, installers and auxiliary tools stay out, while an
entry already stored in a scenario still resolves against the whole catalog so
it keeps its name and icon. The Scenarios page loads the icons of everything the
picker can offer, after the apps its scenarios already hold, so a window opened
straight on Scenarios does not show the picker on fallback glyphs. When a
catalog update changes an application's preference identity, only a verified
identity alias or catalog rekey can reconnect the entry. A saved name and icon
remain visible for an unavailable entry; even an unambiguous name match cannot
implicitly select a different launch or close target. Candidates are ordered by
name, case-insensitively
and with digits compared as numbers, until a query replaces that order with
relevance ranking; a query that names a category also brings in the applications
of that category, after the entries the query matched by name. Rows arrive a
batch at a time — revealed by scrolling to the end of the list or by a control
that names the size of the next batch — and skip layout and paint off-screen through the
same `content-visibility` mechanism the catalog cards use; the footer states
total selected applications separately from the whole current search result
count, not the rendered batch. Selections persist as the query changes.
Applications the list
already holds are not offered, and an application held by the opposite list of
the same scenario is shown locked with the reason rather than accepted and
rejected afterwards. Confirming adds the whole set in one step; every close
target that carries a risk warning still costs its own separate confirmation,
and declining one leaves the rest of the set intact. Each risky close target has its own existing modal confirmation with Cancel initially focused; after the last warning focus returns to the original Close Add control. Deleting a scenario is
confirmed in its own dialog because the delete control sits beside rename. The deletion can be undone through the current session's undo transaction while it is still available.

## Destructive confirmations and focus

Cancel and Restore use the same neutral outlined control. A muted violet button
confirms an import or restoration. Red marks destructive actions such as a cache
reset. Backup confirmations name the source and explain what will be replaced.
Long file names wrap and the buttons stack when they cannot fit side by side.

Every destructive confirmation — delete category, delete scenario, delete a
saved filter, remove an additional scan folder, or remove an excluded folder —
is the one `shared/ui/ConfirmDialog`: same layout, same wording positions, same
Cancel and named danger action, painted from tokens and portalled to
`document.body`. It dismisses only through Cancel or its close control: neither
Escape nor a click on the backdrop discards it, so a confirmation cannot be lost
to a stray keystroke while it is being read. Cancel takes focus on open, which
keeps the keyboard exit one keystroke away, and focus returns to the control that
opened the dialog. Long descriptions and optional detail scroll inside the
dialog while Cancel and the confirmation button remain visible. ConfirmDialog,
installer confirmation and scenario close warnings link the visible warning
with aria-describedby; native Narrator behavior still needs separate validation.

Returning focus is not specific to confirmations: every dialog hands it back to
the control that opened it, so closing one never drops the keyboard at the top
of the catalog. When an opener disappears while a parent dialog survives (such
as deleting a saved filter from the picker), focus stays in the topmost modal:
a reachable matching control or the first reachable control is used before
the page fallback. Deleting the last saved filter keeps the picker open with its creation action; closing it restores focus to **Filters**. The application information dialog goes through the same shared
modal lifecycle as the rest, and a regression test opens it from a control and
asserts the control has focus again after it closes. The navigation drawer restores focus to its
menu button explicitly, because the burger outlives the panel. A card or row menu action that
removes the item from the view — Hide, Restore, Move back — takes the menu button with it, so
`src/shared/lib/focus.ts` moves focus to the neighbouring item's first control once the item has
left the DOM, and leaves it alone when the user has already moved on.

The catalog is a continuous canvas rather than a raised panel. Its header is a
fixed sibling above the catalog scroll root, so the narrow violet scrollbar
starts below the header divider instead of breaking the header into two visual
regions. The scroll root reserves its vertical scrollbar gutter, while every
scroll surface uses the same 8 px scrollbar with a transparent track and no
native arrow buttons. That scrollbar is drawn only by the `::-webkit-scrollbar`
rules in `src/app/styles/base.css`; the stylesheet declares no standard
`scrollbar-color` or `scrollbar-width`, because Chromium ignores every webkit
scrollbar rule on an element where either is set and `scrollbar-color` is
inherited — one declaration on `:root` brought back the 15 px native scrollbar
with arrows everywhere.
The navigation sidebar sits flush against the window edge and the catalog, with
the same translucent material and quiet divider as the header. Main destinations
sit above the color-coded categories, and **Quick launch** opens from the footer
or `Ctrl+K`. At desktop widths every page uses the same search toolbar. Entering a
query from a utility page opens All Apps. Below 1024 px, utility pages use a
compact title bar with a shortcut to catalog search. The catalog occupies the
full width and the navigation drawer uses a solid surface. Toolbar buttons share
the same outline, size and focus style at each width. The catalog reserves its scrollbar
gutter while a drawer or modal is open.

The **Go to All Apps** brand button sits after Back in the title bar, followed by
the running version. The update pill replaces the version in the same position,
with the installed version in its tooltip. Clicking it installs the update
and shows progress ([Desktop operations](desktop-operations.md) owns the update
flow). The arrow-and-text **Top** action appears once the viewport has scrolled past 200 px. In the catalog toolbar it uses a reserved slot beside refresh on desktop and at the right of the existing status row on narrow windows; on narrow utility pages it appears inline before the search shortcut. It returns the viewport to the
start. Keyboard activation transfers focus to the search field or shortcut. Its hover motion
and smooth scrolling honor reduced motion. Settings keeps its introduction and one scrollable layout without section links. More leads with Maintenance after the page title.

In **Unrecognised applications**, long app names wrap so the full name is
readable and the **Move to** control stays within the card in a narrow window.

## More and catalog utility pages

**Maintenance** comes first on More. Catalog Health and Backup & Restore
share a compact panel, with stacked actions in narrow windows and columns
when there is room. Catalog Health shows the verdict from `assessCatalogHealth`.
Below it, Auxiliary tools, Scenarios, Hidden and Installers & Docs show their
counts in one compact list at narrow widths and include previews in the wide
two-column layout. Each column stacks independently so an empty preview
never forces a gap in its neighbour. Tab order stays the same as the compact list, with Auxiliary tools and
Scenarios first. The sidebar keeps **More** current on the landing page and on
every destination owned by it, preserving the user's parent location. Both open
pages that render no catalog: `catalog_health` and
`backup_restore` sit in `NON_CATALOG_VIEWS` beside `settings`, `more` and
`scenarios`, so `isCatalogView` keeps them out of the grid, the search scope,
saved-filter application and icon hydration. **Back** in the window title bar
restores the previous visit and scroll position. A restored More destination
with an empty history goes to More on Back.

Hidden, Favorites and version-group lists expose rows in 48-item batches,
with **Show more** and the scroll observer both making the next batch
reachable. Counts and **Restore all** still include the complete filtered
catalog. A single restoration or un-favorite does not collapse previously
revealed rows or remove the next keyboard focus target; larger contractions
reset paging. Scenario picker query changes and Auxiliary reason selections
explicitly start a new page sequence.

**Recently added** previews five entries below Catalog. **Show all** expands
the list in place and **Show fewer** restores the preview. Entries stay grouped
by the local day they first appeared in the catalog. Consecutive entries from
the same publisher share an inset group that ends before the next publisher's
row. Standalone rows show their own publisher. The wide More layout previews every scenario
while they all fit its card and spends the last slot on a "View all" row only
once a scenario is left out of the preview. Preview rows start at the top of
each card. Dates show Today or Yesterday when applicable, and their tooltips
show the full first-seen date. An empty scenario offers **Set up**, which opens
and focuses its existing card on the Scenarios page. Successful new scenario creation clears query and scope filters, preserves ordering, and focuses the created card once it is rendered. Cancel and rename return focus to the appropriate trigger; invalid names keep the editor and its accessible error. Scenario names wrap, including long tokens, while the action row reflows in narrow cards. The Scenarios heading, toolbar, and cards share a content frame. New scenario appears at the right of the heading; at narrow widths the same 48 by 40 px action shows a plus icon, with its tooltip and accessible name.

The Backup & Restore page puts **Create backup** and **Recover settings** before the detailed contents in reading order, with a settings-only note and explicit exclusions beside recovery. At 48 rem of actual content width or more, the contents card sits below Create backup on the left and Recover settings spans both rows on the right; smaller content stacks in reading order. Recovery groups a validated file import with the rotating local copy. Reading the file is visible near the chooser; only the latest import/restore intent controls the confirmation. Export and recovery retain separate nearby progress, error, success and recovery-warning feedback. The hidden file input is not a second tab stop. On confirmation or cancellation focus returns to the enabled recovery trigger, otherwise its heading. Local recovery reports
only **Available** or **Not available yet** by parsing the existing backup slot
with the normal preferences reader; it stores no timestamp or extra metadata.

The three catalog views reached from More share `CatalogViewHeader` for the
icon, title, count and optional description. `ViewEmptyState` distinguishes an
empty view from a search with no matches. All three render `AppRow`, whose surface is neutral at rest —
token border, panel background, neutral icon ring, menu button at reduced
opacity — and takes the accent border only on hover, focus-within or while its
menu is open, so seventy rows do not read as seventy violet outlines.
**Auxiliary tools**, **Hidden** and **Installers & Docs** keep the title and
the grid in one frame (`APP_ROW_PAGE`, up to 80 rem) so their left edges meet,
and the grid fills it with as many 22 rem columns as fit (`APP_ROW_GRID`)
instead of a fixed narrow column. Primary cards align to the tallest card in each logical grid row even when versions are expanded. Each group spans two shared row tracks: an intrinsic primary-card track and an independent older-version branch track. Only following rows move by the tallest open branch in the logical row; opening one group does not change primary-card heights or preceding rows. The inset branch remains intact. Row titles use one line with an ellipsis and an exact full-name tooltip; the launch button retains the full accessible name. Main catalog tiles are unchanged. In the versioned Auxiliary and Installers & Docs lists, primary and older rows keep the actions inline regardless of grouping. At 26 rem or less, row actions hide their text label but keep a centered icon in a minimum 48 px wide button, full tooltip and accessible name; the version count and menu remain visible. Reason badges retain a full tooltip and use ellipsis when constrained. Wider rows keep the icon and text. Hidden has no version groups and retains its compact row treatment. Each row carries the page's main action in the
same slot beside ⋮ — **Restore** on Hidden, **To catalog** on Auxiliary tools, **Folder** on
Installers & Docs — and the menu does not repeat it; pressing it keeps keyboard
focus on the neighbouring row when the row disappears; when the final row disappears, focus can return to the view heading. Hidden puts **Restore all** to the right of its heading, or **Restore matches (N)** while searching, when more than one eligible app remains. At narrow widths the same 48 by 40 px action uses a restore icon with its dynamic tooltip and accessible name. The description stays close to the title even with the taller action. The shared `ConfirmDialog` reviews IDs/names from the complete filtered scope, including unrevealed rows; background changes can remove reviewed IDs but never add unreviewed IDs. The confirmed eligible apps return as one undoable step (`restoreApps`). Versions of
one product (same name without setup wording, architecture or version, and the
same publisher) fold behind a `+N` toggle with the newest in front
(`src/entities/app/lib/versionGroups.ts`); the older rows open and close through
the shared `CollapsiblePanel`. They form an inset branch of the newest row.
Each version keeps its own action, and collapsing or removing the version
returns focus to a surviving control in the same group.
Auxiliary tools label each row with the reason it is a helper (the first
auxiliary `visibilityReasons` entry) and offer chips that narrow the list to one
reason, a single select below the `sm` width. A selected reason announces the shown count out of the current list. Installers & Docs splits into
**Installers** and **Documentation** sections whose headings carry an icon, a
rule and the count; each artifact row names its folder and keeps the full path
in the tooltip — size and date live in `AppDetails`, which a list may not fetch
per row — and an installer older than an installed program of the same product
and publisher says **Installed X is newer**. A hidden or auxiliary card's menu
offers _App info_, _Open folder_ and _Copy path_ — Restore or To catalog is on the row, and
nothing there hides, elevates or uninstalls. "Nothing is hidden" replaces the grid when it is empty. A menu
opened from a trigger in the right half of the window hangs from the trigger's
right edge (`floatingMenuPosition`), so a row's ⋮ never gets a panel floating
off to its side. An artifact row names its primary action **Run installer** or **Open document** for assistive technology while retaining the existing guarded launch behavior. An artifact row's menu has no _Uninstall_ — Windows cannot do
it for a file that was never installed — and no _Open folder_ either: the row's
**Folder** button runs the same `openAppFolder` command as the card menu's
_Open folder_, so the installer can be run or deleted by hand from where it
lies; a failure is reported as a toast without the path.

The ⋮ menu of an installed application is where its file actions live:
**App info**, **Run as administrator**, **Open folder**, **Copy path**, then
hide or restore and **Uninstall**. _Run as administrator_ appears at once for
an executable or a shortcut, never for a `steam:` URI or a hidden app, and for
an AppUserModelId only after Windows confirms that its Start menu entry offers
the same command: the menu asks `can_launch_elevated` when it opens and caches
the answer for the session, so Command Prompt, PowerShell, Task Manager or
Windows Terminal show it and Calculator or File Explorer do not. Dismissing the
Windows consent prompt is reported as **Launch cancelled**, not as a failure.
**Move back** keeps its compact visible label; hover or keyboard focus shows the
full tooltip **Moves to Auxiliary tools**, and its accessible name always says
**Move back to Auxiliary tools**. _Open folder_ is absent
for packaged Microsoft Store apps, whose folder Windows does not hand out, and
present for Windows Start Apps that resolve to a system file
(`src/entities/app/lib/elevation.ts`). Artifact menus show none of the three.
App info keeps **Copy report** for sharing the diagnostic details.

A rejected primary preference write keeps explicit category and scenario create/rename forms (and category delete confirmation) open with an actionable error. Rejected scan-folder edits retain the draft unless the user has replaced it; success clears only the submitted draft. Category rename and scenario tile removal restore focus to the appropriate surviving control. Progressive lists announce the next actual batch rather than all remaining cards.

## Scenario launcher

The tray's **Quick launch…** opens the Quick launch palette. **All scenarios…**
opens the scenario launcher. **Manage tray pins…** lets users choose, reorder
or remove up to three apps and scenarios, then save them together. Long names
wrap in the editor. The search focus outline stays within the field in each
contrast mode. An unavailable pin stays in its slot until the user removes it
or its target is available again.

Scenario execution resolves a stored durable preference identity, or an exact,
unambiguous old local catalog alias. A tracked removable application requires
its volume-anchored preference identity; a remembered name or drive letter is
not identity evidence. Unverified entries stay unavailable and can be removed or
reselected. A catalog migration may update a scenario when the previous and
current records identify the same target. Resolved duplicate targets run once;
if a launch and close entry resolve to the same target, closing that target is
blocked and the conflicting row remains visible. The runner rechecks the live
catalog before each operation and skips targets replaced during a run.

**New scenario** opens the Scenarios page with the name field ready. The action
is centered when the launcher is empty and sits in the header when there are
scenarios to run. The scenario is only added after saving its name.

Scenario completion reports unresolved launch and close entries, including
when every configured entry is unavailable.

The scenario launcher is a root-level dialog rather than a page detail, reachable
with Ctrl+Shift+K from any view and from that "View all" row. Settings names it
beside the other three keyboard shortcuts, while the scenario page keeps its
content focused on scenarios rather than repeating the hint. It searches by
scenario name and by the apps a scenario holds, so an entry the catalog no longer
resolves stays findable by the name stored with it. Filters cover favorites and
scenarios that have run; ordering is by last run, name or creation date, either
way round, and a query orders by relevance instead. The direction control is a
real toggle rather than an arrow that only depicts one: each sort has a natural
order and the toggle reverses it, which is the one rule that reads the same for
a date and for a name. Filters and ordering share one row at the supported
minimum window width, which is what bounds how many filters this bar can hold; a
scenario whose apps no longer resolve is reported on its own row instead, as a
count beside its list sizes.
Arrow keys move between the enabled run buttons from search or another run
button, leaving native sort selection and other controls alone. Enter runs the
focused scenario, and typing on a run button returns to search. Search and
inline name editing leave composition keys to the IME.

The scenario launcher loads on first request, with a visible opening status and an explicit error notification on load failure. The quick-launch palette and installer confirmation remain eager. Space and Enter on native focused controls are not redirected to search.

## Favorites

Navigation shows the combined total only when nonzero. Its tooltip and accessible
name give the separate app and scenario counts.

Favorites is the short list someone opens to start the same programs again, so
it spends as little height as possible before the first one. The title carries
both counts (`4 applications · 2 scenarios`); the two blocks below it have a
quiet label each instead of a heading with a description. A starred scenario is
a compact card — a run button, the name, and the icons of the apps it launches —
narrow enough for two in a row at the 446 px minimum; a single scenario fills the available narrow row. The name expands the full
launch and close lists in place. Expanded lists use icon-only 32 px tiles; the
full app name remains available as a tooltip and accessible name, and unresolved
apps use a muted dashed tile. Applications keep the tile size chosen under
**Catalog density** (a fixed smaller dock was tried and read as too small).

Across catalog grids, hover, keyboard focus or an open card menu reveals both
corner actions together. A selected yellow star stays visible at rest, and a
touch device keeps both actions visible.

Opening the window straight into Favorites also loads the icons of the starred
scenarios' apps, which a start on All Apps used to load as a side effect.

The window remembers the last supported top-level view rather than always opening All Apps. Category views are deliberately remembered as All Apps (`src/app/model/useRememberedView.ts`); a stored value that is not a
current view starts on All Apps.

## Application information

The application information dialog presents discovery source, effective placement, launch-target status, and the evidence exposed by the classifier. The meaning and precedence of that evidence belong to [Classification](classification.md#explainable-decisions).

Long names, descriptions, versions, and category labels wrap inside the dialog.
The **Move to** menu also wraps long category labels within its own bounds.
A known package installation path is not a successful filesystem check:
**Install location found** displays Yes, No or Not available from the checked
details. Unknown architecture reads Not available in both the dialog and report.

Beside **Copy report**, an app with a folder to open offers **Measure folder**. The size is never fetched on its own: one press walks the folder once and shows "3 MB in 12 files", or "At least …" when the walk stopped at its bounds ([IPC and data](ipc-and-data.md#ipc)). An answer that arrives after the dialog moved to another app is dropped.

## Saved catalog filters

Preferences schema 20 adds `savedFilters`; existing documents upgrade with an empty
list and retain unknown data. Up to 20 named filters store
source, publisher, target availability, added-within and not-launched-for
criteria, never catalog IDs or executable expressions. **Not launched for**
(30, 90 or 180 days, or over a year) counts from an app's last launch through
KesVio; an app never launched counts from when KesVio first saw it or from when
launch tracking began, whichever is later, so the filter is empty on the day
tracking starts rather than full of every app. Filters saved before the
criterion existed read it as unset. Fields combine with AND; values within a field
combine with OR. Empty criteria preserve the existing view scope. Search remains
an additional condition; hidden apps and artifacts follow the selected view.

A source is where a record was discovered, with one deliberate widening: the
`steam` source also matches a record whose derived `platformKind` is `steam`,
so the Steam client (a Start Menu shortcut) lands in the same filter as the
games of its library; the editor labels the choice `Steam (client and library
games)` and explains what a source is. **Filters** sits at the right edge of search on catalog
views, even with no query or presets, as an icon on narrow windows and an icon
with a label on wider windows. Search has a steady border and one continuous
focus outline, with no cursor-following glow. The button opens a bounded list of saved presets and
**New filter**. An applied preset keeps its pressed state in the picker and is identified by the header chip; the trigger stays visually neutral. Deleting the last preset keeps the picker and its creation action available.

Selecting a saved filter opens **All Apps** and closes the filters dialog. The
header chip edits or clears the active filter. The status shows the match
count while a filter is applied. In a narrow status row the number stays visible
and its full label is available on hover and to screen readers. The chip sits in the catalog
status line outside the count's
live region, and that line reserves the chip's height — 1.75 rem for a mouse,
44 px under `(pointer: coarse)` — so applying or clearing a filter never changes
the header height. It used to open a second row and push the catalog down by
36 px. When the line is short of room the chip's name truncates first; the count
keeps up to 70 % of the line. Preset list and editor deletion both
use the shared confirmation dialog, while the editor exposes a labelled
**Delete** action. Create, edit and delete are undoable. A failed storage write
restores the previous filter state; failed saves leave the editor open. The active
selection is session-only. Filters recompute from live catalog records without scanning.
Date filters use a one-minute clock only on an active catalog screen, with timer
cleanup on navigation and unmount. Unknown or future first-seen dates do not
match a date window. Unknown source and availability values from backups are
ignored by normalization.

## Effective classification and drive placement

In App info, expand **Classification** under Detection for the assignment method. For main catalog apps, select a category and press **Apply** to use the usual manual placement action and close the dialog. A suggested device category stays pending until confirmed. Drive groups and artifacts cannot be assigned here.

App info distinguishes detected installers/documentation, user artifact placement,
user promotion and drive-root grouping. Missing visibility evidence is explicitly
reported as unavailable. Manual category overrides that change the detected
category expose `user=category` in the derived display reasons; raw catalog
records and persisted formats are unchanged. An override equal to the detected
category preserves the original record identity and detector reasons.

The `categorizedApps.ts` entity model owns effective category derivation;
`catalogSelectors.ts` owns visibility, counts and recent/search selections.
Drive-root grouping has priority over manual category and artifact marks.
The action menu explains this constraint and omits category moves for those
records. `moveApp` independently rejects those moves before creating a preference
transaction, covering drag/drop and other callers. Hide remains available.

## Scenario close policy

The final scenario notice counts unavailable close targets separately as
`N unavailable to close`. Any such target makes the notice a warning, including
a run whose other launches or closures succeeded.

Preferences schema 22 adds optional scenario `forceClose`. New scenarios store
false. Older scenarios with no field retain their previous force-after-five-seconds
behavior; the editor visibly checks the force option and warns about unsaved work.
Malformed present values normalize to false. Explicit values survive import,
export and restart. Policy changes are undoable and restore the prior state when
storage fails. Editing is disabled while a scenario is running.

The runner maps `forceClose ?? true` to `close_apps`' optional `allowForce` boolean;
the client and backend default a missing IPC argument to false. Catalog-id
resolution and batch limits are unchanged. A scenario supplies the witnessed
ids of every launch attempt to the native close command. If distinct rows
resolve to the same executable or an overlapping dedicated process scope, the
close target is refused rather than closing an app just launched. Invalid or
stale protection evidence refuses the remaining batch; the notice reports
refused targets. Graceful mode
never reaches the termination stage or termination implementation; after the wait
it enumerates matching processes and reports closed, idle or failed targets.
Force mode retains the existing process identity checks and bounded termination
rechecks. Progress events retain their payload; waiting text applies to either
policy. There is no new cancellation API, results screen or execution preview.

## Drive-triggered scenarios

A scenario card offers **Offer to run when a drive connects** once at least one
tracked removable drive has apps in the catalog; each choice names the drive by
its scan folder and app count (`driveTriggerChoices`), and a bound drive that is
unplugged stays listed as "A drive not connected now". When that drive arrives,
the catalog refreshes first and then a toast asks **Drive connected: run …?**
with a **Run** action — the scenario never starts on its own, because plugging
in a stick is not consent to launch or close anything. The prompt stays until
it is answered or closed, one per scenario (a reconnect replaces it rather than
stacking a copy), and **Run** starts the scenario as it is at that moment, so an
edit or deletion made while the prompt waits is respected. The binding is an
undoable change like the close policy.

Every notice waits while the window is hidden: the toaster pauses its timers
whenever the page reports `document.hidden`, which it does while KesVio sits in
the tray. A drive prompt or a tray-started scenario summary raised there is
still on screen when the window is opened, instead of expiring unseen.

Manual verification still required in an isolated Windows profile: accepting and
refusing WM_CLOSE, unsaved-document prompts, both policy settings, forced close,
protected target refusal and restart of migrated scenarios. Automated fixture
checks do not prove native application cooperation or cancellation support.

## Scenario import

Scenarios travel only with the full settings backup under **More → Backup & Restore**. There is no selective scenario-import surface.

## Keyboard, screen reader and forced colors

The interface is English only and has no i18n layer. Copy that the tray shows
and the documentation names is pinned by a test (`the_tray_copy_is_pinned`:
`Open KesVio`, `Search`, `Favorite apps`, `Show all favorites…`, `Scenarios`,
`Force scan`, `Scanning…`, `Quit`); the frontend equivalents (`Refresh catalog`,
`Force full scan`, `Scan for apps`, `Quick launch`, `New
filter`, `Preview redacted log`, `Export log as XML`)
are pinned by the tests of the screens that render them.

Modal layering: every modal, the navigation drawer included, has `aria-modal="true"` and `role="dialog"` or `role="alertdialog"` and runs through `useModalDialog` (initial
focus, focus trap, Escape, focus restoration, scroll lock). Only the **topmost**
modal — the last `aria-modal` element in document order, which is the last one
opened in the appropriate portal host — traps Tab or answers Escape
(`shared/lib/modalLayering.ts`). Tab skips disabled, hidden, inert and negative-tab
controls, and remains on the dialog itself while no controls are available.
Escape during IME composition is left to the IME. Choosing **New filter** closes
the picker.
The editor traps Shift+Tab and Escape returns focus to **Filters**. Deleting the last preset leaves the picker open; closing that picker restores focus to **Filters**. The publisher group and **App info**
append to the same shell host at the same elevation. App info opens above the
group, and Escape returns focus to the card menu button. The same rule governs the window-wide
shortcuts in `src/app/model/useGlobalShortcuts.ts`: while a modal is open,
**Ctrl+F**, **/** and **Ctrl+Z** do nothing, and **Ctrl+K** or
**Ctrl+Shift+K** only close the launcher that owns them (its `data-shortcut`),
so Quick launch never stacks over a confirmation and Undo never reverts a
change hidden behind an open dialog. In the sidebar, **Enter** opens a
category and **Space** picks it up for keyboard reordering (arrow keys move,
Space or Enter drops, Escape cancels); dnd-kit's default, where Enter also
picked the row up, left keyboard users unable to open a category. Decorative
lucide icons carry `aria-hidden="true"`; a source-tree test refuses an icon
rendered without `aria-hidden`, `aria-label` or a role. The redacted
diagnostics preview is a named, focusable `region` so it can be scrolled from
the keyboard and announced by name.

Forced colors (Windows High Contrast): focus rings are outlines, which the
platform repaints in its own colours; text inputs that set `outline-none`
receive an explicit `Highlight` outline under `forced-colors: active`, and the
toggle switch draws its track border and knob in `ButtonText`/`Highlight` so
its state remains visible without colour. Reduced motion is honoured through
`motion.css`. Muted and subtle normal text keep at least 4.5:1 contrast on the
application surfaces; enabled filter counts retain that contrast. Coarse-pointer
devices give application buttons and links, including controls in body-portalled
dialogs, a minimum 44 by 44 pixel hit area while the custom Windows title bar
keeps its compact native-style height. Absolutely positioned overlay controls —
the card menu and favourite buttons, the scenario tile remove badges, the
search clear button — keep their own size: they sit on top of content, and
growing them to 44 pixels covered the app icon on every catalog card. Scenario
remove badges remain visible without hover. None of this is a WCAG conformance claim: unit tests prove roles,
names, focus order and keyboard paths in jsdom; Narrator, forced colours,
100/150/200 % scaling, the minimum window and long names are checked by hand
as part of the manual accessibility matrix.

## Related documentation

- [Architecture](architecture.md)
- [IPC and data](ipc-and-data.md)
- [Search](search.md)
- [Desktop operations](desktop-operations.md)
- [Troubleshooting](troubleshooting.md)
