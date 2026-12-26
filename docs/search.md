# Search

**Owns:** Query variants, searchable fields, ranking, category matches, view scopes, and shared search presentation.

**Read this when changing:**

- token normalization, layout conversion, or transliteration;
- ranking or fuzzy matching;
- category-aware search;
- search behavior across catalog views, Ctrl+K, or scenario pickers.

**Main code:**

- `src/entities/app/lib/search/`
- `src/shared/lib/searchQueryVariants.ts`
- `src/widgets/catalog-content/model/useCatalogView.ts`
- `src/features/command-palette/`

**Main tests:**

- `tests/frontend/entities/app/search/`
- `tests/frontend/features/command-palette/`
- `tests/perf/`

**Related:**

- [Search aliases](search-aliases.md)
- [Catalog](catalog.md)
- [UI and workflows](ui-and-workflows.md)
- [Troubleshooting](troubleshooting.md)

## Query variants

A query token expands into variants before matching: the literal token, the
token remapped between the English and Russian keyboard layouts, and a
Cyrillic-to-Latin transliteration. Ranking keeps the literal variant above the
rest, so a transliterated hit never displaces an exact one. Transliteration is
letter-for-letter and does not resolve loanwords whose spelling diverges. The
scenario launcher expands its query the same way and over the same helpers, so
finding a scenario costs no more layout awareness than finding an application.

## Ranking

Scoring (`search/scoring.ts`, constants in `SEARCH_SCORE`) keeps the literal
query variant above the layout-corrected and transliterated ones and orders
direct hits: exact name 100, name prefix with an exact strong alias 95, name
prefix 90, strong alias 88, normal alias 80, strong-alias prefix 76, name-word
prefix 70, normal-alias prefix 66, weak alias 58 (exact only), name/product
substring 50, publisher 30, secondary 10 (tokens of at least three characters in path, install location, version, description, visibility reasons, and the helper/service/component or documentation/docs keywords derived from those reasons — not `originalFilename`). A multi-word alias matches only as a
**phrase**: the whole query, in any single variant, equal to the alias or a
prefix of it (`vs code`, `vs co`, `pg admin`, `мы сщву`); its words never
satisfy tokens one by one, so `vs net` cannot be assembled from `vs code` and
`battle net`. Only single-word strong aliases of five characters or more join
the one-edit typo pool (`vscde` → `vscode`); normal aliases match exactly or
by prefix, weak aliases exactly. `cmd` (and `сьв`, which `queryTokenVariants`
remaps to it) ranks Command Prompt first, Git CMD below it because CMD is in
its name, and Windows Terminal answers to `wt`, `windows terminal` and
`terminal`; `OpenConsole.exe` is excluded from the Windows Terminal entry.

## Category matching

A query that names a category also returns the applications filed under it, after the entries matched by name. Catalog search and the scenario picker share the implementation so both surfaces answer the same query consistently.

## Search scopes and surfaces

Search stays inside the active view, and a query that also matches records
outside it reports those counts with a direct link to the owning view, rather
than leaving the matches invisible. Every catalog view answers this way, not
only the main one. Every catalog view can show links to the four destination scopes: All apps, Tools, Hidden and Installers & docs, excluding the current view and destinations with no matches. Searching inside Favorites or a category can therefore point back at All apps instead of ending at an empty grid. Each count equals what the destination will
show once opened, so the number never disagrees with the view it leads to.
When the active view has no matching apps, those actions appear inside the empty
result. An active saved filter can be cleared there while retaining the query.
With no matches in any scope and no active saved filter, **Find missing app** offers Catalog Health and a direct jump to the scan folder settings. It also explains that configured
exclusions and scan limits affect discovery, and shows the latest catalog health
or current scan status. **Check now** uses the ordinary incremental catalog
refresh, keeps the query, and shows matches in the refreshed catalog without
requiring the user to type the search again. If no result remains, the check
reports that outcome alongside source health. Cancellation and failure leave
the original search and the scan folder shortcut available. When a saved filter is active, the empty result offers **Clear filter** instead of missing-app recovery.
Typing into search from Settings, More or Scenarios switches to the catalog.
Empty user categories are not rendered while a query is active. The command
palette builds up to 12 suggestions for an empty query. It takes favorites in catalog order first, then the apps
launched most through KesVio — launch count weighted by how recent the last
launch was — then recently added applications. Once the list is full, the
palette skips the remaining ranking steps
(`src/widgets/catalog-content/lib/paletteSuggestions.ts`). In typed catalog and Quick launch results, local launch count (capped at 20) breaks equal scores before name length and alphabetical order. Pickers keep deterministic ordering independent of usage.

Query tokens, phrase variants and purpose candidates are prepared once per ranking call. After normal matching, English and Russian purpose queries can add recognized applications at the bottom of the results. For example, `запись экрана` finds OBS Studio and `archiver` finds 7-Zip. Recognized printer names also contribute model terms such as `m428` and `hp428`. Auxiliary records and installers receive no extra terms. Purpose words can be reordered and one can be shortened to at least four characters. Each word must still be accounted for. A space or hyphen in a model query such as `hp-428` is optional.

Quick launch loads missing icons for its current app results, including apps
outside the open catalog view. Moving the pointer highlights a row. The
arrow keys also bring their selection into view.

Quick launch also suggests up to three favorite scenarios after the first few
app entries. A typed query keeps ranked app matches first, then lists up to
five matching scenarios, using the same scenario search as the Scenario
launcher. Scenario rows state the launch and close counts. Enter or a click
runs the selected scenario. If it can close apps, a confirmation step starts
with focus on Cancel. Ctrl+Enter is reserved for app elevation, and scenario
activation is unavailable while a scenario is already running.

## Aliases

Built-in aliases are another searchable source. Their identity matching, confidence, external corpus, governance, and diagnosis workflow are owned by [Search aliases](search-aliases.md); ordinary ranking only consumes the resolved aliases and their confidence.

Derived catalog records reuse the same object while their effective classification is unchanged, allowing existing weak search-index caches to survive a single-card patch. Changed placement, promotion, or category yields a new projection; removing an override returns the original record when no projection is needed.

## Saved filters

A saved filter narrows the categorized catalog before query ranking; active-view visibility is applied to the ranked results. Criteria combine with the stored AND/OR contract, while text search remains an additional condition. Filter persistence and interaction behavior are documented in [IPC and data](ipc-and-data.md) and [UI and workflows](ui-and-workflows.md).

## Related documentation

- [Search aliases](search-aliases.md)
- [Catalog](catalog.md)
- [UI and workflows](ui-and-workflows.md)
- [Troubleshooting](troubleshooting.md)
