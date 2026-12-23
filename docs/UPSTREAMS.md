<a id="upstreams-top"></a>

<h1 align="center">🔭 Upstreams</h1>

<p align="center"><em>Everything outside this repo the hub depends on, what the code assumes about each, and where a change to it is announced.</em></p>

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/↩-Documentation-6B7280?style=for-the-badge" alt="Back to Documentation"></a>
</p>

---

The hub has no npm dependencies, so nothing here is a package bump. What it does depend on is
a runtime, a browser engine, a handful of Windows components, the file formats of other tools it
reads, and the GitHub services that test and host the demo. Each row says what the code assumes,
where that assumption lives, and where to read whether it still holds. A scheduled upstream job
(P9-66 in the [roadmap](ROADMAP.md#remaining), not registered yet) is meant to work from this
file. Keep it current by hand too: a new runtime call, browser feature or file format is a new
row.

**Last checked** is a date someone actually read the *Check at* source, never a guess. `—`
means not checked yet.

**Flag** breaking changes, end-of-life dates and security advisories only. Minor and patch
bumps of the GitHub Actions are Dependabot's job (`.github/dependabot.yml`, majors ignored, so
majors land here).

## Runtime

| Upstream | What the code assumes | Code | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **Node.js** | Floor `>=22` (`engines` in `hub/package.json`; `Start-Hub.ps1` says "Install Node 22+"). Stdlib only: `node:test`, `worker_threads` (scan worker), `fs.watch(dir, { recursive: true })` (the watcher), global `fetch` and `AbortSignal.timeout` (favicons, embed check). CI tests exactly `22.0`, plus `24` and `26`; the demo build and deploy use `22`. Schedule on 2026-12-01: 22 in maintenance, EOL 2027-04-30; 24 in maintenance since 2026-10-20, EOL 2028-04-30; 26 LTS since 2026-10-28, EOL 2029-04-30 | `hub/package.json`, `hub/hub.mjs` (watcher), `hub/scan.mjs`, `hub/webmarks.mjs`, `.github/workflows/test.yml`, `.github/workflows/demo.yml` | github.com/nodejs/Release (`schedule.json`); nodejs.org/en/about/previous-releases; nodejs.org/en/blog (security releases) | 2026-12-01 |
| **git** (CLI on `PATH`) | Spawned per repo with `-C <dir>`, 20 s timeout, 4 MB buffer: `status --porcelain=v2 --branch` (branch, ahead/behind, dirty), `log -1 --format=%s%x1f%cr%x1f%an` (last commit), `status --porcelain=v1 -z --untracked-files=all` and `diff HEAD --no-color --no-ext-diff -- <file>` (the changes view). The porcelain formats are git's stable machine output; a missing `git` reads as "not a repo", not an error | `hub/scan.mjs` (`git()`, `parseStatusZ()`) | git-scm.com/docs/git-status (Porcelain Format); github.com/git/git/tree/master/Documentation/RelNotes | — |

## Windows components

The server itself runs anywhere Node does. These are the Windows-only pieces: native launch,
the launcher and the watchdog.

| Upstream | What the code assumes | Code | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **Windows PowerShell 5.1** (`powershell.exe`) | `/api/open` runs `powershell.exe -NoProfile -NonInteractive -EncodedCommand`, with the path passed in `$env:HUB_OPEN_PATH`, never in the command text. Three scripts: `& code --goto` (VS Code's CLI on `PATH`), `Start-Process explorer.exe /select,"<path>"`, and `Start-Process <path>` (the file association) | `hub/open-native.mjs` | learn.microsoft.com/powershell/scripting/windows-powershell/install/installing-windows-powershell; learn.microsoft.com/windows/whats-new/deprecated-features | — |
| **PowerShell 7** (`pwsh`) | `#requires -Version 7` on the launcher and watchdog. Uses `Get-NetTCPConnection -State Listen` (who owns the port), `Get-CimInstance Win32_Process` (is that owner a hub), `Invoke-WebRequest -SkipHttpErrorCheck` (7-only; the `/api/health` ping). CI runs the scaffold skill's helper with the `pwsh` preinstalled on `ubuntu-latest` | `hub/Start-Hub.ps1`, `hub/Watch-Hubs.ps1`, `scripts/test-scaffold-skill.ps1`, `.github/workflows/test.yml` | github.com/PowerShell/PowerShell/releases; learn.microsoft.com/powershell/scripting/install/powershell-support-lifecycle | — |
| **Console host** (`conhost.exe --headless`) | The watchdog's scheduled task runs `conhost.exe --headless pwsh.exe … -File run-watchdog-hidden.ps1`, which gives `pwsh` a console with no window. `--headless` is not a documented switch. It exits 0 whatever its child returned (measured 2026-12-22, Windows build 26300), so on a failure the wrapper ends its conhost parent with the watchdog's own exit code; that relies on `pwsh` being conhost's direct child. Given a closed pipe or `NUL` as stdin it quits before the child starts; started by a service with no std handles (measured through WMI, not yet through Task Scheduler itself) it runs normally. `pwsh -WindowStyle Hidden` still flashes a console; if PowerShell/PowerShell#27111 ships, the task could drop conhost and the wrapper | `hub/run-watchdog-hidden.ps1`, the launcher test in `hub/hub.test.mjs` (Windows only, so CI skips it), `scripts/build-registry.mjs`, [the watchdog page](https://project-hub.ai-automation-tools.dev/docs/health.html#the-scheduled-task) | github.com/microsoft/terminal (`src/host`); github.com/PowerShell/PowerShell/pull/27111 | — |
| **VBScript** (`wscript.exe`) | Only the old launcher, `run-watchdog-hidden.vbs`, kept for one release for tasks that still point at it. Microsoft has deprecated VBScript (a Feature on Demand, to be disabled by default around 2027 and later removed); after that such a task fails silently and a stopped hub stays down | `hub/run-watchdog-hidden.vbs` | learn.microsoft.com/windows/whats-new/deprecated-features (VBScript); techcommunity.microsoft.com (Windows IT Pro blog, VBScript deprecation timeline) | — |
| **Task Scheduler** | Optional, set up by the user: a task every 15 minutes, as the local user, whose action is `conhost.exe --headless pwsh.exe …` with the absolute path to `run-watchdog-hidden.ps1`. Exit code 1 means a restart was needed, so the task's last result can alert on it | `hub/Watch-Hubs.ps1` (help), [the watchdog page](https://project-hub.ai-automation-tools.dev/docs/health.html#the-scheduled-task) | learn.microsoft.com/windows/win32/taskschd/task-scheduler-start-page | — |

## Browser platform

The UI targets current Chromium (Chrome and Edge), the browsers the hub is used in. There is no
build step and no polyfill, so a behaviour change there is a change in the hub.

| Upstream | What the code assumes | Code | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **CSS `zoom` on the root** | `html{zoom:var(--zoom)}` (default `1.15`) scales the whole px-sized UI. The code assumes Chromium does **not** apply `zoom` to viewport units, so `#app` and `.ctxmenu` divide `100vh` / `100dvh` by `--zoom`. Chromium's standardised `zoom` (Chrome 128) appears to have changed that: in headless Chromium 140 the page ends about 15% short of the window. Confirming it in the browsers in use and fixing it is P9-47, open. Also assumed: smooth scrolling is a no-op under root zoom, and pointer coordinates need dividing by the computed zoom to place menus | `hub/index.html` (the `html{zoom}` comment, `#app`, `.ctxmenu`, context-menu placement) | developer.chrome.com/release-notes; chromestatus.com (search "zoom"); drafts.csswg.org/css-viewport (`zoom`) | — |
| **Other CSS** | `color-mix()` (26 uses, the scheme tints), `text-wrap: pretty`, `mask-image` (unprefixed, with `-webkit-` beside it), `100dvh`, flex/grid `gap`, `inset`. All are Baseline in current Chromium; a page in an older browser loses tints and wrapping, not function | `hub/index.html` | developer.chrome.com/release-notes; web.dev/baseline | — |
| **Web APIs** | `EventSource` on `/api/events` (live rescans); `navigator.clipboard.writeText()`, and `navigator.clipboard.write([new ClipboardItem({ 'text/html', 'text/plain' })])` for the rich hub link (loopback counts as a secure context); `matchMedia` for the 600px and 1024px layouts; `IntersectionObserver`; `<script type="module">` | `hub/index.html` | developer.chrome.com/release-notes; w3c.github.io/clipboard-apis | — |
| **CSP and fetch metadata** | Every page carries a CSP with a per-request nonce on inline scripts (`%NONCE%`). Same-origin routes trust `Sec-Fetch-Site` (`requireSameOrigin()`), and report routes read `Sec-Fetch-Dest: image` to serve an SVG decodable in `<img>`. HTML previews run in a sandboxed iframe (P7-06). A browser that stopped sending fetch metadata would be refused by the same-origin routes rather than let through | `hub/hub.mjs` (`csp()`, `requireSameOrigin()`), `hub/reports.mjs` | w3c.github.io/webappsec-csp; w3c.github.io/webappsec-fetch-metadata; developer.chrome.com/release-notes | — |

## File formats read from other tools

The hub reads these files as they are and never writes them. A format change shows up as a
missing section or a quiet empty list, not a crash, so it is easy to miss.

| Upstream | What the code assumes | Code | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **Chromium bookmarks** (Edge, Chrome, Brave) | Profiles live under each browser's `User Data` (Windows, `%LOCALAPPDATA%`), `~/Library/Application Support` (macOS) or `~/.config` (Linux) folder; `Local State` holds `profile.info_cache` (the profile names the browser shows); each profile's `Bookmarks` is JSON with `roots.bookmark_bar` / `other` / `synced`. Favicons are **not** read from the browser (its `Favicons` SQLite would need a dependency): see the favicon row below | `hub/webmarks.mjs` (`BROWSERS`, `browserDirs()`, `listSources()`, `parseChromium()`) | chromium.googlesource.com/chromium/src (`components/bookmarks/browser/bookmark_codec.cc`); Edge and Chrome release notes | — |
| **Netscape bookmarks HTML** | Import and export use the `<!DOCTYPE NETSCAPE-Bookmark-file-1>` format every browser exports: nested `<DL>` lists of `<DT><H3>` folders and `<DT><A HREF>` links | `hub/favorites.mjs` (`parseBookmarksHtml()`, `toBookmarksHtml()`) | No spec: it is a de facto format. Export a file from Edge or Chrome and import it | — |
| **Agent runtime folders** | `USER_RUNTIMES` lists, per runtime, the folders worth walking and where MCP servers and hooks are declared: Claude Code (`~/.claude` skills, agents, commands, output-styles, hooks, rules, routines; MCP in `~/.claude.json`; plugins in `plugins/installed_plugins.json`; hooks in `settings.json`), Codex (`~/.codex`; MCP and hooks in `config.toml`), Gemini CLI (`~/.gemini`; `settings.json`), `~/.agents/skills`, OpenCode (`~/.config/opencode`, singular `skill`/`command`/`agent`; `opencode.jsonc`), Antigravity (`~/.gemini/antigravity-cli` `builtin/skills`, `mcp_config.json`; hooks in `~/.gemini/config/hooks.json`). `SKILL.md` and agent files are read for their YAML frontmatter. A renamed folder or moved MCP key means that runtime's section goes empty | `hub/scan.mjs` (`USER_RUNTIMES`, the MCP and hooks readers), `hub/markdown.mjs` (frontmatter) | code.claude.com/docs (settings, skills, MCP, hooks); github.com/openai/codex (`docs/config.md`); github.com/google-gemini/gemini-cli (`docs/`); opencode.ai/docs; antigravity.google/docs | — |

## File formats written for other tools

| Upstream | What the code assumes | Code | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **Cronsole Registry v1** | `registry/` is a Cronsole catalog: `index.json` (`registryVersion: "1.0"`, one entry per template with a `sha256` over the file's exact bytes, an optional `packs` array), `templates/<id>.json` and `packs/<id>.json` (`cronsoleCatalogVersion: "1.0"`). Templates use the `commandTemplate` shorthand with a quoted `{{placeholder}}`, and the runtime, OS, category and target vocabularies of Cronsole's Zod schema, which the builder's validator copies by hand. A new required field or a narrowed enum there makes Cronsole skip the template | `scripts/build-registry.mjs` (`validateTemplate()`, `validateIndex()`), `registry/` | Cronsole's `backend/src/catalog/schema.ts` and `docs/reports/templates/Registry_Schema_v1.md` (ai-automation-tools/cronsole) | 2026-12-08 (parsed by that schema) |

## Network calls the local hub makes

A local hub otherwise talks only to `127.0.0.1`. These are the exceptions.

| Upstream | What the code assumes | Code | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **Google Fonts** | The page loads Inter (400–700) and JetBrains Mono (400–600) from `fonts.googleapis.com` / `fonts.gstatic.com` with `display=swap`, and the CSP allows exactly those two origins. Offline, `--sans` and `--mono` fall back to system fonts | `hub/index.html` (head), `hub/hub.mjs` (`style-src`, `font-src`) | developers.google.com/fonts/docs/css2; fonts.google.com/specimen/Inter; fonts.google.com/specimen/JetBrains+Mono | — |
| **Favicons and the embed check** | For browser favorites the server fetches each origin's page for `<link rel=icon>` tags, then `/favicon.ico`, and sniffs the image type from the bytes. The embed check fetches a page once and reads `X-Frame-Options` and CSP `frame-ancestors` to decide whether it can open in a hub tab. Both send a `Mozilla/5.0 (Project Hub …)` user agent and time out; any failure means "no icon" or "open in a browser tab" | `hub/webmarks.mjs` (`iconLinks()`, `allowsFraming()`, `createFrameCheck()`) | html.spec.whatwg.org (link type `icon`); developer.mozilla.org (`X-Frame-Options`, CSP `frame-ancestors`) | — |

## CI and hosting

| Upstream | What the code assumes | Where | Check at | Last checked |
|:---|:---|:---|:---|:---|
| **GitHub Actions** | `actions/checkout@v7` and `actions/setup-node@v7` by major tag (latest v7.0.1 and v7.2.0 on 2026-12-01), `ubuntu-latest` with `pwsh` preinstalled. Dependabot groups minor and patch bumps weekly and ignores majors | `.github/workflows/test.yml`, `.github/workflows/demo.yml`, `.github/dependabot.yml` | github.com/actions/checkout/releases; github.com/actions/setup-node/releases; github.blog/changelog (label: actions); github.com/actions/runner-images | 2026-12-01 |
| **GitHub Pages** | The demo deploys from `demo.yml` with `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` (Pages source: GitHub Actions), one deploy at a time (`concurrency: pages`), on every push to `main` (decided 2026-12-08, see [OPEN-QUESTIONS](OPEN-QUESTIONS.md)). Custom domain `project-hub-demo.ai-automation-tools.dev` from `demo/static/CNAME`. **Flag, 2026-12-01:** both actions are a major behind or more (latest `upload-pages-artifact` v5.0.0, `deploy-pages` v5.0.1), and Dependabot will not raise majors; move them together, since the artifact format has to match | `.github/workflows/demo.yml`, `demo/static/CNAME`, `demo/build-demo.mjs` | github.com/actions/upload-pages-artifact/releases; github.com/actions/deploy-pages/releases; docs.github.com/pages | 2026-12-01 |
| **Consent script** (demo only) | The hosted demo, not the local hub, loads `https://ai-automation-tools.dev/consent.js`, injected by the demo build. It is the org's own shared file; a move or rename there breaks the demo's consent banner | `demo/build-demo.mjs` | the `ai-automation-tools.dev` site repo | — |

## Not tracked here

- **npm packages.** There are none; `hub/package.json` has no `dependencies` and the hub never
  will (see `AGENTS.md`).
- **The demo fixture's content** under `demo/Workspace/`. It is fictional and nothing upstream
  changes it.
- **The scaffold skill** (`skills/project-hub-scaffold/`). It copies this repo's engine files,
  so it tracks this repo, not an upstream; `scripts/test-scaffold-skill.ps1` tests its helper
  in CI.

---

<p align="center"><a href="#upstreams-top">↑ Back to top</a> · <a href="README.md">← Documentation</a></p>
