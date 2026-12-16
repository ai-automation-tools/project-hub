# AGENTS.md — Project Hub

Zero-dependency Node server + single-file vanilla-JS explorer that turns a folder of
workspaces into a browsable document console on loopback. Repo: `ai-automation-tools/project-hub`
(the folder name `HTML-Project-Design` predates the rename). **Public, MIT** — everything
committed here, this file included, is published.

This is the only agent instructions file: Claude Code, Codex, Gemini CLI and opencode all read
it. Don't add a `CLAUDE.md` or another per-tool copy beside it.

## Layout

| Path | What it is |
|:---|:---|
| `hub/hub.mjs` | Entry point: static server and routes, watcher, content search (~860 lines). Re-exports everything below |
| `hub/scan.mjs` | Config loader, roots, `resolveId()` deny gate, tree walk, git state, scan payload. Also what the scan worker thread loads (~1,480 lines) |
| `hub/markdown.mjs` | Frontmatter, markdown renderer + `sanitizeHtml()`, heading slugs, link check (~440 lines) |
| `hub/index.html` | The entire UI — no framework, no build. Server fills `%TITLE%` `%FAVICON%` `%PORT%` `%NONCE%` per request |
| `hub/{navigation,reports,open-native,webmarks,favorites}.mjs` | Route/bookmark logic (pure), signed report routes, native launch, favorites storage + favicons + embed check (server), favorites tree + bookmarks-file format (client, pure) |
| `hub/*.test.mjs` | `node --test`, no framework |
| `hub/Start-Hub.ps1`, `Watch-Hubs.ps1`, `run-watchdog-hidden.vbs` | Launcher, health watchdog, hidden-window wrapper for its scheduled task |
| `project-hub/` | Server config folder + launcher shim. Real `hub.config.json` is gitignored |
| `projects/<Name>/hub.config.json` | One per mounted workspace. Only `projects/_example/` is tracked |
| `demo/` | Fixture workspace + `build-demo.mjs` → static capture published to project-hub-demo.ai-automation-tools.dev |
| `skills/project-hub-scaffold/` | The scaffold skill, **canonical here** since 2026-11-27 (it's for *using* this tool from any repo). `agent-skills`' installer installs it to user scope from this folder; edit it here like any other code |
| `docs/` | `ROADMAP.md` (P9 is the live work queue), `CHANGELOG.md`, design and release notes. The user guide is on the docs site, not here (see [Docs site](#docs-site)) |
| `registry/` + `scripts/build-registry.mjs` | Cronsole catalog (Registry v1), pack `project-hub`: the `project-hub-watchdog` template. Generated: edit the builder's `TEMPLATES`, rerun it; `--check` (CI) fails on drift |
| `docs/diagrams/` + `scripts/build-diagram.mjs` | Code-pinned Archify architecture diagram, embedded on the homepage (`project-hub-site`). Edit only the `.json`; rebuild with `node scripts/build-diagram.mjs --pin-head`, `--check` reports drift. Procedure: `docs/diagrams/README.md` |

Deep reference: the [docs site](https://project-hub.ai-automation-tools.dev/docs/) (setup, config,
every page and setting, endpoints, how each feature works inside), `demo/README.md` (demo build).

## Commands

```sh
cd Hub && npm test                                   # must stay green
node demo/build-demo.mjs                             # from repo root; also an integration test
node hub/hub.mjs --config project-hub/hub.config.json          # run (http://127.0.0.1:4273)
node hub/hub.mjs --config project-hub/hub.config.json --scan   # write scan.json only
```

```powershell
./project-hub/Start-Hub.ps1 -Restart -NoBrowser      # restart the running hub after hub.mjs changes
pwsh -NoProfile -File scripts/test-scaffold-skill.ps1  # after changing the scaffold skill's helper
```

CI (`.github/workflows/test.yml`) runs `npm test` on Node 22.0, 24 and 26, plus the demo build
with a >100-captured-responses check, and `scripts/test-scaffold-skill.ps1` (the scaffold skill's helper, on a fake checkout). `demo.yml` deploys the demo on every push to `main`.

## Hard rules

- **Zero dependencies.** No `npm install`, no lockfile, no bundler, no framework. Node ≥22 stdlib only — CI tests 22.0, so don't use newer APIs.
- **No build step for the UI.** `hub/index.html` is served as-is.
- **Every path-addressed endpoint goes through `resolveId()`** (roots + `SECRET_DIRS` + `CREDENTIAL_FILE` deny gate). A new `/api/*` route that reads a path without it is a vulnerability. Tests pin several of these wirings.
- **Loopback only.** Host-header check and CSP on every response; `/api/open` is same-origin and loopback-Host only (a tailnet peer can browse, never launch). Never bind `0.0.0.0`.
- **Inline scripts need the `%NONCE%`.** The CSP rejects anything else.
- **`sanitizeHtml()` rebuilds tags from an allowlist** — extend the allowlist, never loosen it to pass-through.
- **No stray control bytes.** A test scans every source file; two past production defects were invisible bytes from a patch script. Prefer the Edit tool over scripted rewrites; re-run `npm test` after any scripted edit.
- **Client modules the page imports** must be in `build-demo.mjs`'s copy list and the scaffold's `$engineFiles`, or the demo and scaffolded hubs fail to load.
- **Every setting travels in the settings file.** Settings → Backup exports and imports one `project-hub-settings.json`; a setting it misses is silently lost when someone moves to a new hub. See [Adding or changing a setting](#adding-or-changing-a-setting).
- **Demo literals.** `build-demo.mjs` asserts exact string literals in `index.html` (placeholders, asset URLs). Moving them breaks the demo build — update both together.
- **Public repo hygiene.** No personal names, emails, hostnames, or machine paths in tracked files — use `D:/Work`, `C:/Users/you`, `Example_Workspace`. Real configs, `scan.json`, logs, `src/`, most of `images/` are gitignored; keep it that way.
- **Line endings** per `.gitattributes`: LF for js/mjs/json/md/html, CRLF for `.ps1`/`.vbs`. A `.ps1` with non-ASCII must be UTF-8 **with BOM**.
- **The scaffold skill is edited here.** Until 2026-11-27 `agent-skills` was canonical and this was a byte-identical travel copy; now `agent-skills` lists it in `scripts/tool-skills.json` and installs it from `main` here.

## Adding or changing a setting

Settings → Backup writes `{format: 'project-hub-settings', version, local, server}`. `local` is this
browser's raw `localStorage` strings; `server` is what the hub keeps (`folders`, `folderIcons`,
`scan`, `favorites`). The format and its merge rules are `exportSettings()` / `importSettings()` in
`hub/navigation.mjs`; the buttons and `importServerSettings()` are in `hub/index.html`. Import
writes `local`, sends `server` through the same routes the Settings view uses, then reloads.

- **A new `localStorage` key** goes in `SETTINGS_KEYS` (`navigation.mjs`). That alone exports and imports it. A test fails on any key the page writes that is neither in `SETTINGS_KEYS` nor on the test's short not-exported list (one-time markers such as `hub.design`), so decide which it is.
- **A list that should merge instead of being replaced** (as bookmarks and recents do) needs its own branch in `importSettings()`. Everything else is replaced by the imported value.
- **A new server-side setting** needs three edits: read it in the `#settings-export` handler, shape it in `importSettings()`, and send it back in `importServerSettings()` through the setting's own validated route. Never add a route that writes the config wholesale.
- **Import must stay safe to repeat** and must report what it could not apply (a folder the computer doesn't have) instead of failing the whole import.
- **Changing the meaning of an existing key or field** means old files still import: keep reading the old shape, and bump `version` only when you can't.
- Update the docs that list settings in the same change: the docs site's `settings.html` (both its tables, see [Docs site](#docs-site)), the `project-hub-client` skill's key table (`.claude/skills/`, here), and the scaffold skill's `references/current-features.md`.

## Docs site

The user docs live at [project-hub.ai-automation-tools.dev/docs/](https://project-hub.ai-automation-tools.dev/docs/),
in the `ai-automation-tools/project-hub-site` repo's `docs/` (cloned beside this one as `../project-hub-site`).
This repo has no user guide any more (the user manual, the engine reference, Bookmarks and Remote
access moved there on 2026-12-08), so a change a user can see is not finished until the page that
describes it is true.

**A change needs a docs update when it** adds a feature or changes how one behaves; fixes a bug the
docs describe, work around or list as a known limit; adds, renames or removes a config key, setting,
`localStorage` key, file location, command, launcher switch, keyboard shortcut, menu item or `/api`
route; or changes what the security model allows (`resolveId()`, the Host check, the CSP, the access
token). A refactor, a test or a change no user can notice needs none.

| The change touches | Page in `project-hub-site/docs/` |
|:---|:---|
| Install, `Start-Hub.ps1` and its switches, `--scan`/`--port`, mounting a workspace or a folder, the config folder's files, VS Code | `setup.html` |
| A key in the server config or a workspace config, `repoScope`, `maxDepth`, `sharedRoots`, `frameAncestors` | `configuration.html` |
| `allowedHosts`, Tailscale, the access token | `remote-access.html` |
| The Projects page, a project overview, repo and folder pages, the stat strip, cards or list, routes and links | `pages.html` |
| A keyboard shortcut, the context menu, search (filters, chips, typo tolerance, inside documents, `tag:`) | `navigation.html` |
| The reader tools, the metadata strip, PDFs, HTML previews, images, repo changes and diffs, roadmap progress, the link check | `reading.html` |
| User and project CLIs, skills, commands, hooks, routines, MCP servers, inherited artifacts | `runtimes.html` |
| Bookmarks, recents, groups, the activity bar | `bookmarks.html` |
| Favorites, browser sync, favicons, hub tabs, the frame check | `favorites.html` |
| A setting, its `localStorage` key, Settings → Backup | `settings.html` |
| What the scan walks, prunes or indexes, the watcher, the status panel, the image-count guard | `scan.html` |
| `/api/health`, `Watch-Hubs.ps1`, the scheduled task, the Cronsole template | `health.html` |
| An `/api` route, what it refuses, the Host check and the CSP | `api.html` |
| The engine's files, the tests and their count | `contributing.html` |

**How:**

1. Edit the page's HTML by hand in `../project-hub-site` on a branch named exactly as this repo's PR
   branch. A scheduled run works in a worktree of the site, not its checkout (`roadmap/auto-<date>`):
   the org PR sweep pairs the two PRs by branch name and merges the site PR first. A new `h2`/`h3`
   needs an `id`, `tabindex="-1"` and an entry in the page's "On this page" list; a new page goes in
   every page's sidebar and its neighbours' pagers (the site's `AGENTS.md` says how). Never re-run the
   converter over the pages: they are the source now.
2. Open the site PR, link it from this repo's PR and back, and merge it first: the docs describe `main`.
3. Every PR here says **`Docs site:`** in its body: the site PR's link, or `no change` with the reason.
   A scheduled run that can't reach `../project-hub-site` lists the pages and what to change under
   that line instead, and leaves its item `- [ ]` with a note, so the docs update isn't lost.

## Skills & agents

Claude Code specifics; other agents can ignore this section.

- `.claude/skills/project-hub-{scan,client,demo}` — maintainer skills, **owned by this repo** since 2026-11-27 (before that, copies installed from `agent-skills`, which no longer keeps project skills). Edit them here.
- `.claude/agents/hub-reviewer.md` — reviews a diff against the rules above.
- `/check` — tests + demo build + public-hygiene grep, before committing.

## Workflow

- **Single branch `main`, and every change reaches it through a PR** — no `mike_desktop`, no direct commits. Cut a short topic branch from `origin/main`, push it, open a PR, merge on GitHub. That includes one-line fixes and the skill-overlay syncs from `agent-skills`. An org ruleset requires it.
- Imperative-mood subjects, no Conventional Commits prefix (match `git log`).
- Ticking a P9 roadmap item adds a line to `docs/CHANGELOG.md` tagged *(roadmap: P9-NN)* in the same commit.
- `hub.mjs` / `scan.mjs` / `markdown.mjs` changes need a hub restart to take effect; `index.html` changes need only a browser refresh.
- The watchdog restarts a stopped hub within 15 minutes — disable its task first if you mean to keep it down.
