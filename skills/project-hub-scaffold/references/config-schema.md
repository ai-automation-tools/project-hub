# Configuration and architecture

Updated against the shared engine on 2026-09-09. Consult the docs site's Configuration page (https://project-hub.ai-automation-tools.dev/docs/configuration.html) and
`loadConfig()` / `loadProjectConfig()` when making schema changes.

## Layout

```text
<installation>/
  hub/                       complete runtime, launcher and tests
  project-hub/               server config, example and launcher shim
  projects/<Name>/           one workspace config per folder
  projects/_example/         hub.config.json.example (not loaded as a project)
```

The server discovers `projects/` next to its config folder at startup. Restart after
adding/removing projects or editing config. File watching refreshes content, not
that startup project list. The old `/api/hubs` and hub-switcher model is retired.

## Server config: project-hub/hub.config.json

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

`port` is required, integer 1024–65535. `base` is required and supplies the base for
filesystem IDs. `sharedRoots` defaults to an empty array; entries need `name` and
`dir`, with optional `tint`. Every shared root is scanned in full, so a photo library
makes scans slow; adding one from Settings asks first (see `/api/roots`).
`name`, `title`, and favicon properties have defaults. All configured directories
must be checked for existence by the scaffold; the loader does not check them all.
Nested mounted roots are pruned from their parent walks to avoid duplicate IDs.
Mount a dot-prefixed skills folder explicitly because ordinary walking skips dot dirs.

## Workspace config: projects/<Name>/hub.config.json

```json
{
  "name": "Demo",
  "dir": "D:/Work/Projects/Demo",
  "repoScope": { "pathPrefix": "Repos/" }
}
```

`name` and `dir` are required. `repoScope` can contain `groups` matching the
`Repos/<group>/` tier, or `pathPrefix`, never both. End a prefix with `/` to avoid
matching similarly named siblings. Omit scope for every repository under the root.
Do not place a port, favicon, shared roots, or server settings in workspace configs.

IDs are relative to `base`; user-home paths use `~/`. Cross-drive paths may be
absolute. The scanner supplies `base` and `home` to the client for copied paths.
User runtimes resolve from `os.homedir()` and are shared across project overviews.

## API

| Route | Purpose |
|:---|:---|
| `/api/scan` | Cached project/document tree and metadata; `?fresh=1` rescans. |
| `/api/stat?path=` | Immediate child modification times for folder lists. |
| `/api/file?path=` | Rendered text; `raw=1` returns escaped source. images/PDF return 415. |
| `/api/raw?path=` | Bytes, PDF ranges, images; `download=1` attachment. HTML redirects to preview. |
| `/api/preview?path=` | Redirect to signed report directory. |
| `/api/artifact/<signature>/<relative-path>` | Sandboxed HTML/SVG and contained companion assets. |
| `/api/open?path=` | Native opening; `in=code` or `reveal=1`. Origin and path validation apply. |
| `/api/events` | SSE `change` when a watched root changes. |
| `/api/roots` | `POST {dir, name, tint?}` mounts a shared root, `DELETE {name}` unmounts one; local machine only. `POST` answers 409 when the folder holds more than 2,000 images, and `force: true` adds it anyway. |
| `/api/health` | Scan timings and errors; 503 when unhealthy. |

The server binds loopback and validates request hosts, origins and filesystem
containment. HTML report directories remain contained after resolving links; signed
URLs expire on restart. Share stable Hub routes, not signed preview URLs. Browser
sandbox/CSP and secret-path filtering must remain intact. This is a local tool,
not an authenticated public hosting service.

## Running and verification

Requires Node 22+ and Git; Windows launchers require PowerShell 7. No npm install
is needed. `npm test` in `hub/` runs all four test files. `npm start` uses the sibling
server config. `npm run scan` writes an ignored filesystem index into that config
folder. Windows launch: `project-hub/Start-Hub.ps1`; use `-Restart -NoBrowser` for
an intentional restart. Optional `Watch-Hubs.ps1` checks health; `-Restart` enables
recovery. To schedule it with no window, point the task at `conhost.exe --headless pwsh.exe
-NoProfile -ExecutionPolicy Bypass -File "<hub>/run-watchdog-hidden.ps1"` (`pwsh` on PATH);
the wrapper passes the exit code through. `run-watchdog-hidden.vbs` is the old VBScript
launcher, kept for one release.

Ignore real configs, the Projects instance inventory, scans, logs, caches, secrets,
editor wiring and private assets. Publish config examples and the complete skill.
Review prior Git history separately before making an existing private repo public.
