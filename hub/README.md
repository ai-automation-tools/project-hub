<a id="hub-top"></a>

<h1 align="center">⚙️ Hub — shared source</h1>

<p align="center">
  <em>One program. The workspaces are configuration.</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/deps-0-2ea44f?style=for-the-badge" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/node-≥22-339933?style=for-the-badge" alt="Node 22+">
  <img src="https://img.shields.io/badge/tests-node--test-8B5CF6?style=for-the-badge" alt="node --test">
  <a href="../README.md"><img src="https://img.shields.io/badge/↩-Project_Hub-6B7280?style=for-the-badge" alt="Back to Project Hub"></a>
</p>

---

Until 2026-08-31 this program existed three times, once per workspace, differing in four
values. Every fix had to land three times — and when one bad edit corrupted a regex, it
broke all three servers at once and nobody noticed for weeks. That got the program down
to one copy with three config folders (one process each). Since 2026-09-07 it's one
process, period — `../project-hub` holds the server's own config, and each project it
mounts gets a config folder of its own under `../projects/`. See
[`../docs/ROADMAP.md`](../docs/ROADMAP.md) for both stories.

## Files

| File | What it is |
|:---|:---|
| `hub.mjs` | Entry point: static server and routes, filesystem watcher, content search. Re-exports `scan.mjs` and `markdown.mjs`. Zero dependencies. |
| `scan.mjs` | Config loader, roots and deny lists, `resolveId()`, the tree walk, git state and the scan payload. The scan worker thread loads this file alone. |
| `markdown.mjs` | Frontmatter, the markdown renderer and `sanitizeHtml()`, heading slugs, the link check. |
| `index.html` | The whole UI — vanilla JS, no framework, no build. Carries `%TITLE%`, `%FAVICON%`, `%PORT%` and `%NONCE%` placeholders the server fills per request. |
| `reports.mjs` | PDF delivery and signed directory routes for sandboxed HTML reports and their companion assets. |
| `navigation.mjs` | Shared route helpers: heading routes, search routes, document links, search inclusion — plus the bookmark/recent list logic, kept pure so it is testable without a DOM. |
| `open-native.mjs` | Validated native launch requests; paths are environment data, not shell command text. |
| `webmarks.mjs` | Browser favorites read live from Edge/Chrome/Brave profiles, the favicon resolver, manual-favorites validation and storage, and the embed check behind hub tabs. |
| `webmarks.test.mjs` | Profile discovery, bookmark parsing, icon ranking, byte sniffing, the favicon cache, favorites validation and storage, and the embed check. |
| `favorites.mjs` | Manual favorites, pure and shared by client and tests: tree edits, import merging, and the bookmarks HTML format in both directions. |
| `favorites.test.mjs` | Tree edits and index fix-ups, import placement, and a round trip of a browser export. |
| `reports.test.mjs` | Report HTTP, navigation, revision, refresh/recovery, and native-launch regression tests. |
| `Start-Hub.ps1` | The real launcher. Takes `-ConfigDir`; reads the port from that folder's config, and rotates the logs when they pass 1MB. |
| `Watch-Hubs.ps1` | Pings every hub's `/api/health` and restarts anything unwell, through `Start-Hub.ps1` so the port-identity rules still hold. Runs every 15 minutes as a scheduled task. |
| `run-watchdog-hidden.vbs` | Launches `Watch-Hubs.ps1` with no console window (see below) — this, not the script directly, is what the scheduled task's action points at. |
| `watchdog.log` | One line per watchdog run, detail when something was wrong (generated). |
| `hub.test.mjs` | `npm test` — markdown renderer, config validation, and a byte-level control-character scan. |
| `package.json` | Manifest, `engines.node`, scripts. No dependencies to install. |

## Running one

Normally you don't — each hub folder's `Start-Hub.ps1` shim does it for you. Directly:

```powershell
.\Start-Hub.ps1 -ConfigDir ..\Project-Hub
node hub.mjs --config ..\project-hub\hub.config.json
node hub.mjs --config ..\project-hub\hub.config.json --scan   # writes scan.json into that folder
```

`--port` overrides the configured port. Requires Node 22+ and `git` on PATH.

### Access token (optional)

Off by default: the hub answers anything that passes the Host check. To require a token, put one
(16 characters or more) in `HUB_TOKEN`, or in a file named `access-token` beside `hub.config.json`
(gitignored; the file is what a watchdog restart picks up). Then every request except
`/api/health` needs it:

- **Scripts and other apps** send `Authorization: Bearer <token>`. Houston sends its `ACC_HUB_TOKEN` this way.
- **A browser** gets a one-field page; posting the token there sets an `HttpOnly`, `SameSite=Strict`
  cookie (`hub_access`) for a year, so the token never sits in the address bar or history.
- Anything else gets `401`. `/api/health` stays open so the watchdog can tell a running hub from a dead one.

Worth it when `allowedHosts` lets other machines on a tailnet reach the hub
([remote access](../docs/REMOTE-ACCESS.md)), or when other local programs shouldn't read what it serves.
Changing the token logs every browser out; restart the hub after changing it.
`open in VS Code` additionally wants `code` on PATH.

## Endpoints

Every path-addressed route resolves through `resolveId()`: the configured roots, plus each agent runtime's walked sub-folders and files only (never `~/.claude/projects` or other session state), minus the deny list. `/api/file`, `/api/stat` and `/api/open` go through `resolveId.real()`, which also follows symlinks and junctions and judges the target. `/api/raw` and `/api/preview` refuse cross-site requests; the signed `/api/artifact/…` route doesn't, because the report's own sandboxed frame reads as cross-site.

| Path | What it does |
|:---|:---|
| `/api/scan` | Project/document tree, stats, repos, runtimes, root docs. Gzipped. |
| `/api/file` (Markdown) | Also returns `meta`, the document's frontmatter tags, `status` and date fields, or `null` when it has none (P9-19). |
| `/api/stat` | Modification times for one folder's immediate children, keyed by name. On demand, for the list view. |
| `/api/links?path=` | On-demand link check over the Markdown under one folder (first 2,000 documents): relative links and images that don't resolve, heading anchors that don't exist (same slugs as the renderer), and targets outside the roots, each with its line. Never part of a scan. Same-origin only. |
| `/api/repo/changes?path=` | A repo's uncommitted files from `git status` (code, path, old path for renames), capped at 300. Same-origin only. |
| `/api/repo/diff?path=&file=` | One changed file's diff against HEAD, or an untracked file's text, cut at 256 KB. Serves only a file `git status` lists, and only if it passes the deny list. Same-origin only. |
| `/api/file?raw=1` | The same document as escaped source instead of rendered markdown — the view-source toggle. |
| `/api/health` | Uptime, scan history, `readErrors`, `state`, and `readErrorPaths` — the last twelve failing paths and their errno, for the status panel — and `recentChanges`, the last 20 paths the watcher reacted to. 503 when unwell. |
| `/api/content?q=` | Opt-in search inside Markdown and text files (P9-04): up to 1000 files ranked by occurrences, each with a snippet, plus the index size and what it left out. The index is built on the first call, never during a scan. GET only; 400 under two characters. `/api/health` reports `contentIndex` once it exists. `q=tag:name` matches frontmatter tags exactly instead of the text (P9-19). |
| `/api/file?path=` | One text document, rendered to HTML. PDF/image input returns 415. |
| `/api/raw?path=` | File bytes, including PDF MIME and byte ranges; `&download=1` requests attachment delivery. HTML redirects to the contained preview route. |
| `/api/preview?path=` | Redirects an HTML report to its signed directory URL. Like `/api/raw`, refused (403) to a cross-site request; the signed `/api/artifact/…` route is not, since the report's opaque-origin frame reads as cross-site. |
| `/api/artifact/<signed-directory>/<relative-path>` | Report and companion assets, contained to the report directory after resolving junctions/symlinks. HTML/SVG carry a response-level sandbox. |
| `/api/open?path=` | Opens a path with PowerShell `Start-Process`; add `&in=code` for VS Code, or `&reveal=1` to select it in its parent Explorer window (`explorer /select,`) instead of opening it. Same-origin only. |
| `/api/events` | Server-sent events; one `change` per settled watcher burst. |
| `/api/webmarks?source=` | Browser profiles with favorites, and the chosen profile's tree (the first profile by default). Same-origin only. |
| `/api/favicon?url=` | One icon per origin, resolved server-side and cached for the process. `http(s)` only, same-origin only, 404 on a miss. |
| `/api/roots` | `POST {dir, name, tint?}` mounts a folder as a shared root, `DELETE {name}` unmounts one. Applied live (scan lists, `resolveId()` gate, watcher, and the scan worker by message, so it keeps its caches) and written back to `sharedRoots` in the config. Answers once saved; the rescan runs after and its `change` event updates the tree. Same-origin **and** a loopback `Host` — an `allowedHosts` name is refused, so a tailnet device can browse but not widen what is served. Refuses drive roots, deny-listed folders and duplicates. A folder holding more than 2,000 images (`IMAGE_WARN`, counted by `countImages()` with a bounded walk) answers **409** with a plain-text warning instead of mounting; the same request with `force: true` adds it anyway, which is what the **Add anyway** button in Settings sends. |
| `/api/favorites` | `GET` the manual favorites, `PUT` `{roots}` to replace them. Same-origin only, JSON only, 5 MB cap, and the tree is rebuilt by `cleanTree()`. |
| `/api/frameable?url=` | `{frameable}`, which says whether the site's headers allow a hub tab to frame it. Cached per URL and hub origin, same-origin only. |
| `/api/folder-icons` | `GET` the `folderIcons` map (`{ "<top-level node id>": "<icon>" }`). `PUT {id, icon}` sets one folder's icon, `icon: null` clears it. Icon names are `[a-z0-9-]`, looked up in the page's built-in set; nothing reads a path from the id. Writes are same-origin **and** a loopback `Host`, like `/api/roots`. |
| `/api/scan-settings` | `GET` the hub's default `maxDepth` and each workspace's own and effective depth. `PUT {maxDepth}` sets the default, `PUT {workspace, maxDepth}` one workspace (`null` clears it back to the default). Written to that config file and rescanned live. Same-origin **and** a loopback `Host`, like `/api/roots`; a workspace is named, never a path. |

The watcher ignores three kinds of noise, all of which were measured driving real
rescans: build output and git internals, the hub's own logs (`hub.log`, `watchdog.log`,
`scan.json` all live inside a scanned root), and bare **directory** events — Windows
reports the parent directory alongside every file, and a directory name says nothing a
file event has not already said. That last one alone had the hub rescanning every ~8
seconds forever, because one repo rewrites a state file twice a second. The rule lives in
`ignoreWatchEvent()` and is covered by tests. Its one cost: a newly created *empty*
directory does not appear until something else triggers a scan.

Every response carries a Content-Security-Policy and is refused unless the `Host` header
is loopback or a name listed in `allowedHosts` ([remote access](../docs/REMOTE-ACCESS.md)).

## Sidebar context menu

Right-click any row in the tree — folder or file — for copy and launch actions (updated 2026-09-09). The same menu is on the sidebar's **Bookmarks** and **Recent** rows, and on any element in `#view` or `#crumbs` carrying `data-go` (set by `openNode()`, which every card, list row and search hit that opens a node goes through, and by `loadDoc()` on links to an indexed document). Bookmark group headers get `groupMenu()` instead: rename, fold, open all, copy links, new group, fold all, ungroup, and delete (the group and its bookmarks; a non-empty group arms on the first click and deletes on the second). From the keyboard, the **ContextMenu** key or **Shift+F10** on the focused row opens it under the row's name with focus on the first item; ↑/↓ move (wrapping), Home/End jump, Enter runs an item, Tab closes it, and Escape closes it and puts focus back on the row:

| Action | What it does |
|:---|:---|
| Open in New Tab | Opens the row in a new document tab (`openDocTab`). Hidden while the **Open documents in multiple tabs** setting is off. |
| Add / Remove Bookmark | Pins the row, or unpins it. The label reflects the current state; same action as the header's `☆ bookmark` button and `Ctrl+D`. See [Bookmarks and recents](#bookmarks-and-recents). |
| Rename Bookmark | Bookmark rows only. Opens the same in-place editor as double-clicking the label, which is otherwise undiscoverable. |
| Move to ‹group› / Move to New Group… / Remove from Group | Bookmark rows only. Files the bookmark under a group header in the Bookmarks view; see [Bookmarks and recents](#bookmarks-and-recents). |
| Copy Path | Absolute Windows path, backslashes. |
| Copy Relative Path | The tree id itself (drive-relative, `~/...` for user scope). |
| Copy Hub Link | Stable Hub URL for this item. The document header also preserves the current heading. |
| Copy as Markdown Link | Escaped `[name](<Hub URL>)`, including safe spaces and brackets. |
| Open / Open File | Same as the header button: PowerShell `Start-Process` on the path — browses into a folder, launches a file with its default app. |
| Reveal in Explorer | Reveals the row *selected* in its parent Explorer window (`/api/open?...&reveal=1`), rather than opening it. This is the one destination "Open" doesn't cover: a file's own containing folder. |
| Open in VS Code | `/api/open?in=code&path=...`. |

The menu distinguishes two kinds of absence. The synthetic Projects node has no path at all, so its path copies and launch actions are both disabled; it can still be bookmarked like any other row. A **pinned row whose file has gone missing** keeps its copy actions — the last known path is the useful thing when hunting for where a file went — and loses only the launch actions (`opts.missing` → `unlaunchable`, distinct from `virtual`). A pin the scan cannot describe gets a node synthesized from what the pin itself stores, so the menu never depends on the file still existing. Launch requests report invalid paths, missing files, and process failures; a successful response acknowledges the request, not a visually verified open application.

**Document tabs** share the hub-tabs strip with website tabs. A document tab is only a remembered `{doc, heading, scroll}`: there is still one `#view`, and `activateTab()` saves the outgoing tab's state and restores the incoming one through `go()`. The base **⌂** tab keeps its state in `tabs.base` and cannot be closed. Navigating changes the active tab's document, like a browser tab, and `go()` from a website tab lands on the last document tab (`tabs.lastDoc`). Right-clicking a tab opens the row menu for its document, led by Duplicate Tab, Close Tab and Close Other Tabs; a website tab gets Reload, Add to Favorites, Copy URL, Open in Browser Tab and the close actions instead. Tabs are not kept across a reload.

Originally implemented client-side as one `showCtxMenu()` in `index.html` (a `contextmenu` listener
on `#tree`, positioned/clamped to the viewport, closed on outside click/scroll/Escape) —
launch actions now use `open-native.mjs`, with paths passed through an environment variable to a fixed PowerShell command. `/api/open` returns 403/404/400 for invalid requests and 502 for launch failures.

## Photo libraries

The hub is a document console. Every file under a mounted folder is walked on each scan and listed in the page's tree, so a folder of thousands of photos makes scans and the sidebar slow for no gain. There was a separate lazy Pictures library until 2026-11-12 (`pictures.mjs`, `/api/pictures`); it was removed rather than maintained as a second code path. A folder named `Pictures` is now an ordinary shared root.

What is left is a guard at the door: `POST /api/roots` runs `countImages()` before mounting. It counts image files with a walk that stops as soon as it passes `IMAGE_WARN` (2,000) or has looked at 50,000 entries, so the check costs about the same for a huge library as for a small one. Over the limit, the route answers 409 and Settings shows the message with **Add anyway**. A root already listed in `sharedRoots` is not checked at startup. Images inside ordinary folders still preview, thumbnail and step with the arrow keys as before.

## Report browsing and recovery

PDF and HTML files have their own searchable types. Use `pdf:`, `html:`, or `image:` to narrow filenames; search shows the actual match total, a path for every result, and Load 200 More.

Search matches names, descriptions and paths only, until you press the **inside documents** chip beside the result count (P9-04). That adds a section listing the Markdown and text files (`.md .mdx .markdown .txt .rst .adoc`) whose contents contain the query, ranked by how often it occurs, each with a snippet around the first occurrence. Matching is literal: ASCII letters ignore case, other characters match exactly. The root and project chips apply to it; a type chip other than DOC replaces it with a note, since PDFs, HTML and images are not indexed. The chip is off for every fresh query and rides in the route as `content=1`, so Back restores it. The server builds the index lazily on the first such query and rebuilds it only when a scan changes, rereading only files whose size or mtime moved. Each file is capped at 64 KB and the index at 64 MB. Files are held as their raw UTF-8 bytes, so the heap cost roughly equals the index size; the section says when a cap left anything out. Measured over a 7,752-doc tree: a 3.6–4.7 s first build, 49.8 MB indexed and 51.5 MB of heap retained, 8 ms to rebuild after a rescan, and 80–100 ms per query. The build reads asynchronously (P9-55): over 11,208 docs it takes about 9 s, and the hub keeps answering other requests in milliseconds meanwhile; queries that arrive during it share the one build. The hosted demo has no server, so the section explains that instead.

Typo tolerance (P9-03) is a fallback, not a ranking change: `rankSearch()` in `navigation.mjs` runs the substring pass first and returns it untouched whenever it finds anything. Only an empty result falls through to an edit-distance pass (adjacent transpositions count as one edit) against each name, the name without its extension, and each word of the name. Queries under four characters get no tolerance, four to seven get one edit, eight or more get two. The count line then reads `close to “…” (no exact match)`. The Pictures section is searched server-side and stays substring-only.

Under the result count, two rows of filter chips narrow a search without navigating first: one chip per top-level root (Projects, Documents, Skills, Automations, the user-CLI root — whichever this hub has), and one per document type (DOC, HTML, PDF, IMAGE). Each row is single-choice and clicking the lit chip clears it. A chip and a typed prefix both apply, so `skill:` with PDF on is empty rather than one overriding the other. Pictures results are only fetched when no other root is chosen, and ask the server for the chosen type. The chips are toggle buttons (`aria-pressed`) in labelled groups, reachable with Tab and switched with Enter or Space; focus stays on the chip after the results redraw. A fresh search starts with no chips; refining the query keeps them.

PDFs use the browser's native iframe viewer, with Open and Download when the browser cannot render them. An HTML preview fills the whole main area under a compact header; its source view keeps the normal reading column. HTML previews resolve companion files through a signed directory route; nested `charts/`, scripts, styles, fonts, and JSON work within that directory. Parent-directory escapes and root-relative assets are not supported. HTML/SVG responses enforce a sandbox even when opened directly; signed preview URLs expire on server restart, so bookmark the stable Hub link instead.

Document links retain heading fragments, and Copy Hub Link preserves the selected heading. Old `#Projects/...` links still work; section destinations use `#<encoded-file-id>?heading=<encoded-heading>`.

A search has its own route too, so Back returns to the results you came from rather than the
document you were on before them. Searching sets `#?q=<encoded-query>`, adding `scoped=1` when the
project-scope chip is on, `limit=<n>` once Load 200 More has been used, and `root=<encoded-root-id>`
/ `type=md|html|pdf|image` for the filter chips, and `content=1` for the inside-documents chip; all are omitted at their defaults to keep the URL
short, and a `type` outside those four is ignored. Entering a search pushes one history entry and refining the query
replaces it, so typing does not add an entry per keystroke. A `limit` outside 200-20000 is clamped
rather than honoured. Because the query lives in the URL, a set of results is now a link you can
share or bookmark.

A failed refresh leaves the current page visible with a stale-data message and Retry. SSE reconnects also retry after a startup failure. File modification times now participate in the change signature, including same-size edits. `/api/health` exposes walk/Git/assembly/serialization/gzip timing fields under `lastScan.timings`.

The September 8 work passed 52 tests plus 11 live HTTP checks and a browser verification pass that confirmed nine acceptance criteria in Chrome. Narrow-pane layout and connection recovery were verified later with Playwright (P9-24 on 2026-10-03, P9-25 on 2026-11-06). See [the P7 shipping record](../docs/ROADMAP.md#p7-review) for exact coverage and remaining work.

## Bookmarks and recents

**How to use them: [`../docs/BOOKMARKS.md`](../docs/BOOKMARKS.md).** What follows is how they work.

The sidebar has five views, and `#activity`, a VS Code-style icon row above the header, picks one of them: **Explorer** (`#tree`), **Bookmarks** (pinned by hand), **Recent** (automatic, 20 items), **Favorites** (`#webmarks`; see [Favorites](#favorites)) and **Settings** (`#settings`; see [Settings](#settings)). `setSideView()` sets `#app[data-side]`, CSS shows only the matching host, and `renderPins()` builds only the list that is visible. The view persists in `hub.side` and defaults to the Explorer. Clicking the active icon calls `setRail(true)`, and in the rail the icons stack vertically and reopen the sidebar on their view. The Bookmarks icon carries a count badge (`#bm-count`).

Below 1024px, measured with `matchMedia` so root zoom doesn't shift it, the sidebar starts on the rail without overwriting the stored `hub.rail`. `setRail(on, persist)` keeps the viewer's own choice in `railPref`, and widening the window restores it. The same breakpoint lets the search field shrink to a 150px floor, ellipsizes breadcrumb ancestors before the current page, and wraps the document toolbar.

The list logic is pure and lives in `navigation.mjs` (`parseList`, `toggleBookmark`, `renameBookmark`, `moveBookmark`, `setBookmarkGroup`, `renameBookmarkGroup`, `groupBookmarks`, `pushRecent`, `resolveBookmarks`) so it is tested without a DOM; `index.html` owns the sidebar and the wiring. Three entry points — the document header's star button, the tree context menu, and `Ctrl+D` — all route through one `togglePin()`, so the button's `aria-pressed`, the menu label, and the sidebar cannot disagree. `Ctrl+D` prefers the tree's keyboard cursor over the open document.

`#pins` has its own `contextmenu` listener reusing `showCtxMenu()`, so pinned rows offer the same actions as tree rows. Rename dispatches a `dblclick` at the row's label rather than growing a second editor.

Bookmark groups are an optional `group` name on each bookmark, so a group exists while it has a member and the stored list stays one flat array; `groupBookmarks()` splits it into ungrouped rows followed by each group in first-appearance order, and `pinSection()` renders each part under a `.pingrp` header. A bookmark row's menu adds **Move to ‹group›**, **Move to New Group…** and **Remove from Group**; dragging carries the path rather than an index, and a drop on a row or header also sets the group. The sticky **New Group** button at the bottom of `#pins` creates a group before it has members — those names, and which groups are folded, live in `hub.bmgroups` (`{closed, empty}`), and `savePins()` drops a name from `empty` as soon as a bookmark carries it. Every rename — bookmark or group — goes through one `inlineEdit()`.

Storage is `localStorage`, so each browser and origin keeps its own list; `exportPins()` / `importPins()` in `navigation.mjs` write and merge a `project-hub-bookmarks.json` file (`{format, version, bookmarks, groups}`) from the footer icons, existing paths winning. Otherwise it is two lists of `{path, label, addedAt, group?}` plus the `hub.bmgroups` display state, and nothing else — no server component, no per-user server state, and no document contents. `parseList()` distrusts what it reads: a corrupted or older-format value returns an empty list rather than throwing, and duplicate paths collapse to one row.

Every scan re-resolves bookmarks against `S.byId`. A missing path is dimmed and kept, never dropped, because a temporarily unreadable folder must not silently eat pins; where exactly one node in the same root shares the basename, a single relink offer appears, and nothing is repointed automatically. Nothing is marked missing before the first scan lands.

Recent excludes `DIRISH` kinds, so folders you pass through do not fill it.

Rows are disambiguated in two tiers. `pinContext()` climbs the parent chain and stops at the first `repo` **or** scope-root ancestor, so one walk yields both cases: a file deep in a repo reports its repo, anything else reports its project or shared root. It renders right-aligned and dim, and is suppressed when it merely repeats the label. A path the scan does not hold has only its own parent folder to offer, so it falls back to that. Only when label *and* context still collide does the name itself pick up its parent folder, which is the two-READMEs-in-one-repo case; three `Agents` rows in three projects need no such help. That replaced an earlier collision-only rule that qualified names the context already distinguished, and it avoids keeping a hardcoded list of generic filenames.

Renaming swaps the label for an input in place rather than calling `prompt()`, which would block the whole page.

The search box is also a proper combobox as of the same day: `role="combobox"` with `aria-expanded`, `aria-controls` and `aria-activedescendant`, and one `syncCombobox()` that assigns row ids at sync time so the arrow keys walk the document and inside-documents listboxes as one contiguous sequence.

Together the September 8–9 work passes **64 tests** plus the live HTTP and browser checks recorded in [the P7 shipping record](../docs/ROADMAP.md#p7-review).

## Settings

The gear at the right end of the activity bar opens a Settings view (`#settings`, static markup in `index.html`). Every setting is a per-viewer preference kept in `localStorage`, like the theme:

| Setting | Key | Default |
|:---|:---|:---|
| Color scheme (all nine; the header keeps a Light / Dark switch for `paper` / `obsidian`) | `hub.theme` | `obsidian` |
| Interface size: 90, 100, 115 or 130%, which sets `--zoom` | `hub.zoom` | 115% |
| Show dot-folders first: `orderDots()` moves dot-named entries to the top of their group (folders, files) on every `reindex()` | `hub.dots` (`first` / `last`) | off: last, the scan's order |
| Open documents in multiple tabs | `hub.doctabs` (`on` / `off`) | on. Turning it off closes the document tabs and keeps the page on screen |
| Open websites in hub tabs | `hub.links` (`hub` / `browser`) | off: a browser tab |
| Sync with browser favorites | `hub.favsource` (`sync` / `manual`) | off: manual |

The pre-paint script in `<head>` applies the theme and the interface size before first paint, so neither flashes. It also moves every viewer onto `obsidian` once, recorded in `hub.design`: the page had always stored the scheme on load, so a stored `midnight` was never a choice. Whatever is picked after that stands. The view also has favorites import and export, **Clear recent documents** and **Reset sidebar width**, which clears `hub.sbw`.

### Settings file (Backup)

**Settings → Backup** exports and imports everything a person has set up as one `project-hub-settings.json`:

```json
{ "format": "project-hub-settings", "version": 1,
  "local":  { "hub.theme": "nord", "hub.bookmarks": "[…]" },
  "server": { "folders": [], "folderIcons": {}, "scan": { "defaultDepth": 10, "workspaces": [] }, "favorites": [] } }
```

| Part | Holds | On import |
|:---|:---|:---|
| `local` | The raw `localStorage` string of every key in `SETTINGS_KEYS` (`navigation.mjs`): bookmarks, recents, bookmark groups, Explorer folder order (`hub.rootorder`), theme, zoom, sidebar, tab and favorites preferences, reader settings | `hub.bookmarks` and `hub.recent` merge, existing rows winning; every other key is replaced. Keys outside `SETTINGS_KEYS` are dropped |
| `server.folders` | `sharedRoots` (`name`, `dir`, `tint`) | `POST /api/roots` for each name the hub doesn't have. A path missing on this computer is reported and skipped |
| `server.folderIcons` | `{ top-level id: icon }` | `PUT /api/folder-icons` per entry |
| `server.scan` | Default depth and each workspace's override | `PUT /api/scan-settings` only where the value differs, since each change rescans. Unknown workspaces are passed over |
| `server.favorites` | The manual favorites tree | Replaces an empty list; otherwise `mergeImport()` files it under one folder. An identical list is left alone |

`exportSettings()` and `importSettings()` in `navigation.mjs` own the format and are tested without a DOM. The page's part is the two buttons and `importServerSettings()`: there is **no import route** on the server. Import replays the file through the same validated, loopback-only routes the Settings view uses, so from a phone or the static demo only `local` is applied. After writing `local` the page reloads, because every preference is read from `localStorage` at startup and the page in memory would otherwise write its old lists back. Anything not applied is carried across the reload in `sessionStorage` (`hub.importnote`) and shown under the buttons.

Adding a setting: a new `localStorage` key goes in `SETTINGS_KEYS`, and a test fails if the page writes a key that is neither there nor on its not-exported list (`hub.design`, a one-time marker). A new server-side setting needs the export handler, `importSettings()` and `importServerSettings()` updated together. The checklist is in [`AGENTS.md`](../AGENTS.md#adding-or-changing-a-setting).

The sidebar's right edge is a drag handle and, since 2026-11-03, a focusable `role="separator"` (window-splitter pattern) that announces its width through `aria-valuenow`. Tab to it, then ←/→ (or ↓/↑) move it 16px, Shift moves 64px, Home and End jump to the 200px minimum and 480px maximum. A keyboard resize is saved to `hub.sbw` just like a drag. The key mapping is `sidebarKeyWidth()` in `navigation.mjs`.

## Favorites

The fourth activity-bar view (`web`) has two sources, and the Settings switch picks one.

**Manual, the default.** This is the hub's own list, which `/api/favorites` keeps in `favorites.json` beside the server config. The file is gitignored. It works the way a browser's favorites do. **+ link** and **+ folder** add to any folder. ✎ edits a name or URL, and × deletes. Drag a row onto a folder to file it there, or onto a link to put it before that link. A link dragged in from a page or the address bar becomes a new favorite. Every edit can be undone once with ↶. The tree edits are pure functions in `favorites.mjs` (`insertNode`, `removeNode`, `editNode`, `moveNode`), so they are tested without a DOM. The client re-renders at once and then queues a whole-list `PUT`, so saves land in order. On the server, `cleanTree()` rebuilds whatever arrives field by field, keeping names, `http(s)` URLs and folders only, with caps on size, depth and node count. `saveFavorites()` writes a temporary file and renames it over the real one. `PUT` requires `application/json` and `sameOrigin`, so another site cannot write the list.

**Row menu.** Right-clicking a favorites row (or the ContextMenu key / Shift+F10 on it) opens `favRowMenu()`, wired through the same host loop as the tree, pins and tabs menus. Each rendered row is mapped to its `{n, pos}` in the `favRows` WeakMap; a search hit has `pos: null`. A link gets **Open in New Hub Tab** (`openSite(url, name, { force: true })`, which ignores the hub-tabs setting; the item is disabled and relabelled *blocked by site* when `tabs.frameable` already says no, or when `checkFrameable()` says so while the menu is open), **Open in New Browser Tab**, **Copy URL** and **Copy as Markdown Link**. A folder gets **Open All in Hub Tabs** / **Open All in Browser Tabs** over `linksIn()` (`favorites.mjs`, subfolders included), disabled over `OPEN_ALL_MAX` (20) links, and **Copy All URLs**. Open All in Hub Tabs calls `openSite()` with `fallback: false`, so a refusing site is counted in one toast instead of opening a browser tab; Open All in Browser Tabs opens them in a loop and says to allow pop-ups, because a browser grants one pop-up per click. The manual list adds **Edit…** / **Delete** on links and **Add Link Here…** / **New Folder Here…** on folders (the form preselects that folder through `fav.form.parent`), plus **Rename…** / **Delete Folder** below the roots. Sync mode and search hits get the open and copy items only. Shift+right-click is left to the browser's own link menu.

Imports go in the way a browser's import does (`mergeImport()`). Into an empty list, a toolbar folder fills the Favorites bar and the other roots merge by name. Into a list that already has favorites, they arrive as one **Imported from …** folder on the bar. **Import bookmarks file…** reads the Netscape-format HTML export every browser writes. `parseBookmarksHtml()` tokenises it, so the same code runs in the tests. **Import** copies an Edge, Chrome or Brave profile once. **Export bookmarks file** writes the same format back out (`toBookmarksHtml()`), so the list can be imported into any browser.

**Browser sync.** `/api/webmarks` reads the Chromium `Bookmarks` JSON of each Edge, Chrome and Brave profile it finds, every time the view opens, so an edit made in the browser shows up here on the next open. Profile names come from each browser's `Local State`. The client sends a source id, and the server only accepts one that is in the list of profiles it discovered, so a request can never name a file path. This mode is read-only on purpose. A running browser rewrites that file whenever it likes, so a write from here would be lost or would corrupt it.

In both modes only `http(s)` links are kept. That drops bookmarklets, which would otherwise run in the hub's origin, and `edge://`/`chrome://` pages, which a web page cannot open. Rows are real `<a target="_blank">` links, so middle-click, Ctrl+click, dragging and the native link menu behave as they do in a browser. A plain click follows the hub-tabs setting (`followLink()`). Top-level folders start open. Search matches both names and URLs and shows at most 500 results. A redraw after an edit keeps the scroll position.

**Favicons.** Chromium keeps its icons in a SQLite database, and a zero-dependency server cannot read one. `/api/favicon` finds icons the way a browser does in the first place. It reads the page's `<link rel=icon>` tags, ranked nearest to 32px, and falls back to `/favicon.ico`. It sniffs the image type from the bytes, because `.ico` files are served with every content type there is, and it caches one result per origin, misses included. The lookup is server-side, so the list of sites never goes to a third-party favicon service. Some sites block non-browser requests with bot protection. For those, the `<img>` retries `https://<origin>/favicon.ico` straight from the browser before it draws a letter tile. The client remembers where each origin ended up (`iconFallback`), so a redraw never asks again for an icon that already failed. An SVG icon gets a script-free CSP of its own.

## Hub tabs

With **Open websites in hub tabs** on, a plain click on a favorite, a Live Sites card or a web link in a document opens the site in a tab inside the hub (`openSite()`). A tab strip (`#tabs`) appears under the header, shared with the document tabs described under the context menu above. The **⌂** tab is the base document view, and each site gets a tab with its favicon, a close button, and middle-click to close. The active site tab has ↻ reload, ☆ add to favorites and ↗ open in a browser tab. Frames live in `#frames` and stay alive while hidden, so switching tabs never reloads a page. Opening a document from the tree, or typing a search, brings back the last document tab (`tabs.lastDoc`).

The strip is styled like a browser's: the active tab takes `--bg`, has no bottom edge and a green top line, so it opens into the page. The strip's baseline is an inset `box-shadow`, not a border, because `overflow-x: auto` clips children at the padding box and a border could never be painted over.

A site that forbids framing shows a blank "refused to connect" page inside an iframe, and the page has no way to detect that. So the server asks the site first. `/api/frameable` fetches the URL and reads `X-Frame-Options` and CSP `frame-ancestors` (`allowsFraming()`). A `frame-ancestors` list counts as a yes when it holds `*` or the hub's own origin (`http://` plus the Host the browser used), so an app can let the hub in and still refuse everyone else, as Promptbook does with `FRAME_ANCESTORS`. The answer is cached per URL and hub origin. An unreachable site counts as not frameable, and so does an error or bot-challenge response (403, 429, 5xx), because that page's headers say nothing about the real site's. A header sent twice (`SAMEORIGIN, SAMEORIGIN`) is split and checked value by value. A site that refuses opens in a browser tab. A toast names the site and says why. While hub tabs are on, favorites and Live Sites cards are also checked ahead of time: `watchEmbed()` observes each one with an `IntersectionObserver` and, as it scrolls into view, asks `/api/frameable` through `checkFrameable()`. That runs at most four checks at once, asks each URL once per page load, and moves a clicked link to the front of the queue. A site that refuses gets a **↗ browser** label before anyone clicks it. Flipping the switch redraws the view, so the labels appear or disappear with it. Refusal is common: of 52 real favorites and Live Sites checked on 2026-09-29, 31 refused, among them GitHub, Google, Reddit, Notion, Claude, Microsoft 365 and Hugging Face. No web page can embed those, so the setting cannot change that. Sites that need a sign-in may also show as signed out inside a frame, because browsers block third-party cookies there.

Every frame is `sandbox`ed with scripts, same-origin (its own origin, not the hub's), forms, popups, downloads and modals, and deliberately without `allow-top-navigation`, so a framed site cannot navigate the hub away. The page CSP gained `frame-src 'self' http: https:` for these frames.

## Folder list view

`viewFolder()` renders either cards or a four-column list — name, type, modified, size — chosen by a toggle in the folder header and remembered per browser in `hub.folderview`. Cards stay the default and are unchanged; the list is flat by design, since splitting it into titled groups is what the card view is for.

Columns sort by click, and **folders come first only for the name and type sorts**. Sorting by modified or size means the key *is* the question, and burying the file you edited a minute ago under seven month-old folders is the opposite of the answer. A folder's size column shows its child count.

**Modified times are fetched per folder, not scanned into the payload.** `mtime` is deliberately non-enumerable on scanned nodes (`stampNode`), because a timestamp on all ~40,000 of them is payload weight nobody reads. `folderStamps()` reads one directory's immediate children — no recursion, no file contents — and `/api/stat` returns it keyed by **name**, since the client already holds the ids and repeating the folder prefix per row is the same waste at a smaller scale. The endpoint goes through the same `resolveId()` gate as every other path-addressed route: 403 outside the roots or inside a secret directory, 404 for anything that is not a readable directory.

The client caches one response per folder and invalidates the whole cache when a new scan lands, so a timestamp can never outlive the scan it was read under; a reply arriving after that invalidation is dropped rather than repopulating it. Measured on a 1,250-entry folder: **39 ms and 47 KB** for the stat call, **zero long tasks and 0 ms total blocking** for the render.

## Reader tools

A long README is a document, not just a file. `viewFile()` gives markdown five things, all in the panel header except print, which is a document-level action and lives with the header buttons.

| Tool | How it works |
|:---|:---|
| **Outline** | Built from the headings that actually rendered, so it can never disagree with the document. Clicking one scrolls and writes the same `?heading=` route a cross-document link would reach, so the two cannot drift. |
| **rendered / source** | Mirrors the HTML preview tabs. Source is `?raw=1` on `/api/file`, honouring the note left when `raw` was removed from every reply — it was 44% of the bytes of a large README. Session state, like `S.htmlMode`. |
| **Copy buttons** | One per `pre.code`, appended to the rendered block so it copies exactly what is on screen. Hidden until hover or focus. |
| **Width and size** | `↔` cycles 82ch (default) → full → 64ch, `A` cycles 100 → 112 → 125 → 90%. Both set CSS variables on the `.md` container. The measure is a `ch` unit, so it tracks the text size rather than fighting it. |
| **Print** | A `@media print` block that hides every bit of chrome and prints the document in black on white. |
| **Metadata strip** | P9-19. When the frontmatter has tags, a `status` or date fields, `/api/file` returns them as `meta` and a strip shows them above the body. Each tag links to a `tag:name` content search, which matches frontmatter tags exactly. The strip goes in after `loadDoc` rewrites the body's links, or its tag links would be rewritten too. |

Two placement details. The measure applies to `.md > *`, not `.md`: the panel chrome stays full width, and a wide table or code block is held to the measure and scrolls inside it — both already carry `overflow-x`, so nothing is clipped. And width and size persist (one `hub.reader` key holding two **names**, not indexes, so a stored value cannot silently mean something else when either list changes), while the source toggle and the outline are per-session — the same split the HTML preview tabs already use.

## Image browsing

Image cards carry a thumbnail, and the viewer has real controls: **fit / 100% / − / +** zoom, the image's natural dimensions, **prev / next** through the images in the same folder with a `3 of 1250` counter, and left/right arrow keys.

Thumbnails are `loading="lazy"` and `decoding="async"` — native lazy loading is the whole mechanism, so there is no observer to write or get wrong. Measured on a 1,250-image folder: **40 fetched, 32 KB, zero blocking**. They use `object-fit:contain`, because these folders hold as many icons and diagrams as photos and a thumbnail that crops the subject out of frame is worse than one with space around it.

> **ponytail:** the browser downscales the full file rather than a generated thumbnail. A real thumbnail cache needs an image decoder, which this zero-dependency server has not got. Revisit only if a folder of very large originals actually feels slow.

Zoom is session state shared across images, so flipping through a folder at 100% stays at 100%; `null` means fit, which is what the viewer has always done. Arrow keys only apply while an image is open and neither the tree nor the search box has focus — both already own the arrow keys — and `Alt`+arrow stays Back/Forward.

### The SVG sandbox, and why images were blank

Building this surfaced a **pre-existing defect from P7-06** (2026-09-08). SVG is active content, so `/api/raw` gave it the report sandbox CSP — but a `sandbox` directive puts the response in an opaque origin, and Chrome then refuses to decode it inside an `<img>` at all: a blank box, `naturalWidth === 0`, and **no error event to catch it**. That silently broke every SVG preview and every SVG embedded in a markdown document for a day, and it is why the first thumbnail pass rendered 1,250 empty frames.

The fix negotiates on `Sec-Fetch-Dest`, which the browser sets and page script cannot forge: a request whose destination is `image` gets the hub's ordinary strict CSP, because the HTML spec already disables scripting for SVG loaded as an image, so the sandbox buys nothing there. **Every other destination — document, iframe, object, empty, or absent — keeps the sandbox**, which is the case P7-06 was actually about. Failing closed on a missing header keeps a non-browser client sandboxed. A regression covers all six destinations.

## Scan status detail

`● scanned 09:32` was the whole story, and a green `ready` sat on top of nineteen read errors without a word. Clicking the status line (or pressing Enter on it — it is a real button) opens a panel with the numbers behind it: last successful scan and its age, duration, node count and gzipped payload, the walk/git/assemble/serialize/gzip split from `lastScan.timings`, the mounted projects, and the read errors.

**The read errors are the point.** A count is not actionable, so `noteReadError()` keeps the last twelve failing paths with their errno — bounded, deduplicated by path, and paths only, never content. `/api/health` exposes them as `readErrorPaths` with relative ids, and any that is still in the tree is clickable straight to the document. `readErrors++` now exists in exactly one place, which a regression pins so a future call site cannot go back to a bare increment. On this workspace the panel immediately named what the count had been hiding: `EISDIR` and `ENOENT` under `~/.gemini/skills/`.

The panel reuses the context menu's floating layer wholesale — same element bookkeeping, same dismissal on Escape, outside click, scroll, resize and blur — so there is only ever one floating layer, and opening a tree context menu replaces it.

**The indexing text was also wrong.** "only docs and config are indexed" predated PDF, HTML-report and image support and understated `DOC_FILE` badly. Folder pages now say *"N other files here that the index skips — see what's indexed"*, and that phrase opens the panel's **What gets indexed** section rather than pointing nowhere. A regression asserts the panel's file-type list still matches `DOC_FILE`, so the replacement cannot rot into a new lie.

**Scan history** (P9-20). `/api/health` returns `recentScanMs`, the durations of the last 20 scans (`SCAN_LOG_MAX`), and the panel draws them as a small SVG line under the latest duration, with the range beside it. The line's colours come from CSS, because a `var()` in an SVG presentation attribute never resolves.

## Repo and document insights

Added 2026-11-06. Each one reads only what is already in reach of a scan or a single request, and none of them makes a scan slower.

| Feature | Where | How it works |
|:---|:---|:---|
| **Uncommitted changes** (P9-10) | Repo page, when the repo is dirty or has a conflict | `/api/repo/changes` lists `git status` (capped at 300 files). Clicking a file loads its diff from `/api/repo/diff`: against HEAD, or the file's text if it is untracked. Diffs are cut at 256 KB. Only listed files are served, and each passes the deny list. Denied files still appear in the list by name. |
| **Roadmap progress** (P9-17) | Repo table column, repo page row | `roadmapProgress()` counts `- [x]` against `- [ ]`, `[-]` and `[!]` in `docs/ROADMAP.md` (or `Docs/`), skipping code fences. Cached by mtime. |
| **Routine pass/fail** (P9-12) | Routines list and schedule | `routineStatus()` reads the last 16 KB of a routine's newest log. An `[ERROR]` line means failed; `[DONE]`, a "completed" line or exit code 0 means ok; anything else is unknown. |
| **Changed this week** (P9-18) | Portfolio overview | `recentDocs()` lists documents modified in the last 7 days, newest first. It sends 100 and the total; the overview shows 12 with a "show all". The section starts folded (`FOLDED_BY_DEFAULT`); opening it is remembered as `open:Changed this week` in `hub.collapsed`. |
| **Link check** (P9-11) | `check links` on folder and repo pages | `checkLinks()` reads the Markdown under the folder (first 2,000 documents) and reports links that are malformed, absolute, outside the roots, or point at a missing file, image or heading. Headings use the same slugs as the renderer, plus `<a id>` / `<a name>` anchors. It runs only when asked. |
| **Tag search** (P9-19) | Content search | `tag:name` matches frontmatter `tags` / `tag` / `keywords` exactly. Tags are parsed when the content index reads a file and reused while the file is unchanged. |

## The watchdog

The AI Lab hub died of a file-descriptor leak on 2026-08-31 and nobody noticed for hours,
because nothing was checking. `Watch-Hubs.ps1` is what checks now, available for optional Task Scheduler setup:

| | |
|:---|:---|
| Task | `\AI-Maintenance\Project Hub Watchdog (15 min)` |
| Runs | optional: every 15 minutes, as the configured local user, through `run-watchdog-hidden.vbs` → `pwsh -NoProfile -ExecutionPolicy Bypass -File Watch-Hubs.ps1 -Restart -Quiet` |
| Log | `watchdog.log` beside this file — one line per run, trimmed at 512KB |
| Exit code | `0` all healthy, `1` something needed attention |

> [!WARNING]
> **The task's action must stay pointed at `run-watchdog-hidden.vbs`, not `pwsh.exe`
> directly.** It originally ran `pwsh.exe -NoProfile ... -File Watch-Hubs.ps1` straight
> from Task Scheduler, which popped a visible PowerShell window every 15 minutes —
> noticed 2026-09-07. `-WindowStyle Hidden` alone doesn't reliably fix this: it only
> hides the console *after* Windows creates it, and with Windows Terminal as the
> default terminal application the window can still surface visibly (same trap as
> DeepSeek Harness's `run-hidden.vbs`, 2026-08-24). The VBS wrapper's
> `WScript.Shell.Run(cmd, 0, True)` creates the process hidden from the start and waits
> for it, so `Last Result` in Task Scheduler still reflects the script's real exit code
> — verified via a manual `schtasks /Run` after the fix (`Last Result: 0`, log line
> written normally, no window).

It restarts through `Start-Hub.ps1`, so a process that merely happens to hold the port is
still never killed. Verified by killing a hub outright: detected and back up in seven
seconds, with the whole thing in the log.

Using [Cronsole](https://cronsole.ai-automation-tools.dev/)? The same task is a template,
`project-hub-watchdog` in the `project-hub` pack ([`registry/`](../registry/index.json),
built by `scripts/build-registry.mjs`). Import `registry/packs/project-hub.json` into
Cronsole's templates, give the template the path to `run-watchdog-hidden.vbs`, and it
registers the 15-minute task with the hidden wrapper already in place. (The Cronsole
gallery doesn't list the pack yet; publishing it is P9-68.)

```powershell
.\Watch-Hubs.ps1                      # report only
.\Watch-Hubs.ps1 -Restart             # what the scheduled task runs
schtasks /Change /TN "\AI-Maintenance\Monitoring\Project Hub Watchdog (15 min)" /DISABLE
```

**A hub you stop on purpose comes back within 15 minutes.** Disable the task first if
that is not what you want.

## The config

Since 2026-09-07 there are two config shapes, not one — the server's own (port, title,
favicon: there's only one process now) and one small config per project it mounts.

**The server config** (e.g. `../project-hub/hub.config.json`):

```json
{
  "name": "Portfolio",
  "port": 4273,
  "title": "Project Hub",
  "base": "D:/Work",
  "favicon": { "glyph": "/", "ink": "#5fe3a1", "line": "#2f6b52" },
  "sharedRoots": [
    { "name": "Documents", "dir": "D:/Work/Documents", "tint": "var(--red)" },
    { "name": "Notes", "dir": "D:/Work/Notes", "tint": "var(--orange)" }
  ]
}
```

| Key | Required | What it does |
|:---|:---:|:---|
| `port` | ✅ | Integer 1024–65535. |
| `base` | ✅ | The workspace drive root. Every id in the tree is a path relative to this, and `/api/*` refuses anything that resolves outside the mounted roots. |
| `name` | | Cosmetic — the startup log line and `/api/health`'s `workspace` field fall back to it when no project is discovered. Defaults to `Portfolio`. |
| `title` | | Browser tab title. Defaults to `Project Hub — <name>`. |
| `favicon` | | `{ glyph, ink, line }` — one or two characters and two hex colors. The SVG is built server-side. There is exactly one favicon per process; it is not per-project. |
| `allowedHosts` | | Exact hostnames the hub answers to besides loopback, e.g. a tailnet's MagicDNS name behind `tailscale serve`. Lowercase, no port, no wildcard. The bind stays `127.0.0.1`. See [remote access](../docs/REMOTE-ACCESS.md). |
| `frameAncestors` | | Exact http(s) origins allowed to show the hub in a frame, such as a Suite shell at `http://localhost:9005`. Empty (the default) sends `frame-ancestors 'none'`. Set, they go into the CSP's `frame-ancestors` and the page's `frame-ancestors` meta tag, and **embed mode** talks only to them: framed with `?embed=1`, the hub hides its theme switch and sidebar glyph, posts `{suite:1, contract:1, type:'ready', app:'hub'}` and a `route` on every hash or history change, and takes `{suite:1, type:'theme', value:'light'\|'dark'}` from its parent (keeping your palette when it already matches). |
| `folderIcons` | | `{ "<top-level node id>": "<icon>" }` — icons from the built-in Material Icon Theme folder set, shown in place of a top-level folder's dot. Set from **Settings → Folder icons** (see `/api/folder-icons`), which rewrites only this key. An entry that fails validation is dropped at load. |
| `sharedRoots` | | `[{ name, dir, tint }]` — folders mounted next to every project. `tint` is any theme colour var and defaults to `var(--dimmer)`. Also editable from **Settings → Folders** (see `/api/roots`), which rewrites only this key. |
| `maxDepth` | | Default directory recursion for every workspace that sets none of its own, and for the shared roots: integer 1–32, default 10. Also editable from **Settings** (see `/api/scan-settings`). |

> [!NOTE]
> **`base` and `sharedRoots` are the only machine-specific values in the codebase.** They
> used to be `const`s in `hub.mjs`, which meant a checkout on another disk was a source
> edit. Both real configs are gitignored — copy `hub.config.example.json` and
> `../projects/_example/hub.config.json.example` and point them at your own paths.

The config folder is also the server's own directory — `hub.log`, `hub.err.log` and
`scan.json` are written there.

**A project config** (e.g. `../projects/Example_Workspace/hub.config.json`):

```json
{
  "name": "Example_Workspace",
  "dir": "D:/Work/Projects/Example_Workspace",
  "repoScope": { "groups": ["Live_Apps", "Other_Apps", "Tools", "Draft"] }
}
```

| Key | Required | What it does |
|:---|:---:|:---|
| `name` | ✅ | Display name of the project root, and the label on the tree's top node. |
| `dir` | ✅ | Absolute path to the workspace. Backslashes and a trailing slash are normalised. |
| `repoScope` | | Which of *this project's* repos reach its overview table: `groups` for a `Repos/<group>/` tier, `pathPrefix` for a flat `Repos/`, neither for all. Setting both is rejected. |
| `maxDepth` | | Directory recursion below the workspace root: integer 1–32, default 10. Raise it for deeply nested deliverables (for example, 12 for a design workspace), then restart the hub. Larger values scan more files; other workspaces and shared roots keep their own limits. |

`loadConfig()` validates the server config (`port` required); `loadProjectConfig()`
validates a project one (`name`+`dir` required, no `port`) — both share the same
dir-normalization and `repoScope` XOR-checking helpers, so the two validation paths can't
quietly drift apart.

`discoverProjects()` finds every `projects/<name>/hub.config.json` at startup (sorted
alphabetically by folder name) and builds one node per project — but instead of putting
those at the top level, `scanTree()` nests them all under one synthetic `@projects` node
(`kind: 'projects'`) so the tree shows a single **Projects** folder rather than three more
top-level roots next to Documents. `SHARED_ROOTS` (whatever `sharedRoots` names — here
`Documents`, `Automations`, `Links`) stay top-level, and
— along with `USER_RUNTIMES`
(`~/.claude`, `~/.codex`, `~/.gemini`, `~/.agents`, `~/.config/opencode`) — are identical
regardless of which projects are mounted, so they stay hardcoded in `scan.mjs` and are
scanned exactly once no matter how many projects there are — before the merge, running
three hubs meant scanning this same content three times over.

Shared roots — and every ordinary directory the walker visits — carry `docFirst: true` whenever
they hold a `README.md` (or `index.md`/`INDEX.md`). The flag is the whole mechanism behind the
README-first landing view: `renderPage()` checks `docFirst && doc` before it dispatches on
`kind`, so such a node reaches `viewDocFirst()` instead of `viewOverview()`/`viewFolder()`.

What does **not** get the flag is the interesting half, and it is decided at the point the node
is built rather than by a name check in the client:

- **Project roots.** `SHARED_ROOTS.map()` passes `shared` explicitly; `PROJECTS.map()` is
  arrow-wrapped so `Array.map`'s index argument cannot become a truthy `shared` for every
  project after the first. (It did, once. The symptom is silent and looks like a scan bug.)
- **CLI runtimes** (`kind === 'cli'`), which have `viewCli()` — a real page, not a fallback.
- **Repos, and bucket entities** (skills, commands, sub-agents, routines, styles, hooks), which
  are built in their own branches of `walk()` and already render their document beside the git
  box or the metadata box.

The net effect on this machine is roughly 1,600 folders opening on their own README, and
every purpose-built page untouched.

A shared root may nest inside another one: a root at `Documents/Research`, say, mounted separately
because it is a destination in its own right rather than a branch of the docs tree. `MOUNTED_ROOTS`
(every root's dir, lowercased) is checked in `walk()` beside the `SKIP_DIRS` and dot-dir rules, so
the `Documents` walk stops at that folder instead of indexing the same subtree a second time
under a second parent with the same node ids.

The `@projects` node has no filesystem path of its own — nothing to `git`, copy, or open
— so it gets its own client-side view (`viewPortfolio()`, unchanged name) instead of
falling through to the generic folder view that would try to build "open"/"copy path"
buttons from a path that doesn't exist. Client-side, `topAncestorOf(id)` (used
everywhere a repo/runtime/search hit needs to know which project it belongs to) stops
climbing at the nearest `root`/`docroot`/`userroot` ancestor rather than climbing all
the way to "no parent" — otherwise, with projects nested one level deeper now, it would
climb straight past the project and land on the Projects folder itself.

A shared root that later falls inside a scanned workspace is the case worth studying, because
it fails in the direction nobody looks. Say a skills library lives at
`Documents/Notes/Skills/.skill-library` — inside the `Documents` root already, but dot-prefixed
to keep an editor's indexer off it, which also puts it behind the walker's dot-directory rule.
Mounting it as its own root shows it at the top of the tree instead of three levels down, and
leaves `DOT_OK` alone. That is a root earning its place.

Move that same folder to `Projects/<Workspace>/Repos/Private/Tools/skill-library` and the root turns
harmful: the workspace's `repoScope.groups` already covers `Tools`, so the folder is mounted
twice. **The visible symptom is a missing row, not a duplicated one** — every node still serves
correctly under the workspace path, but the repo drops out of the repos list entirely while its
siblings keep their entries. A shared root is for a folder **no scanned workspace reaches**; the
moment a workspace reaches it, delete the root rather than repointing it.

Image files anywhere in any root render as `kind: 'image'`: `kindOfFile()` recognizes
`png/jpg/jpeg/gif/svg/webp/avif/bmp/ico`, and the UI shows them inline via `/api/raw`
instead of trying to load them as text.

## Adding a project

1. Make a folder under `../projects/`, named after the project.
2. Write a `hub.config.json` in it — `name`, `dir`, and `repoScope` if it needs one. No
   port, no favicon — those belong to the one server config, not to a project.
3. `npm test` — the suite checks the new config parses and its `dir` exists.
4. `.\Start-Hub.ps1 -Restart` from `../project-hub` (the server reads `projects/` once at
   startup, so a new project needs a restart to be picked up — same as any other
   `hub.mjs` change).

There is no longer a per-project port, favicon, or `Start-Hub.ps1` shim to copy — those
belonged to the old one-process-per-project design. Adding a *server* (a genuinely
separate instance, its own port) is the old procedure: a sibling folder next to
`Project-Hub`, a server-shaped `hub.config.json`, a copy of `Start-Hub.ps1` — but that's
now a rare thing to want, since mounting another project inside the existing one is
almost always the right move instead.

## Tests

```powershell
npm test          # node --test hub.test.mjs reports.test.mjs webmarks.test.mjs favorites.test.mjs
```

120 tests, no framework or dependencies to install. One of them (P9-22) runs `node --check` over every `hub/*.mjs` and both inline scripts in `index.html`, so a syntax error in code only the browser loads still fails the suite. In a fresh clone they run against the example configs; once you copy a real `hub.config.json`, they also check that each workspace's `dir` exists, so an unedited workspace copy fails until it points somewhere real. Report and stat tests create and clean isolated temporary fixtures, including a junction-escape check.

The September 9 additions are mostly of two shapes. **Pure logic**, testable with no DOM: the bookmark list (storage round-trips with junk and duplicate input, Recent's ordering, deduplication and cap, an unresolved entry surviving a scan and recovering when its file returns) and `folderStamps` (names not ids, immediate children only, `null` for a non-directory). **Wiring checks over `index.html` and `hub.mjs`**, which catch the thing a unit test cannot: that `/api/stat` still goes through `resolveId`, that a new scan still invalidates the timestamp cache, that `readErrors++` still has exactly one call site, that source view is still gated behind an explicit `raw=1`, that thumbnails are still lazy, that the arrow keys still yield to the tree and to text fields, and that no `localStorage` key outside the known set is ever written. Plus one HTTP test covering the SVG sandbox across all six fetch destinations.

The one that matters most is the least interesting to read — `no stray control bytes in
any source file`. Both production defects found in the August audit were invisible
characters written by a careless patch script.

The next most valuable are the eight around `sanitizeHtml()`. Raw HTML in a README is
passed through so house-style headers keep their logo hero and badge rows, and the filter
that used to guard it was defeated two ways during the audit. It now tokenises each tag
and **rebuilds** it: a tag has to be on the allowlist to survive, an attribute has to be
on its tag's list to exist, `href`/`src` are scheme-checked, and every value is re-quoted
and re-escaped. Raw HTML is buffered across lines too, so a tag split over several lines
is filtered as one tag rather than in halves.

That filter and the Content-Security-Policy are not redundant. The CSP is what makes a
bypass harmless; the filter is what stops there being one.

---

<p align="center">
  <a href="../README.md">← Project Hub</a> ·
  <a href="../docs/ROADMAP.md">Roadmap</a> ·
  <a href="../project-hub/README.md">Project Hub →</a>
</p>

<p align="right"><sub><a href="#hub-top">back to top</a></sub></p>
