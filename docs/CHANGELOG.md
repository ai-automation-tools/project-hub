<a id="changelog-top"></a>

<h1 align="center">📝 Changelog</h1>

<p align="center"><em>What changed, newest first, one line per meaningful change.</em></p>

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/↩-Documentation-6B7280?style=for-the-badge" alt="Back to Documentation"></a>
</p>

---

Why each change was made, and how it was measured, lives in the [roadmap](ROADMAP.md).
This file is the short version. Every item ticked in [P9](ROADMAP.md#remaining) adds a line here
in the same commit, tagged *(roadmap: P9-NN)*.

## Unreleased

- **Roadmap sweep: P9-73 added, "Where we are" refreshed.** This machine's watchdog task still starts through VBScript, so re-pointing it is now an owner item; the note was dated 2026-12-12 and now includes P9-14. No item changed state.
- **Copy context for an agent.** Pick files in the Explorer tree (Ctrl+click, Shift+click for a range, Ctrl+Space or Shift+arrows from the keyboard, or *Select for Context* in any file's row menu), then **Copy context** in the bar under the tree copies one line per file: title, relative path and Hub link. *Include contents* is off by default and adds the files' text, up to 20,000 characters a file and 60,000 in all, naming whatever was left out. The tree now marks the open document with `aria-current`, and `aria-selected` means picked *(roadmap: P9-14)*
- **Hub architecture diagram re-pinned.** Line ranges follow the current code, and the diagram now says `/api/open` works only from the computer running the hub
- **The watchdog no longer needs VBScript.** Its scheduled task now runs `conhost.exe --headless pwsh.exe … -File run-watchdog-hidden.ps1`, which opens no window. A headless conhost always exits 0, so the new wrapper hands it the watchdog's exit code and the task's last result still says when a restart was needed. The Cronsole template (1.1.0) and the scaffold skill use it. An existing task keeps working until Windows turns VBScript off, around 2027: re-point it before then. `run-watchdog-hidden.vbs` stays for one release *(roadmap: P9-72)*
- **Security: files open only from the computer running the hub.** `/api/open` (open, open in VS Code, reveal in Explorer) now refuses a request whose `Host` isn't loopback with 403, like adding a folder already did. With `allowedHosts` set and no access token, a device on the tailnet could launch any file in a mounted root on the PC; it can still browse and read *(roadmap: P9-71)*
- **Roadmap sweep: "Where we are" refreshed.** The note was dated 2026-11-28; it now lists what shipped since (P9-13, P9-64, P9-65, P9-67, the docs-site move) and what is open (P9-71, P9-72, the owner items). No item changed state.
- **Architecture diagram re-pinned to current main.** Weekly check: `hub/index.html` and `hub/scan.mjs` grew (folder landing pages, a new Settings option) and `demo.yml` now redeploys on every push to `main`; the eight cited line ranges moved and are updated, and no label, connection or card became untrue.
- **Roadmap refresh: P9-72 added, a watchdog launcher that doesn't need VBScript.** The watchdog's task starts through `wscript.exe`, and Windows stops enabling VBScript by default around 2027, which would stop the watchdog with no error. It goes at the top of P9 because 2027 is three weeks off and the fix for `pwsh -WindowStyle Hidden` hasn't shipped.
- **HTML pages that load `../` assets render in the preview.** The signed artifact scope was the page's own folder, so a generated site's `../_assets/site.css` resolved out of the token and answered 403: the page showed unstyled, though it worked opened from disk. `/api/preview` now raises the scope as far as the page's static `../` references reach (`levelsUp()` in `reports.mjs`), never above a mounted root; the deny list still applies per file.
- **Folders open on their README.html or index.html too.** A folder with no `README.md` but a `README.html` or `index.html` (any case) now opens on that page, full-area like a previewed HTML file, with `⊞ folder` and `↗ page` in the top bar. Order: `README.md`/`index.md`, then `README.html`, then `index.html`. Settings → Folders switches each one off (`hub.landing`, exported by Backup). The scan sends every candidate as `landing`.
- **A report's formats are one entry.** When a folder holds `q3.md`, `q3.html`, `q3.pdf` and charts named like `q3-revenue.png`, its card view shows one card listing the formats, and the open file's header has buttons to switch between them (`reportGroups()` in `navigation.mjs`). The list view and the tree still show every file. The demo's `signal-api/reports` shows it. *(roadmap: P9-13)*
- **The demo redeploys on every push to `main`.** `demo.yml` lost its `hub/`/`demo/` path filter, so the page's build stamp is always `main`'s head and the drift check reads it as `current` after a docs-only merge too (decided in `OPEN-QUESTIONS.md`, 2026-12-08).
- **The user docs moved to the docs site.** The user manual, the engine reference, Bookmarks and Remote access are now fourteen pages at [project-hub.ai-automation-tools.dev/docs/](https://project-hub.ai-automation-tools.dev/docs/) (Setup, Configuration, Remote access, Pages and views, Keyboard and search, Reading documents, Agent runtimes, Bookmarks and recents, Favorites and hub tabs, Settings, The scan, Health and the watchdog, API endpoints, Contributing), with search, an outline and Light / Dark, in the `project-hub-site` repo. `hub/README.md`, `project-hub/README.md`, `docs/BOOKMARKS.md` and `docs/REMOTE-ACCESS.md` are gone, every link to them points at the pages, and `AGENTS.md` has a *Docs site* section mapping each part of the hub to its page *(roadmap: Docs site)*.
- **A Cronsole catalog for the watchdog.** `registry/` is a Cronsole Registry v1 catalog, pack `project-hub`, with one template: `project-hub-watchdog` runs `Watch-Hubs.ps1 -Restart -Quiet` every 15 minutes through `run-watchdog-hidden.vbs`, so Cronsole can register the task without the console-window trap. `scripts/build-registry.mjs` generates and validates it (no timestamps, so the hashes are stable); `--check` runs in CI and two tests pin it. *(roadmap: P9-67)*
- **Virtualenvs stay out of the tree.** The scan prunes `site-packages` too, so a Python virtualenv is skipped whatever its folder is called (`f5-venv/Lib/site-packages/...` came up in search before); `venv` and `.venv` were the only names it knew. Found by Houston's live test, whose built-in engine shares this list.
- **HTML previews fill the main area.** In preview mode an `.html` document drops the reading column's width cap and its 72vh window: a compact header, then the sandboxed frame takes all the height left in the view. Source mode, Markdown and PDF keep the column layout.
- **Architecture diagram re-pinned.** The `index.html` citations for the document fetch and the live-update stream moved nine lines after the Suite shortcut hand-off; the other cited files changed without moving a cited line.
- **Docs sweep: three READMEs get the section header, one broken link fixed.** `demo/README.md`, `project-hub/README.md` and `src/README.md` open with the centred emoji title, a tagline and a closing `---`; their titles keep their words. The "`../projects/`" link in `project-hub/README.md` pointed at `../Projects` and now resolves.
- **No *target origin* warnings in the Suite console.** Framed, the hub sent each embed message to every `frameAncestors` origin, and the browser warned for each one that wasn't the parent. It now sends to the parent's own origin when the browser names it (`location.ancestorOrigins`, or the referrer in Firefox), and to every listed origin only when it doesn't (`shellTargets` in `navigation.mjs`).
- **The Suite shell's shortcuts work inside the hub.** Framed with `?embed=1`, Alt+S and Alt+0…9 go to the shell as `{suite: 1, contract: 2, type: 'key', key}` instead of stopping at the frame, so the switcher's shortcuts work while the hub has the focus (embed contract v2). Not with Ctrl, Meta or Shift; Alt+arrows are still Back/Forward. Only to the `frameAncestors` origins, like the rest.
- **`docs/UPSTREAMS.md`: what the hub depends on outside the repo.** Node, git, Windows PowerShell 5.1, PowerShell 7, VBScript, Task Scheduler, the Chromium CSS and web APIs the page relies on, the bookmark and agent-runtime file formats it reads, Google Fonts, and the GitHub Actions and Pages that test and host the demo, each with what the code assumes and where changes are announced. Flags the Pages actions two and one majors behind (Dependabot skips majors) and VBScript's deprecation under the watchdog. *(roadmap: P9-65)*
- **Roadmap refresh: P9-70 added, a read-only MCP endpoint.** MCP's 2026-07-28 spec dropped the session handshake, so a stateless `POST /mcp` with `search` and `read` tools now fits the zero-dependency server; it lets an agent query the workspace through the hub's deny-listed index.

## 2026-11-27

- **The scaffold skill's home is here.** `skills/project-hub-scaffold/` was a byte-identical travel copy of `agent-skills`' Core skill; it is a skill for *using* this tool from any repo, so it lives with the tool now (org skills landscape audit, decision D2). `agent-skills` installs it to user scope from this repo's `main` and drops its own copy. The `scaffold copy` CI job is gone. The helper's tests came with the skill: `scripts/test-scaffold-skill.ps1`, run by a new `scaffold skill` CI job, and agent-skills' open eval-gap item is P9-69 here. `AGENTS.md`, the README, the `hub-reviewer` agent, the skill's Licence section and two roadmap items say to edit it here.
- **The three maintainer skills are owned here.** `.claude/skills/project-hub-{scan,client,demo}` were copies installed from agent-skills; agent-skills stops keeping project skills (org skills landscape audit, decision D1), so they're edited here now. `AGENTS.md`, `README.md` and the `hub-reviewer` agent say so. The scaffold skill is unchanged: `agent-skills` stays canonical for it and the `scaffold copy` CI job still guards it.

## 2026-11-24

- **Node 22 is the new floor.** Node 18 and 20 are end of life, so `engines` now asks for `>=22`, CI tests 22.0, 24 and 26 instead of 18.17 and 22, and the workflows use `actions/checkout` and `actions/setup-node` v7. The badges, requirements and `AGENTS.md` say the same. No code changed *(roadmap: P9-64)*.

## 2026-11-22

- **Skill copies back in step with agent-skills.** `.claude/skills/project-hub-client` gains the `hub.dots` row it missed from agent-skills #120, and the `project-hub-scaffold` travel copy's `scaffold-hub.ps1` now requires PowerShell 7 up front instead of failing under 5.1 after copying files, and its `SKILL.md` gains a Licence section (the skill is Apache-2.0, the hub code MIT) (agent-skills audit AS-11, AS-17). agent-skills now checks all four copies weekly (`scripts/check-copies.py`).

## 2026-11-18

- **Architecture diagram re-pinned to ec4b044.** Line ranges follow the moved code in `hub.mjs`, `scan.mjs`, `index.html` and `build-demo.mjs`; the refusals card now notes that framing is refused unless `frameAncestors` lists the page, and the demo card notes the commit stamp.

## 2026-11-17

- **Quieter secret scan.** A `.gitleaksignore` lists the one gitleaks hit in `hub/access.test.mjs`, a made-up token in the access-token tests, so the weekly scan stops reporting it.
- **The demo says which commit it was built from.** The hosted demo's page carries `<meta name="build" content="<sha>">` (`GITHUB_SHA` in CI, HEAD locally), so a stale deploy can be told from a current one; `demo/stamp.mjs`, pinned by a test. *(roadmap: Stamp the demo build)*
- **The hub can sit inside the Suite shell.** A new `frameAncestors` config key lists the origins allowed to frame the hub; empty, framing is still refused. Framed with `?embed=1` by one of them, the hub hides its theme switch and sidebar glyph, tells the shell `ready` and its route, and follows the shell's light or dark theme. It talks to no other origin.
- **Hub tabs for apps that allow only the hub.** A site whose CSP `frame-ancestors` list names the hub's own origin (such as Promptbook with `FRAME_ANCESTORS=http://localhost:4273`) now opens in a hub tab. Before, only a list with `*` counted, so an app couldn't let the hub in without letting every page in. The frame check is cached per URL and hub origin.
- **Right-click menu on Favorites.** A favorite gets Open in New Hub Tab and Open in New Browser Tab (either one, whatever the hub-tabs setting), Copy URL, Copy as Markdown Link, Edit and Delete. A folder gets Open All in Hub Tabs or Browser Tabs (up to 20 links, subfolders included), Copy All URLs, Add Link Here, New Folder Here, Rename and Delete Folder. Synced favorites and search hits get the open and copy items. Shift+right-click keeps the browser's link menu. Open in New Hub Tab is greyed out, marked "blocked by site", for sites that refuse to be framed.

## 2026-11-16

- **Show dot-folders first.** A Settings switch (`hub.dots`, exported by Backup) sorts `.claude`, `.github` and dot-files to the top of their folder, as Windows Explorer does. Off by default, which keeps the scan's dot-last order.

## 2026-11-14

- **Architecture diagram re-read against the code.** Re-pinned to the current main: line ranges for every node, the access-token gate on the HTTP server, the adaptive scan gap and change-only events on the watcher, and the removed Pictures library dropped from the on-demand card.

## 2026-11-12

- **Optional access token.** Start the hub with `HUB_TOKEN` set, or an `access-token` file beside `hub.config.json`, and every request except `/api/health` needs it: scripts and other apps send it as a bearer header, and a browser gets a one-field page that sets an `HttpOnly`, `SameSite=Strict` cookie. Off by default, so nothing changes until you set one. Most useful with `allowedHosts` on a tailnet. Houston sends it from its `ACC_HUB_TOKEN`.
- **Removed the Pictures library.** The hub is a document console, and the separate on-demand photo browser (`pictures.mjs`, `/api/pictures`, its own search section and watcher) was a second code path that was still slow on a large library. A folder named `Pictures` is now an ordinary folder, scanned in full like any other; if yours is a photo library, remove it in **Settings → Folders**, where it now has a ✕ like every other folder.
- Adding a folder that holds more than 2,000 images shows a warning instead of adding it, with **Add anyway** for when you mean it. The count stops as soon as it passes the limit, so the check is quick on any size of library.
- Settings is easier to scan: each group is its own bordered card with a bold title band, setting labels are brighter than their help text, and two settings in one card are split by a rule.
- **Settings → Backup** exports everything you have set up to one `project-hub-settings.json`: bookmarks, recent documents, theme and layout from the browser, plus the hub's folders, folder icons, scan depth and favorites. Importing it into another hub or browser brings it all across. Bookmarks, recents and favorites are added to what is there; other settings are replaced; a folder the new computer doesn't have is reported, not created.
- `CLAUDE.md` is gone: `AGENTS.md` is the only agent instructions file, now that Claude Code reads it directly. It gained the Claude Code notes and a checklist for adding a setting so the settings file keeps covering everything; a test fails when the page writes a `localStorage` key the export doesn't know.
- **Copy Hub Link** (the right-click item and the header button) now copies a named hyperlink as well as the URL. Paste into mail, Word, chat or Obsidian and you get the document's name as a link; paste into a plain-text field and you get the URL as before.
- Top-level Explorer folders can be dragged into any order. The order is saved in the browser, like bookmarks, and Settings and the search chips follow it.

## 2026-11-11

- Watcher: the wait between rescans now grows with the library. It is four times the length of the last scan, never under 30s or over 10 minutes, so scanning stays under a fifth of the time. A 138k-node library whose scans took 40–70s had been rescanning about two thirds of the time (53 scans in 92 minutes); small libraries keep the 30s refresh
- Folder icons: **Settings → Folder icons** gives a top-level Explorer folder an icon from the Material Icon Theme folder set VS Code uses (84 icons, MIT, inlined), with the open variant when expanded. Saved as `folderIcons` in `hub.config.json` through a new `/api/folder-icons`
- Right-click menus land where you click: the root `zoom` (1.15 by default) scaled their position, so a menu opened low on the page ran off the bottom. A menu opened in the lower half now grows upward, and the scan-status panel uses the same placement
- Adding a folder in Settings answers at once instead of after a full rescan (~1–1.5 min), and the scan worker is told about the new folder rather than restarted, so the rescan stays warm (~30s against ~100s cold)
- Performance: switching document tabs puts back the page the tab last showed instead of fetching and rebuilding it (portfolio ~250ms → ~50ms, repo page up to ~675ms → ~40ms, no network), and redraws only when the scan, a reader setting or the bookmark changed meanwhile. The server announces a watcher rescan only when the scan actually changed, so open pages stop re-downloading the whole scan (27.7MB on a 138k-node tree) about once a minute
- Roadmap: rechecked against the org's 2026-11 requirements. The intro names the roadmap routine without its day and time, and the test-count badge is gone (it said 120 while the suite had grown past it; nothing kept it current). New items P9-64 to P9-68: a supported Node floor with v7 actions, `docs/UPSTREAMS.md` and its upstream job (🔒 to register), and a Cronsole catalog with a `project-hub-watchdog` template, built here and mirrored to project-hub-site (🔒 deploy key)
- Open documents in tabs: **Open in New Tab** on file, folder, bookmark and recent rows; a right-click menu on every tab (bookmark, copy, duplicate, close, close others); browser-style tabs that open into the page; and an **Open documents in multiple tabs** setting, on by default
- Scaffold skill: the travel copy gains `evals/evals.json`, six test cases added in agent-skills (#93), so the `scaffold copy` check matches again

## 2026-11-10

- Docs: the nested-root example in the user manual and engine reference is now a generic `Documents/Research`. The maintainer's `Documents/Links` root it named no longer exists: those links moved into each domain's own `Links/` folder
- Security: the HTML filter in the markdown renderer runs in linear time on a tag full of quotes (it backtracked exponentially, which could hang the hub on one document), and escapes a `<` that doesn't open a complete tag instead of passing it through. The favicon colours now escape every `#`, and a `vscode:` link is kept only when it is a `vscode://file/` link

## 2026-11-06

- Docs: end-of-day pass. The roadmap status note covers everything shipped on 2026-11-06, P9-18 notes the folded default, and P9-63 has the current `index.html` size (234 KB)
- Docs: the architecture diagram is re-pinned after the "Changed this week" fold change
- Projects page: "Changed this week" starts folded, with its count still in the heading. Opening it is remembered, like every other section's fold
- Docs: the architecture diagram is re-pinned after P9-37, its reader and watcher citations moved three lines
- Project pages: the repo table now comes straight after the stats, with Live Sites below it, so a long list of deployments no longer fills the first screen. The Projects page follows the same order *(roadmap: P9-37)*
- Docs: the architecture diagram is re-pinned after P9-23, with the demo build and reader citations moved to their new lines
- Routines: the prompt, JSON and latest-log chips on a routine page now open those files in the page's Document panel. They called a navigation that ignores files outside the tree, so they had never done anything
- Demo: the fixture now shows every shipped feature. PDFs, images and more HTML reports give each search type chip something to narrow to; three common misspellings exercise the typo fallback; a passing and a failing routine show run status; files are aged so "Changed this week" lists a subset; and the demo README lists what to try *(roadmap: P9-23)*
- Docs: the engine reference gains a "Repo and document insights" section (changes and diffs, roadmap progress, routine pass/fail, changed this week, link check, tag search), the metadata strip, scan history, and the current test count (117), and no longer calls narrow-pane layout and connection recovery unverified. The README, user manual, demo README and the scaffold feature snapshot cover the same work
- Tests: every `hub/*.mjs` module and both inline scripts in `index.html` are syntax-checked with `node --check`, so a parse error in browser-only code fails the suite *(roadmap: P9-22)*
- Docs: the architecture diagram is re-pinned after the `hub.mjs` split, its scanner, config and resolve cards now citing `scan.mjs`
- Engine: `hub/hub.mjs` is split three ways, with no behaviour change. The server, watcher and content search stay in `hub.mjs`; configuration and the scanner move to `scan.mjs`, which the scan worker now loads on its own; markdown rendering, sanitizing and the link check move to `markdown.mjs`. `hub.mjs` still exports everything it did, and scaffolded hubs copy the two new files *(roadmap: P9-21)*
- Status panel: a sparkline of the last 20 scan durations under the latest one, so a slowing scan is visible early *(roadmap: P9-20)*
- Reader: a document's frontmatter tags, status and dates show in a strip above it, and each tag opens a `tag:` search inside documents that matches tags exactly *(roadmap: P9-19)*
- Docs: the user manual covers the repo Changes box, the roadmap column, routine pass/fail, "Changed this week" and the link check; the roadmap status note, `hub.mjs` line counts and P9-23/P9-63 figures are current; the architecture diagram is re-pinned to current code, with its cards covering link-following, git-status reuse, repo diffs and the link check
- Link check: a `check links` button on folder and repo pages lists broken relative links, missing images and missing heading targets in the Markdown below, each linked to its source line. Headings that start with an emoji now get GitHub's slug (`🔧 Setup` → `-setup`), so links to them jump correctly *(roadmap: P9-11)*
- Landing page: a "Changed this week" list of documents modified in the last 7 days across every root, newest first *(roadmap: P9-18)*
- Repos: a roadmap column shows each repo's `docs/ROADMAP.md` progress as a bar with done/total, and the repo page lists done and open counts *(roadmap: P9-17)*
- Repos: a dirty repo's page lists its changed files, and clicking one shows its diff (or an untracked file's text), size-capped and behind the same deny list as every other read *(roadmap: P9-10)*
- Verified: when the hub stops and restarts, the page shows the connection banner, keeps the open view, and recovers about 2 s after restart with no reload; Retry works both while the hub is down and after it is back. Checked on a spare-port demo hub *(roadmap: P9-25)*
- Routines: each routine shows whether its last run passed, failed or is unknown, read from the runner's markers in the newest log, with failures in red in the Routines list *(roadmap: P9-12)*
- Links: a relative link that climbs above the top of its root is rejected instead of opening a same-named document higher up; heading-destination and copy-link-with-spaces cases now have unit tests *(roadmap: P9-09)*
- Docs: `SECURITY.md` scope and the `hub/README.md` endpoint notes now cover link-following, runtime serve paths and the cross-site gate; the roadmap's status note and the `hub.mjs` line counts are current
- Content search: the first "inside documents" query no longer freezes the hub for ~10 s while it builds the index; reads are asynchronous and other requests keep answering in milliseconds *(roadmap: P9-55)*
- Scan: reuse a repo's git status until its git files or working tree change, instead of rerunning git for every repo once a 15 s TTL lapses. On this machine git went from 22 s of a scan to under 1–5 s on watcher rescans *(roadmap: P9-08)*
- Scan: skills linked in by symlink or junction are read as folders, and dangling links are skipped quietly, so they no longer show up as read errors in the status panel *(roadmap: P9-07)*
- Scan: stop collecting the `artifacts` list no page has read since the Artifacts shelf went away, and drop the duplicate `MAX_DEPTH` *(roadmap: P9-54)*
- Security: `/api/raw` and `/api/preview` refuse cross-site requests, like the hub's other side-effecting routes; the signed artifact route still serves report frames *(roadmap: P9-53)*
- Security: markdown link and image targets are quote-escaped and checked by `safeUrl()`, so `[x](a" onmouseover=…)` and `javascript:` links render as text instead of relying on the CSP *(roadmap: P9-51)*
- Security: `/api/file`, `/api/stat` and `/api/open` follow junctions and symlinks, and refuse targets outside the roots or inside a deny-listed folder *(roadmap: P9-52)*
- Security: `/api/file`, `/api/stat`, `/api/open` and content search no longer reach agent-runtime session state (`~/.claude/projects`, `~/.codex/sessions`, Antigravity `brain/`). Each runtime is served only where the scan walks it; `resolveId()` now has a direct test *(roadmap: P9-50)*
- Roadmap: queued the 2026-11-06 audit's verified findings as P9-50 to P9-63, with the rejected ones and why

## 2026-11-05

- Bookmarks: export and import a `project-hub-bookmarks.json` file from the bottom of the Bookmarks sidebar, with a note explaining why each browser (and VS Code's Simple Browser) keeps its own list. Import merges by path and never overwrites. The sidebar header and the New Group button are now icon buttons.

## 2026-11-03

- **Accessibility**: Resize the sidebar from the keyboard. Its divider is now a focusable `role="separator"` with `aria-valuenow`. Arrow keys move it 16px (64px with Shift), Home/End jump to the minimum or maximum, and the width is saved like a drag. *(roadmap: P9-06)*

## 2026-10-27

- **Security**: Add `SECURITY.md`: report privately through GitHub's vulnerability reporting, what's in scope (path escapes past the deny list, script in rendered documents, cross-site requests, answering beyond loopback) and what isn't. A full-history secret scan (gitleaks over all 100 commits on every branch, plus a token-pattern search of every commit's tree) found no credentials. *(roadmap: Public release)*

## 2026-10-26

- **Performance**: Scans run on a worker thread. The 18s walk used to block the server, so on a 150k-node library a document opened mid-scan waited up to 10s for a 4ms answer. Measured on the same library afterwards, the slowest of 100 document requests took 138ms. The worker keeps its own description and git caches warm, and it's restarted when a folder or the scan depth changes. `--scan` still runs inline.
- **Watcher**: A change now waits until 30s after the previous scan finished, and one queued scan covers every change that lands before it runs. Log files and atomic-write temp files (`*.tmp.*`) no longer wake the watcher. `/api/health` lists the last 20 paths the watcher reacted to as `recentChanges`.

## 2026-10-22

- **Layout**: Adopt the org folder layout. `Demo/`, `Hub/`, `Images/`, `Project-Hub/`, `Projects/`, `Skills/` and `Src/` are now lowercase, and `CLAUDE.md` became `AGENTS.md`, which every agent CLI reads; the new `CLAUDE.md` imports it and keeps only the Claude Code notes. The hub mounts projects from `projects/` and still falls back to `Projects/`, so an existing install on a case-sensitive filesystem keeps working. Links, CI paths, the demo build, the scaffold script and the architecture diagram's citations follow the new names. Paths inside the demo fixture and the hub's own `#Projects/...` routes are unchanged.
- **CI**: A `scaffold copy` job fails when `Skills/project-hub-scaffold/` drifts from the canonical copy on `agent-skills`' `main`. #25's bookmark-groups text had reached only this copy; `agent-skills` #59 brought canonical up to date first.
- **Docs**: Rename the top-level `Docs/` folder to `docs/`, the org layout standard. GitHub paths are case-sensitive, so links written as `docs/...` used to 404. Links in the READMEs and `CLAUDE.md`, the `.gitignore` rules, the CI comments, `scripts/build-diagram.mjs` and the diagram's spec and receipt now point at `docs/`. Mentions of `Docs` folders in scanned workspaces, test fixtures and the demo are unchanged.
- **Docs**: Verify the README quick start from a clean clone, and document what it turned up missing: the `/api/scan-settings` endpoint, the server config's `maxDepth`, and that `npm test` checks that a copied workspace config's `dir` exists. Test counts brought to 96 *(roadmap: Public release)*

## 2026-10-19

- **Docs**: Add a code-pinned [architecture diagram](diagrams/README.md) (Archify): server, scan payload, scanner, `resolveId()` gate, config loader, watcher, native launch, watchdog and demo build, each linked to the lines it describes. `scripts/build-diagram.mjs` builds it, copies it to `project-hub-site` for the homepage's new Architecture section, and `--check` reports drift; CI warns on it.
- Group bookmarks: **+ new group** at the bottom of the Bookmarks sidebar creates one (it stays, empty, until you fill it), or right-click a bookmark → **Move to New Group…** / **Move to ‹group›** / **Remove from Group**, or drag it onto a group. Group headers fold, rename on double-click and ungroup with `×`. A group is an optional `group` name on each stored bookmark, so existing bookmarks load unchanged.
- Fix **Reveal in Explorer** opening Explorer's default folder instead of the row's own: hub paths use forward slashes, which `explorer /select,` ignores, so native launches now get a backslashed Windows path.
- **Docs**: The live demo moves to `project-hub-demo.ai-automation-tools.dev`; `project-hub.ai-automation-tools.dev` is now the project homepage (served from `project-hub-site`). Old demo deep links redirect.
- **Docs**: Move `Docs/ROADMAP.md` onto the lab roadmap standard. Phases 0–4 and P5–P8 are done phases at the top, then a `## 🚦 Public release` gate phase (CI, MIT licence and the live demo ticked; a README check from a clean clone and `SECURITY.md` with a secret scan open), then `## After public release` with the P9 backlog as one checklist, shipped items first and every open item on one line. The audit and shipping record stays at the end of the file under *The record*, one heading level down, so every existing anchor still resolves; its P9 entries are plain ✅ bullets now, so each item is counted once. No items added or dropped beyond the two release gates.
- Allow a workspace to set `maxDepth` (1–32, default 10) for deeply nested documents and images. Increasing one workspace's depth leaves other workspaces, shared libraries and file/security filters unchanged.

## 2026-10-13

- Open the sidebar's context menu from the keyboard: the **ContextMenu** key or **Shift+F10** on a focused tree, bookmark or recent row opens it under the row with focus on the first item. Arrows, Home and End walk the items, Tab closes the menu, and Escape closes it and returns focus to the row. The menu now carries `role="menu"` / `menuitem` for screen readers. *(roadmap: P9-05)*
- Add folders to the sidebar from **Settings → Folders** (or **+ folder** in the Explorer header): paste a path, optionally name it, and it mounts at once next to Projects, with no JSON edit and no restart; ✕ removes one. A new `/api/roots` endpoint applies the change live and writes `sharedRoots` back to `hub.config.json`. It only answers a loopback `Host`, so a phone on the tailnet can browse folders but not add them.
- Phone polish, all below 600px or on touch screens only, so the desktop layout is untouched: the sidebar is a drawer over the page (tap the dimmed page to close it; opening a document closes it, a folder keeps it open), tree rows grow to 36px with a tighter indent, the search box uses 16px text so iOS stops zooming in on focus, repo and folder tables keep two columns and search hits wrap, card grids and the search header no longer push the page sideways, controls that waited for a hover are always shown on touch, and the app height follows the visible viewport (`dvh`) so a mobile URL bar no longer hides the bottom.
- Cap the sidebar at half the page width, so on a phone it no longer covers most of the screen. Measured as `%` of the layout, not `vw`, which the interface-size zoom inflates. Below 600px the activity icons tighten to fit.
- Reach the hub from a phone over Tailscale: a new optional `allowedHosts` config key lets the Host check accept exact tailnet names behind `tailscale serve` (patterns and ports are refused at startup; the bind stays loopback). `Start-Hub.ps1` now ignores `tailscaled`'s tailnet-address listener on the same port, and waits for the port to free on `-Restart` instead of a fixed 2 s sleep. Setup guide in [REMOTE-ACCESS.md](https://project-hub.ai-automation-tools.dev/docs/remote-access.html).

## 2026-10-06

- Search inside documents, opt-in: an **inside documents** chip beside the result count lists the Markdown and text files containing the query, ranked by occurrences, each with a snippet. The server builds the index on the first such query, never during a scan, caps it at 64 KB per file and 64 MB in total, and keeps it as raw bytes, so the heap cost is about the index size (51.5 MB for a 7,752-doc tree). New endpoint `/api/content`. *(roadmap: P9-04)*

## 2026-10-05

- Add a Light / Dark switch at the right end of the header (Light = `paper`, Dark = `obsidian`, the same `hub.theme` key as Settings, so a visitor who never clicks it sees no change). `paper` and `sepia` now declare `color-scheme: light`, so their scrollbars and form controls stop rendering dark, and their orange, faintest-text tier and (in `paper`) green are darkened to clear WCAG AA. At phone width the header drops the crumbs and the rescan label so the search and the switch stay on screen.
- Recapture the two public screenshots in the new design from a real hub over the demo fixture, and re-sync the scaffold skill's travel copy and the three maintainer-skill overlays from `agent-skills` (the travel copy had missed the rename to `project-hub-scaffold`).
- Bring the roadmap up to date with the redesign: P7-14's table row no longer says "Blocked" (it shipped as P9-24), the redesign's follow-ups are their own queued items (P9-46 scaffold reference and screenshots, P9-47 the `100vh` / zoom gap, P9-48 a skill's `SKILL.md` in the demo), the never-clicked native-launch check is P9-49 (🔒 Needs owner), and P9-08, P9-23 and P9-41 describe what is actually in the code today.
- Redesign the explorer in the landing page's idiom: a new default scheme, `obsidian` (near-black ground with a faint dot grid and one sky glow, zinc surfaces, a sky accent), Inter for headings and controls with JetBrains Mono for paths and tables, 6/8/12px radii, stat tiles as separate cards, a rounded repo table, pill filter chips, and cards that lift with a cursor-tracked ring on hover. The eight existing schemes keep their colours and take the new shapes. A clean repo and a live site now use a separate `--ok` green rather than the accent. Everyone is moved onto `obsidian` once (`hub.design`); any scheme picked after that stands. Written up in [`REDESIGN.md`](REDESIGN.md). *(roadmap: P9-45)*

## 2026-10-04

- Find a document despite a typo: when nothing matches a search, results within one or two edits of the name, its stem or one of its words are shown instead, labelled "close to … (no exact match)". Real matches rank exactly as before. *(roadmap: P9-03)*

## 2026-10-03

- Fit windows under 1024px: the sidebar starts on the rail, the search field shrinks, breadcrumbs ellipsize and the document toolbar wraps. *(roadmap: P9-24)*
- Raise dim text to WCAG AA in every theme, cut the type scale to five sizes, let a leftover stat tile fill its row, and default documents to the 82ch reading width.
- Tidy the roadmap: point every older "still open" list at P9 instead of repeating it, drop the stale P7-14 blocker text and the duplicate badges a merge left behind, make the connection-recovery check (P9-25) automatable, and queue the rest of the UI review as P9-37–44. Bring the user manual, engine README and scaffold references in line with the new type scale, contrast tokens, reading width and narrow layout.

## 2026-09-29

- Narrow a search by root and by type: chips for each top-level root and for DOC / HTML / PDF / IMAGE sit under the result count, and ride in the search URL so Back restores them. *(roadmap: P9-02)*
- Bring the docs in line with the new sidebar: the scaffold's layout reference, the privacy notes (browser profiles, favicon and embed requests, `favorites.json`), and what the demo does with Settings, Favorites and hub tabs.

- Pin both new settings to opt-in with a test: links open in a browser tab and Favorites is the hub's own list until a viewer switches them.

- Label favorites and Live Sites cards that can't be shown in a hub tab with **↗ browser**, checked as they scroll into view while hub tabs are on.

- Fix hub tabs sending some embeddable-looking sites to a blank frame: a doubled `X-Frame-Options` header now counts, and error or bot-challenge responses no longer vouch for a site. Name the site in the fallback note, keep it on screen longer, and mark known browser-only favorites with ↗.

- Add a Settings view (gear icon) with the color scheme, interface size, a hub-tabs switch and the favorites source. *(roadmap: P9-32)*
- Make Favorites the hub's own editable list by default, with add, edit, delete, drag, undo, bookmarks-file import and export, and one-time import from a browser profile. Browser sync becomes a setting. *(roadmap: P9-28, P9-33)*
- Open websites in tabs inside the hub when that setting is on, with an embed check that sends sites refusing to be framed to a browser tab. *(roadmap: P9-34)*
- Replace the sidebar's collapsible Bookmarks and Recent lists with a VS Code-style activity bar: Explorer, Bookmarks and Recent become separate views. *(roadmap: P9-26)*
- Add a Favorites view that reads Edge, Chrome and Brave favorites live from the browser profile, with server-resolved favicons. *(roadmap: P9-27)*
- Add `CLAUDE.md` and a committed `.claude/` setup: the three maintainer skills, a `hub-reviewer` agent, a `/check` command and shared permissions.
- Bring the scaffold skill's travel copy back in line with `agent-skills`, and have the scaffold copy `webmarks.mjs`.

## 2026-09-22

- Start this changelog, seeded from merged PRs #1–#5 and the phases in the roadmap. *(roadmap: P9-01)*
- Add P9 to the roadmap: every open item as one weekly checklist.
- Read an owner tier above the `Repos/` groups, so `Repos/<owner>/<group>/<repo>` keeps its group and draft cards. (#5)

## 2026-09-21

- Move the demo's source link into a bar across the top of the page. (#4)

## 2026-09-20

- Keep a repo link on the demo after its intro banner is dismissed. (#3)

## 2026-09-18

- Put the consent banner on the hosted demo, injected at build time, and keep it out of the hub. (#2)

## 2026-09-15

- Link the three maintainer skills that cover this codebase from the README. (#1)

## 2026-09-11

- Run the tests in CI.
- Add a hosted demo at `project-hub.ai-automation-tools.dev`, built from a fixture workspace.

## 2026-09-10

- Rename the repo to `project-hub` and prepare it for a public audience.

## 2026-09-09

- Publish Project Hub as its own repo, with a styled README and demo screenshots.
- Add a fifth shared root, `Links`. *(P8)*
- Land a folder that has a README on that README. *(P8)*
- Add four more color schemes, eight in all. *(P8)*
- Add a sortable folder list view beside the cards. *(P7-09)*
- Add Bookmarks and Recent above the tree. *(P7-10)*
- Add a heading outline, a rendered/source toggle, code copy buttons, reading width and text size, and a print stylesheet. *(P7-12)*
- Add image thumbnails and a real image viewer, and stop the SVG sandbox blanking SVG previews. *(P7-13, P7-06)*
- Make the search box a proper combobox for screen readers. *(P7-15)*
- Open a scan detail panel from the status line, listing the paths behind the read-error count. *(P7-16)*

## 2026-09-08

- Keep Pictures out of the project scans and browse it from its own cache. *(P7-01)*
- View PDFs and HTML files in the pane, and find them with `pdf:` and `html:`. *(P7-02)*
- Repaint an open document when a same-size edit changes it. *(P7-03)*
- Link across documents to headings, and copy a hub URL for any page. *(P7-04)*
- Load an HTML report's sibling images, styles, and scripts. *(P7-05)*
- Sandbox HTML and SVG previews in an opaque origin. *(P7-06)*
- Show accurate search totals, Load 200 More, and a path on every result. *(P7-07, in part)*
- Return clear errors from the open-in-app actions. *(P7-08)*
- Give a search its own route, so Back returns to the results. *(P7-11)*

## 2026-09-07

- Run every project workspace from one process on one port, with a Portfolio landing view. *(P6)*

## 2026-09-03

- Fix four defects from a second audit: wrong root blurbs, the featured-doc list, dead in-page anchor links, and a missing agent runtime. *(P5)*
- Add the HTML viewer and Artifacts shelf, Draft cards, live sites, in-page Back/Forward, and alert callouts. *(P5)*

## 2026-08-31

- Add `/api/health`, a watchdog that restarts a dead hub, sortable repo tables, open in VS Code, and log rotation. *(Phase 4)*
- Build the search index in the browser instead of shipping it, which cut the payload by 43%. *(Phase 4)*
- Make the UI keyboard-navigable, with real URLs, persisted tree state, and better search. *(Phase 3)*
- Rebuild the markdown sanitizer on an allowlist, and add Host and Origin checks. *(Phase 2)*
- Merge three copies of the program into one `Hub/` folder with a config file per hub, and add tests. *(Phase 1)*
- Fix gzip, add a CSP with per-request nonces, and stop the launcher killing a stranger's process. *(Phase 0)*

---

<p align="center"><a href="README.md">← Documentation</a> · <a href="ROADMAP.md">Roadmap →</a></p>

<p align="right"><sub><a href="#changelog-top">back to top</a></sub></p>
