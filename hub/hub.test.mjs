// Project Hub test suite —  node --test hub.test.mjs   (or: npm test)
//
// Deliberately small. It covers the two things that actually broke in production:
// bytes that look fine in an editor but are not (the 2026-08-31 gzip and arrow bugs),
// and the markdown renderer, which is the only place untrusted-ish input is parsed.
// See ../docs/ROADMAP.md for what is still open.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { md2html, sanitizeHtml, frontmatter, blurb, loadConfig, loadProjectConfig, scopeRepos, ignoreWatchEvent, scanGap, slugifyHeading, parseLiveSites, DOC_FILE, folderStamps,
  buildContentIndex, searchContent, CONTENT_FILE, countImages, IMAGE_WARN, validateNewRoot, writeSharedRoots, ROOT_TINTS, validateFolderIcon, writeFolderIcons, scanTree, writeScanDepth, projectsDir, createResolveId, runtimeServePaths, gitSignature, gitHitValid, routineStatus, parseStatusZ, roadmapProgress, recentDocs, RECENT_DOCS_MAX, linkTargets, headingAnchors, checkLinks, docTags, docMeta } from './hub.mjs';
import { parseList, isBookmarked, toggleBookmark, renameBookmark, moveBookmark, orderByIds, orderDots, pushRecent,
  setBookmarkGroup, renameBookmarkGroup, moveBookmarkGroup, groupBookmarks, keyOf, removeBookmark, duplicateBookmark,
  resolveBookmarks, RECENT_MAX, absolutePath, vscodeFilePath, exportPins, importPins, SETTINGS_KEYS, exportSettings, importSettings, shellKey, shellTargets } from './navigation.mjs';
import { TEMPLATES, build, validateTemplate, validateIndex, staleFiles } from '../scripts/build-registry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// P9-21: the server is three files; a source pin on scanner code reads them together.
const serverSource = () => ['hub.mjs', 'scan.mjs', 'markdown.mjs']
  .map((f) => fs.readFileSync(path.join(HERE, f), 'utf8')).join('\n');
const ROOT = path.join(HERE, '..');
const HUB_DIRS = ['project-hub'];

test('workspace scan depth can include deep images without widening other roots', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-repo-depth-'));
  const write = (rel) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, 'fixture');
    return full.replace(/\\/g, '/');
  };
  try {
    for (const prefix of ['Repos/model', 'Repos/Owner/Live_Apps/model', 'Repos/Owner/Draft/model']) {
      if (!prefix.includes('/Draft/')) fs.mkdirSync(path.join(root, prefix, '.git'), { recursive: true });
      const renders = `${prefix}/design/projects/live/stadiums/example-field/renders`;
      const image = write(`${renders}/hero.png`);
      write(`${renders}/model.py`);
      write(`${renders}/secrets/private.txt`);
      write(`${renders}/node_modules/package/README.md`);
      const atLimit = write(`${renders}/details/closeup.png`);
      const beyondLimit = write(`${renders}/details/deeper/hidden.png`);
      const { flat } = scanTree({ projects: [{ name: 'Example', dir: root, maxDepth: prefix.split('/').length + 7 }], sharedRoots: [], userRuntimes: [] });
      const folder = flat.find((n) => n.abs === path.dirname(image).replace(/\\/g, '/'));
      assert.equal(folder?.kind, 'folder', prefix);
      assert.ok(folder.children.some((n) => n.abs === image && n.kind === 'image'), prefix);
      assert.equal(folder.more, 1, 'source files remain filtered and counted');
      assert.ok(flat.some((n) => n.abs === atLimit), 'seven repo-relative levels are readable');
      assert.ok(!flat.some((n) => n.abs === beyondLimit), 'repo traversal remains bounded');
      assert.ok(!flat.some((n) => n.abs.includes('/secrets/') || n.abs.includes('/node_modules/')),
        'deeper traversal retains credential and dependency filters');
    }
    write('a/b/c/d/e/f/g/h/i/j/at-ten.png');
    write('a/b/c/d/e/f/g/h/i/j/k/beyond-ten.png');
    const library = scanTree({ projects: [], sharedRoots: [{ name: 'Library', dir: root }], userRuntimes: [] });
    assert.ok(library.flat.some((n) => n.name === 'at-ten.png'));
    assert.ok(!library.flat.some((n) => n.name === 'beyond-ten.png'));
    const defaults = scanTree({ projects: [{ name: 'Example', dir: root }], sharedRoots: [], userRuntimes: [] });
    assert.ok(defaults.flat.some((n) => n.name === 'at-ten.png'), 'the default is ten levels');
    assert.ok(!defaults.flat.some((n) => n.name === 'beyond-ten.png'), 'the default is still bounded');
    const config = path.join(root, 'config.json');
    for (const maxDepth of [0, -1, 33, 1.5, '9', null]) {
      fs.writeFileSync(config, JSON.stringify({ name: 'Example', dir: root, maxDepth }));
      assert.throws(() => loadProjectConfig(config), /maxDepth/);
    }
    fs.writeFileSync(config, JSON.stringify({ name: 'Example', dir: root, maxDepth: 9 }));
    assert.equal(loadProjectConfig(config).maxDepth, 9);
    writeScanDepth(config, 12);
    assert.equal(loadProjectConfig(config).maxDepth, 12);
    assert.equal(loadProjectConfig(config).name, 'Example');
    writeScanDepth(config, null);
    assert.equal(loadProjectConfig(config).maxDepth, null, 'reset inherits the hub default');
    assert.ok(!Object.hasOwn(JSON.parse(fs.readFileSync(config, 'utf8')), 'maxDepth'));
    assert.throws(() => writeScanDepth(config, 33), /maxDepth/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a folder lists the documents it can open on, README.md first, then README.html, then index.html', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-landing-'));
  const write = (rel) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), '# x'); };
  try {
    for (const f of ['all/index.html', 'all/README.html', 'all/README.md', 'site/INDEX.HTML', 'docs/index.md', 'plain/notes.md']) write(f);
    const { flat } = scanTree({ projects: [], sharedRoots: [{ name: 'Lib', dir: root.split(path.sep).join('/') }], userRuntimes: [] });
    const names = (n) => (n.landing || []).map((id) => id.split('/').pop());
    const node = (name) => flat.find((n) => n.name === name && n.kind === 'folder');
    assert.deepEqual(names(node('all')), ['README.md', 'README.html', 'index.html']);
    assert.ok(node('all').doc.endsWith('all/README.md'), 'the markdown stays the folder’s doc');
    assert.deepEqual(names(node('site')), ['INDEX.HTML']);
    assert.ok(node('site').docFirst && !node('site').doc, 'an HTML-only folder opens on its page and has no doc');
    assert.deepEqual(names(node('docs')), ['index.md']);
    assert.ok(!node('plain').docFirst && !node('plain').landing, 'a folder without one opens on its contents');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('scan settings writes are local-only and use discovered config paths', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const route = src.slice(src.indexOf("url.pathname === '/api/scan-settings'"), src.indexOf("url.pathname === '/api/roots'"));
  assert.match(route, /!sameOrigin\(req\) \|\| !LOCAL_HOSTS\.has/);
  assert.match(route, /PROJECTS\.find/);
  assert.match(route, /validateScanDepth\(input.maxDepth\)/);
  assert.match(route, /writeScanDepth\(project \? project.configFile : CONFIG_FILE/);
  assert.match(route, /if \(scanning\) await scanning/);
});

/** Mirrors hub.mjs's own discoverProjects() so the test can't drift from runtime behavior. */
function projectConfigDirs() {
  const dir = projectsDir(ROOT);
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'hub.config.json')))
    .map((e) => path.join(dir, e.name));
}

// ── the bug class that shipped three times ─────────────────────────────────
// A scripted edit using non-raw string literals turned `/\bgzip\b/` into two 0x08
// bytes (gzip silently never sent, 10.2MB per load) and `content:' \2193'` into
// 0x11 + "93" (the stat-tile arrow rendered as a control char). Neither is visible
// in an editor and both survived three copy-ports, so the check is by bytes.
test('no stray control bytes in any source file', () => {
  const files = [
    ...fs.readdirSync(HERE).filter((f) => /\.(mjs|html|json|ps1)$/.test(f)).map((f) => path.join(HERE, f)),
    ...HUB_DIRS.flatMap((d) => ['hub.config.json', 'Start-Hub.ps1'].map((f) => path.join(ROOT, d, f))),
    ...projectConfigDirs().map((d) => path.join(d, 'hub.config.json')),
  ].filter((f) => fs.existsSync(f));

  assert.ok(files.length >= 8, `expected to find the source files, got ${files.length}`);
  for (const f of files) {
    const bytes = fs.readFileSync(f);
    const bad = [...bytes.entries()]
      .filter(([, b]) => b < 9 || (b >= 11 && b <= 12) || (b >= 14 && b <= 31))
      .map(([i, b]) => `0x${b.toString(16).padStart(2, '0')} at offset ${i}`);
    assert.deepEqual(bad, [], `${path.relative(ROOT, f)} has control bytes: ${bad.join(', ')}`);
  }
});

// The search index was 4.42MB of a 10.23MB payload, every field of it copied from tree
// nodes the client already walks. It is built client-side now; putting it back on the
// wire would silently undo the largest payload win this project has had.
test('the scan payload does not carry a server-built search index', () => {
  const src = serverSource();
  const ret = /return \{\s*\n\s*sig: String\(sig\),[\s\S]*?\n  \};/.exec(src);
  assert.ok(ret, 'could not find the scan payload literal');
  assert.doesNotMatch(ret[0], /^\s*(index|flat),?\s*$/m, 'payload includes an index again');
  assert.match(ret[0], /\btree, stats, rootDocs\b/);
});

test('the health endpoint reports the states a watchdog checks for', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  assert.match(src, /url\.pathname === '\/api\/health'/);
  for (const field of ['readErrors', 'lastScan', 'uptimeSec', 'state']) {
    assert.match(src, new RegExp(`\\b${field}\\b`), `health payload is missing ${field}`);
  }
  // Watch-Hubs.ps1 keys off exactly these; the pair has to move together.
  const ps = fs.readFileSync(path.join(HERE, 'Watch-Hubs.ps1'), 'utf8');
  for (const field of ['ok', 'state', 'readErrors', 'uptimeSec', 'lastScan']) {
    assert.match(ps, new RegExp(`\\$health\\.${field}|\\.${field}\\b`), `watchdog never reads ${field}`);
  }
});

test('the gzip negotiation regex is intact', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const m = /const wantsGzip = (\/[^/]*\/)\.test/.exec(src);
  assert.ok(m, 'could not find the wantsGzip line');
  assert.equal(m[1], '/gzip/', 'the literal must match a real accept-encoding header');
  assert.ok(new RegExp(m[1].slice(1, -1)).test('gzip, deflate, br'));
});

// ── what wakes the watcher ─────────────────────────────────────────────────
// Every one of these was measured driving real rescans: the hub's own logs, and the
// bare-directory events Windows fires alongside every file event. Together they had the
// hub doing a full 2-3s rescan roughly every 8 seconds on an idle machine.
test('the gap between watcher scans grows with the last scan, within bounds', () => {
  // Small libraries keep the 30s refresh, including before any scan has been timed.
  assert.equal(scanGap(undefined), 30_000);
  assert.equal(scanGap(0), 30_000);
  assert.equal(scanGap(NaN), 30_000);
  assert.equal(scanGap(2_000), 30_000);
  // A slow scan waits four times its own length, so scanning stays under a fifth of the time.
  assert.equal(scanGap(50_000), 200_000);
  // And never longer than ten minutes.
  assert.equal(scanGap(900_000), 600_000);
});

test('the watcher ignores noise and reacts to real changes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hubwatch-'));
  const mk = (rel, isDir) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (isDir) fs.mkdirSync(full, { recursive: true }); else fs.writeFileSync(full, 'x');
    return rel;
  };

  // Real changes -- these must get through.
  assert.equal(ignoreWatchEvent(root, mk('docs/README.md')), false);
  assert.equal(ignoreWatchEvent(root, mk('Agents/Claude/CLAUDE.md')), false);
  assert.equal(ignoreWatchEvent(root, mk('.claude/skills/thing.md')), false, '.claude is on the allow-list');
  // A deleted path cannot be stat'ed, and a deletion is a real change.
  assert.equal(ignoreWatchEvent(root, 'docs/gone.md'), false);

  // Noise -- these must not.
  assert.equal(ignoreWatchEvent(root, null), true);
  assert.equal(ignoreWatchEvent(root, mk('node_modules/pkg/index.js')), true);
  assert.equal(ignoreWatchEvent(root, mk('repo/.git/index.lock')), true);
  assert.equal(ignoreWatchEvent(root, mk('db/.sync-state.json')), true, 'dot-file churn');
  assert.equal(ignoreWatchEvent(root, mk('Project-Hub/hub.log')), true, 'our own log');
  assert.equal(ignoreWatchEvent(root, mk('Hub/watchdog.log')), true, 'our own log');
  assert.equal(ignoreWatchEvent(root, mk('app/db/healthcheck.log')), true, "another tool's log");
  assert.equal(ignoreWatchEvent(root, mk('jobs/sweep.md.tmp.36184.2ae48b980b1d')), true, 'an atomic-write temp file');
  assert.equal(ignoreWatchEvent(root, mk('jobs/sweep.md')), false, 'the file it is renamed to');
  assert.equal(ignoreWatchEvent(root, mk('Project-Hub/scan.json')), true, 'our own output');
  // The one that mattered: Windows names the parent directory too, and a bare directory
  // says nothing a file event has not already said.
  assert.equal(ignoreWatchEvent(root, mk('db', true)), true, 'directory-only event');

  // Backslash-separated names, which is what fs.watch actually hands over on Windows.
  assert.equal(ignoreWatchEvent(root, 'Project-Hub\\hub.err.log'), true);
  assert.equal(ignoreWatchEvent(root, 'repo\\.git\\index.lock'), true);

  fs.rmSync(root, { recursive: true, force: true });
});

// ── markdown renderer ──────────────────────────────────────────────────────
test('renders the basics', () => {
  assert.match(md2html('# Title'), /<h1 id="title">Title<\/h1>/);
  assert.match(md2html('- one\n- two'), /<ul>\n<li>one<\/li>\n<li>two<\/li>\n<\/ul>/);
  assert.match(md2html('a **bold** word'), /<strong>bold<\/strong>/);
  assert.match(md2html('see `code`'), /<code>code<\/code>/);
  assert.match(md2html('[text](./a.md)'), /<a href="\.\/a\.md" data-md-link>text<\/a>/);
  assert.match(md2html('| a | b |\n| - | - |\n| 1 | 2 |'), /<table><tbody>.*<\/tbody><\/table>/s);
});

// The click handler used to preventDefault() and stop on every '#anchor' link with no
// scroll — a heading id to scroll to never existed either, so both halves had to be
// fixed. This covers the id side: it has to match what every doc in the repo already
// links to, which was written assuming GitHub's slugger.
test('markdown headings get GitHub-style slug ids so in-doc anchors resolve', () => {
  const seen = new Map();
  assert.equal(slugifyHeading('Phase 0 — what shipped', seen), 'phase-0--what-shipped');
  assert.equal(slugifyHeading("Example's AI Lab", new Map()), 'examples-ai-lab');
  assert.equal(slugifyHeading('P0 — Verified defects', new Map()), 'p0--verified-defects');
  // Repeated heading text gets GitHub's -1, -2, … suffix.
  assert.equal(slugifyHeading('Notes', seen), 'notes');
  assert.equal(slugifyHeading('Notes', seen), 'notes-1');
  // P9-11 found this: GitHub keeps the space a leading emoji leaves behind.
  assert.equal(slugifyHeading('🔧 Setup', new Map()), '-setup');
  assert.equal(slugifyHeading('  Setup  ', new Map()), 'setup');

  const html = md2html('## Phase 0 — what shipped\n\ntext\n\n## Phase 0 — what shipped\n\nmore');
  assert.match(html, /<h2 id="phase-0--what-shipped">Phase 0 — what shipped<\/h2>/);
  assert.match(html, /<h2 id="phase-0--what-shipped-1">Phase 0 — what shipped<\/h2>/);
});

test('fenced code is escaped, not interpreted', () => {
  const html = md2html('```js\nconst x = a < b && c > d;\n```');
  assert.match(html, /<pre class="code"><code>/);
  assert.match(html, /a &lt; b &amp;&amp; c &gt; d/);
  assert.doesNotMatch(html, /<script/i);
});

test('fenced code gets light keyword/string/comment highlighting', () => {
  const html = md2html('```js\nconst s = "hi"; // note\n```');
  assert.match(html, /<span class="tok-k">const<\/span>/);
  assert.match(html, /<span class="tok-s">"hi"<\/span>/);
  assert.match(html, /<span class="tok-c">\/\/ note<\/span>/);
});

test('a GitHub-style [!NOTE] blockquote renders as an alert box, a plain quote does not', () => {
  const alert = md2html('> [!WARNING]\n> First line.\n> Second line.');
  assert.match(alert, /<div class="alert alert-warning">/);
  assert.match(alert, /<p class="alert-label">WARNING<\/p>/);
  assert.match(alert, /<p>First line\. Second line\.<\/p>/);

  const plain = md2html('> just quoted\n> text');
  assert.match(plain, /<blockquote>just quoted<br>text<\/blockquote>/);
  assert.doesNotMatch(plain, /class="alert/);
});

test('YAML frontmatter is dropped from the rendered body', () => {
  const html = md2html('---\ntitle: Secret\n---\n\nBody text.');
  assert.doesNotMatch(html, /title: Secret/);
  assert.match(html, /Body text\./);
});

test('inline text is escaped', () => {
  assert.match(md2html('a <script>alert(1)</script> b'), /&lt;script&gt;/);
});

test('a whitespace-separated event handler is stripped', () => {
  const html = md2html('<img src=x onerror="alert(1)">');
  assert.doesNotMatch(html, /onerror/);
});

test('script and iframe tags are stripped from passed-through HTML', () => {
  assert.doesNotMatch(md2html('<script src="evil.js"></script>'), /<script/i);
  assert.doesNotMatch(md2html('<iframe src="evil"></iframe>'), /<iframe/i);
});

// ── the two bypasses that defeated the old regex filter ───────────────────
// Both executed against the running hub during the August audit. They were `todo`
// until the filter was replaced with parse-then-allowlist on 2026-08-31.
test('slash-separated event handler is stripped', () => {
  const html = md2html('<img/onerror="alert(1)"/src=x>');
  assert.doesNotMatch(html, /onerror/);
  assert.match(html, /<img src="x">/);          // the legitimate attribute survives
});

test('a tag split across lines is filtered as one tag', () => {
  const html = md2html('<img src="x"\n  onerror="alert(1)">');
  assert.doesNotMatch(html, /onerror/);
  assert.match(html, /<img src="x">/);
});

// ── the rebuilt filter ─────────────────────────────────────────────────────
test('only allowlisted attributes survive, in the order they were written', () => {
  assert.equal(sanitizeHtml('<img src="a.png" alt="x" width="10" onload="y" style="z" data-q="1">'),
    '<img src="a.png" alt="x" width="10">');
  assert.equal(sanitizeHtml('<p align="center" onclick="x">'), '<p align="center">');
  assert.equal(sanitizeHtml('<a href="./b.md" target="_blank" onmouseover="x">'),
    '<a href="./b.md" target="_blank">');
});

test('tags that are not on the list are removed', () => {
  assert.equal(sanitizeHtml('<object data="x"></object>'), '');
  assert.equal(sanitizeHtml('<iframe src="evil"></iframe>'), '');
  assert.equal(sanitizeHtml('<form action="/x"></form>'), '');
});

test('script and style take their contents with them', () => {
  assert.equal(sanitizeHtml('<script>alert(1)</script>'), '');
  assert.equal(sanitizeHtml('<style>body{x:1}</style>'), '');
  assert.equal(sanitizeHtml('<div><script>alert(1)</script>ok</div>'), '<div>ok</div>');
});

test('a tag left unclosed becomes text, so a later > cannot finish it', () => {
  assert.equal(sanitizeHtml('<div>x</div><img src=x onerror=y '), '<div>x</div>&lt;img src=x onerror=y ');
  assert.equal(sanitizeHtml('<!-- open'), '&lt;!-- open');
});

test('a tag full of quotes is filtered in linear time', () => {
  const t = Date.now();
  sanitizeHtml('<a ' + '"'.repeat(5000));
  assert.ok(Date.now() - t < 1000, 'the attribute pattern must not backtrack exponentially');
});

test('only http, https, mailto and relative URLs are kept', () => {
  for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
    assert.doesNotMatch(sanitizeHtml(`<a href="${bad}">`), /href/, bad);
  }
  // Browsers ignore control characters inside a scheme, so they are stripped before the test.
  assert.doesNotMatch(sanitizeHtml('<a href="java\tscript:alert(1)">'), /href/);
  for (const ok of ['https://x.dev/a?b=1', 'http://x', 'mailto:a@b.c', './rel.md', '../up.md', '#anchor', 'img/a.png']) {
    assert.match(sanitizeHtml(`<a href="${ok}">`), /href=/, ok);
  }
});

test('attribute values are re-escaped, so a value cannot break out of its quotes', () => {
  const html = sanitizeHtml(`<img src='a.png" onerror="alert(1)' alt="x">`);
  assert.doesNotMatch(html, /onerror="alert/);
  assert.match(html, /&quot;/);
});

test('house-style header HTML is preserved', () => {
  const header = [
    '<h1 align="center">Title</h1>',
    '<p align="center">',
    '  <img src="https://img.shields.io/badge/a-b-c?style=for-the-badge&logo=x" alt="badge">',
    '  <a href="../README.md"><img src="https://img.shields.io/badge/d-e-f" alt="back"></a>',
    '</p>',
    '<sub>small print</sub>',
  ].join('\n');
  const html = md2html(header);
  assert.match(html, /<h1 align="center">Title<\/h1>/);
  assert.match(html, /<img src="https:\/\/img\.shields\.io[^"]*" alt="badge">/);
  assert.match(html, /<a href="\.\.\/README\.md">/);
  assert.match(html, /<sub>small print<\/sub>/);
  // & inside a URL becomes &amp; — the correct encoding; browsers decode it back.
  assert.match(html, /&amp;logo=x/);
});

test('an HTML block runs to the next blank line, so bare text inside it stays inside', () => {
  const html = md2html('<p align="center">\n  <a href="a">A</a>\n  ·\n  <a href="b">B</a>\n</p>\n\nafter');
  assert.match(html, /^<p align="center">\n  <a href="a">A<\/a>\n  ·\n  <a href="b">B<\/a>\n<\/p>\n<p>after<\/p>$/);
});

// ── frontmatter / blurb ────────────────────────────────────────────────────
test('frontmatter reads scalars and folded blocks', () => {
  const fm = frontmatter('---\nname: my-skill\ndescription: >-\n  first line\n  second line\n---\nbody');
  assert.equal(fm.name, 'my-skill');
  assert.equal(fm.description, 'first line second line');
  assert.deepEqual(frontmatter('no frontmatter here'), {});
});

test('blurb takes the first real sentence, skipping chrome', () => {
  assert.equal(blurb('# Heading\n\n> quote\n\nThe real first line.'), 'The real first line.');
  assert.equal(blurb('---\ntitle: x\n---\n\n![badge](a.png)\n\nAfter the badge.'), 'After the badge.');
  assert.equal(blurb('# Only a heading'), '');
});

// A house-style README's real summary lives inside <p><em>…</em></p> under an <h1> and a
// badge row (see Example_Workspace/README.md) — blurb() used to skip every '<'-prefixed line
// outright and fall through to the first unwrapped prose line further down, which for
// that file was a sub-repo's description standing in for the whole workspace.
test('blurb reads text out of house-style HTML wrapper tags', () => {
  const doc = [
    '<h1 align="center">Example\'s AI Lab</h1>',
    '',
    '<p align="center">',
    '  <em>Workspace for the apps that ship under <a href="https://example.com"><b>example.com</b></a> — plus a couple of internal tools.</em>',
    '</p>',
    '',
    '<p align="center">',
    '  <img src="https://img.shields.io/badge/Repos-20-0078D4" alt="Repos">',
    '</p>',
    '',
    '## Next section',
  ].join('\n');
  assert.equal(blurb(doc), 'Workspace for the apps that ship under example.com — plus a couple of internal tools.');
});

// ── live sites (overview dashboard) ─────────────────────────────────────────
test('parseLiveSites reads the root README\'s own table, and nothing when there is none', () => {
  const doc = [
    '# Example\'s AI Lab',
    '',
    '## \u{1F310} Live sites',
    '',
    '| App | Subdomain | Status | Stack |',
    '|:---|:---|:---:|:---|',
    '| **Example\'s AI Lab** *(home)* | [example.com](https://example.com) | \u{1F7E2} Live | Static HTML, GH Pages |',
    '| **Edge Radar** | [edge-radar.example.com](https://edge-radar.example.com) | \u{1F7E2} Live | GH Pages |',
    '',
    '## Next section',
    '',
    '| not | this | table |',
    '|-|-|-|',
    '| a | b | c |',
  ].join('\n');
  const sites = parseLiveSites(doc);
  assert.equal(sites.length, 2);
  assert.deepEqual(sites[0], { app: "Example's AI Lab (home)", url: 'https://example.com', status: '\u{1F7E2} Live', stack: 'Static HTML, GH Pages' });
  assert.equal(sites[1].app, 'Edge Radar');
  assert.equal(sites[1].url, 'https://edge-radar.example.com');

  assert.deepEqual(parseLiveSites('# No such section\n\ntext'), []);
});

// ── configuration ──────────────────────────────────────────────────────────
const tmpConfig = (obj) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hubcfg-')), 'hub.config.json');
  fs.writeFileSync(f, typeof obj === 'string' ? obj : JSON.stringify(obj));
  return f;
};

test('loadConfig fills defaults for the server-level config (port/title/favicon only)', () => {
  const c = loadConfig(tmpConfig({ port: 4300, base: 'D:/Work' }));
  assert.equal(c.name, 'Portfolio');
  assert.equal(c.title, 'Project Hub — Portfolio');
  assert.equal(c.favicon.glyph, '/');
  assert.deepEqual(c.sharedRoots, []);
  assert.equal(c.dir, undefined);
  assert.equal(c.repoScope, undefined);
});

// base and sharedRoots are the only machine-specific values left in the codebase; they
// moved out of hub.mjs so a checkout on someone else's disk is a config edit, not a diff.
test('loadConfig normalises base and sharedRoots', () => {
  const c = loadConfig(tmpConfig({
    port: 4300, base: 'D:/Work/',
    sharedRoots: [{ name: 'Docs', dir: 'D:/Work/Documents/' }],
  }));
  assert.equal(c.base, 'D:/Work');
  assert.deepEqual(c.sharedRoots, [{ name: 'Docs', dir: 'D:/Work/Documents', tint: 'var(--dimmer)' }]);
});

// allowedHosts widens the DNS-rebinding Host check, so it takes exact names only.
test('loadConfig accepts exact allowedHosts and refuses patterns', () => {
  const base = { port: 4300, base: 'D:/Work' };
  assert.deepEqual(loadConfig(tmpConfig(base)).allowedHosts, []);
  assert.deepEqual(loadConfig(tmpConfig({ ...base, allowedHosts: ['my-pc', 'my-pc.tailnet-name.ts.net'] })).allowedHosts,
    ['my-pc', 'my-pc.tailnet-name.ts.net']);
  for (const bad of ['*', '*.ts.net', 'my-pc:4300', 'My-PC', '', 'a b', 42]) {
    assert.throws(() => loadConfig(tmpConfig({ ...base, allowedHosts: [bad] })), /allowedHosts/, String(bad));
  }
  assert.throws(() => loadConfig(tmpConfig({ ...base, allowedHosts: 'my-pc' })), /allowedHosts/);
});

// frameAncestors goes straight into the CSP and the page, so it takes exact origins only.
test('loadConfig accepts exact frameAncestors origins and refuses anything else', () => {
  const base = { port: 4300, base: 'D:/Work' };
  assert.deepEqual(loadConfig(tmpConfig(base)).frameAncestors, []);
  assert.deepEqual(loadConfig(tmpConfig({ ...base, frameAncestors: ['http://localhost:9005', 'https://suite.example'] })).frameAncestors,
    ['http://localhost:9005', 'https://suite.example']);
  for (const bad of ['*', 'http://localhost:9005/', 'localhost:9005', "http://a.test; script-src *", 'javascript:alert(1)', '', 42]) {
    assert.throws(() => loadConfig(tmpConfig({ ...base, frameAncestors: [bad] })), /frameAncestors/, String(bad));
  }
  assert.throws(() => loadConfig(tmpConfig({ ...base, frameAncestors: 'http://localhost:9005' })), /frameAncestors/);
});

// Adding a folder asks first when it looks like a photo library. The count stops as soon
// as the answer is known, so a huge library costs no more than a small one.
test('countImages spots a photo library without walking all of it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-images-'));
  fs.mkdirSync(path.join(root, 'trip', 'day1'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules'));
  for (let i = 0; i < 6; i++) fs.writeFileSync(path.join(root, 'trip', 'day1', `p${i}.jpg`), '');
  fs.writeFileSync(path.join(root, 'notes.md'), '');
  fs.writeFileSync(path.join(root, 'node_modules', 'skipped.png'), '');
  assert.equal(countImages(root), 6);                 // documents and skipped folders don't count
  assert.equal(countImages(root, 3), 4);              // stops one past the limit
  assert.equal(countImages(root, 3, 2), 0);           // or when the budget runs out
  assert.equal(countImages(path.join(root, 'missing')), 0);
  assert.ok(IMAGE_WARN >= 1000);
  // The route asks before mounting, and `force` is the only way past.
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const route = src.slice(src.indexOf("url.pathname === '/api/roots'"), src.indexOf("url.pathname === '/api/favorites'"));
  assert.match(route, /input\.force !== true && countImages\(root\.dir\) > IMAGE_WARN/);
  assert.ok(route.indexOf('countImages(') < route.indexOf('mountRoot(root)'), 'the check must come before the folder is mounted');
  fs.rmSync(root, { recursive: true, force: true });
});

// Folders added from Settings widen what /api/* will serve, so the checks are the point.
test('validateNewRoot accepts a real folder and refuses what it should', () => {
  // Built from the platform's own root: `D:/Work` is not absolute on the Linux CI runner.
  const W = path.resolve('/Work').split(path.sep).join('/');
  const w = W.toLowerCase();
  const roots = [{ name: 'Documents', dir: `${W}/Documents` }];
  const isDir = (d) => d.toLowerCase() === w || d.toLowerCase().startsWith(w + '/');
  // Explorer's "Copy as path": quoted, and backslashes on Windows.
  const pasted = `"${path.join(path.resolve('/Work'), 'Notes')}${path.sep}"`;
  const ok = validateNewRoot({ name: ' Notes ', dir: pasted, tint: 'var(--purple)' }, roots, isDir);
  assert.deepEqual(ok, { name: 'Notes', dir: `${W}/Notes`, tint: 'var(--purple)' });
  assert.equal(validateNewRoot({ name: 'N', dir: `${W}/N`, tint: 'red;background:url(x)' }, roots, isDir).tint, 'var(--blue)');
  const refuse = (input, re) => assert.throws(() => validateNewRoot(input, roots, isDir), re, JSON.stringify(input));
  refuse({ name: '', dir: `${W}/N` }, /Name/);
  refuse({ name: 'a/b', dir: `${W}/N` }, /Name/);
  refuse({ name: 'x'.repeat(41), dir: `${W}/N` }, /Name/);
  refuse({ name: 'N', dir: 'Work/N' }, /full path/);
  refuse({ name: 'N', dir: path.parse(W).root }, /whole drive/);
  refuse({ name: 'N', dir: `${W}/.ssh` }, /deny-list/);
  refuse({ name: 'N', dir: `${W}/app/Secrets` }, /deny-list/);
  refuse({ name: 'N', dir: `${W}-elsewhere` }, /No folder/);
  refuse({ name: 'documents', dir: `${W}/Other` }, /already has a folder called/);
  refuse({ name: 'Docs2', dir: `${W}/Documents/` }, /already in the sidebar/);
  if (process.platform === 'win32') refuse({ name: 'Docs3', dir: `${w}/documents` }, /already in the sidebar/);
  assert.ok(ROOT_TINTS.every((t) => /^var\(--[a-z]+\)$/.test(t)));
});

test('writeSharedRoots replaces only sharedRoots and keeps the rest of the config', () => {
  const f = tmpConfig('\uFEFF' + JSON.stringify({ '//': 'note', port: 4300, base: 'D:/Work', allowedHosts: ['pc'], sharedRoots: [] }));
  writeSharedRoots(f, [{ name: 'Notes', dir: 'D:/Work/Notes', tint: 'var(--blue)', extra: 1 }]);
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.deepEqual(j, { '//': 'note', port: 4300, base: 'D:/Work', allowedHosts: ['pc'],
    sharedRoots: [{ name: 'Notes', dir: 'D:/Work/Notes', tint: 'var(--blue)' }] });
  assert.deepEqual(loadConfig(f).sharedRoots, j.sharedRoots);
  assert.ok(!fs.existsSync(f + '.tmp'));
});

test('/api/roots is loopback-only, not just same-origin', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const route = src.slice(src.indexOf("url.pathname === '/api/roots'"), src.indexOf("url.pathname === '/api/favorites'"));
  assert.match(route, /!sameOrigin\(req\) \|\| !LOCAL_HOSTS\.has\(req\.headers\.host/);
  assert.match(src, /const LOCAL_HOSTS = new Set\(\['127\.0\.0\.1', 'localhost', '\[::1\]'\]\.map/);
  assert.match(route, /validateNewRoot\(input, ROOTS, safeIsDir\)/);
});

test('folder icons: validated, written atomically, and a bad hand edit is dropped at load', () => {
  assert.deepEqual(validateFolderIcon('Documents', 'docs'), { id: 'Documents', icon: 'docs' });
  assert.deepEqual(validateFolderIcon('@projects', null), { id: '@projects', icon: null });
  for (const icon of ['', 'Docs', '<svg>', 'a'.repeat(41), 7]) assert.throws(() => validateFolderIcon('Documents', icon), /icon/);
  for (const id of ['', 'a\nb', 'x'.repeat(301), 3]) assert.throws(() => validateFolderIcon(id, 'docs'), /folder/);

  const file = tmpConfig({ port: 4300, base: 'D:/Work', title: 'kept', folderIcons: { Documents: 'docs', bad: '<b>', '': 'docs' } });
  assert.deepEqual(loadConfig(file).folderIcons, { Documents: 'docs' });
  writeFolderIcons(file, { Documents: 'images', '@projects': 'project' });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).folderIcons, { Documents: 'images', '@projects': 'project' });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).title, 'kept');
  writeFolderIcons(file, {});
  assert.equal('folderIcons' in JSON.parse(fs.readFileSync(file, 'utf8')), false);
  assert.deepEqual(loadConfig(tmpConfig({ port: 4300, base: 'D:/Work' })).folderIcons, {});
});

test('/api/folder-icons writes are loopback-only and validated', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const start = src.indexOf("url.pathname === '/api/folder-icons'");
  const route = src.slice(start, src.indexOf('url.pathname ===', start + 1));
  assert.match(route, /!sameOrigin\(req\) \|\| !LOCAL_HOSTS\.has\(req\.headers\.host/);
  assert.match(route, /validateFolderIcon\(input\?\.id, input\?\.icon \?\? null\)/);
  // The GET answers before the gate, so the write check must come before the PUT branch.
  assert.ok(route.indexOf('LOCAL_HOSTS') < route.indexOf("req.method !== 'PUT'"));
});

test('loadConfig rejects what would otherwise fail deep in a scan', () => {
  assert.throws(() => loadConfig(tmpConfig({})), /missing required key "port"/);
  assert.throws(() => loadConfig(tmpConfig({ port: 80 })), /port/);
  assert.throws(() => loadConfig(tmpConfig({ port: '4300' })), /port/);
  assert.throws(() => loadConfig(tmpConfig({ port: 4300 })), /missing required key "base"/);
  assert.throws(
    () => loadConfig(tmpConfig({ port: 4300, base: 'D:/Work', sharedRoots: [{ name: 'Docs' }] })),
    /sharedRoots\[0\] needs both/,
  );
  assert.throws(() => loadConfig(tmpConfig('{ not json')), /not valid JSON/);
  assert.throws(() => loadConfig(path.join(os.tmpdir(), 'definitely-absent.json')), /cannot read config/);
});

test('loadProjectConfig fills defaults and normalises the path', () => {
  const c = loadProjectConfig(tmpConfig({ name: 'X', dir: 'D:\\a\\b\\' }));
  assert.equal(c.dir, 'D:/a/b');
  assert.deepEqual(c.repoScope, {});
});

test('loadProjectConfig rejects what would otherwise fail deep in a scan', () => {
  assert.throws(() => loadProjectConfig(tmpConfig({ dir: 'D:/a' })), /missing required key "name"/);
  assert.throws(() => loadProjectConfig(tmpConfig({ name: 'X' })), /missing required key "dir"/);
  assert.throws(
    () => loadProjectConfig(tmpConfig({ name: 'X', dir: 'D:/a', repoScope: { groups: ['a'], pathPrefix: 'b/' } })),
    /not both/,
  );
});

test('every hub config is valid, unique and points somewhere real', () => {
  const seen = new Map();
  for (const d of HUB_DIRS) {
    const file = path.join(ROOT, d, 'hub.config.json');
    if (!fs.existsSync(file)) {
      loadConfig(path.join(ROOT, d, 'hub.config.example.json'));
      continue;
    }
    const c = loadConfig(file);
    assert.ok(!seen.has(c.port), `${d} reuses port ${c.port} (already ${seen.get(c.port)})`);
    seen.set(c.port, d);
  }
});

test('projects/ is found first, and an old Projects/ folder still mounts', () => {
  const lower = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-projects-'));
  fs.mkdirSync(path.join(lower, 'projects'));
  assert.equal(projectsDir(lower), path.join(lower, 'projects'));
  const upper = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-projects-'));
  fs.mkdirSync(path.join(upper, 'Projects'));
  assert.equal(fs.existsSync(path.join(projectsDir(upper), '.')), true);
  fs.rmSync(lower, { recursive: true, force: true });
  fs.rmSync(upper, { recursive: true, force: true });
});

test('every project config is valid, and points somewhere real', () => {
  const dirs = projectConfigDirs();
  if (!dirs.length) loadProjectConfig(path.join(ROOT, 'projects/_example/hub.config.json.example'));
  for (const d of dirs) {
    const file = path.join(d, 'hub.config.json');
    const c = loadProjectConfig(file);
    assert.ok(fs.existsSync(c.dir), `${d}: configured dir does not exist — ${c.dir}`);
    if (c.repoScope.pathPrefix) {
      assert.match(c.repoScope.pathPrefix, /\/$/, `${d}: pathPrefix must end in / or it matches sibling names`);
    }
  }
});

// ── scopeRepos: per-project repo scoping over one shared repos[] pool ───────
test('scopeRepos filters each project to its own dir before applying its repoScope', () => {
  const repos = [
    { id: 'Projects/A/Repos/tools/foo', group: 'tools' },
    { id: 'Projects/A/Repos/apps/bar', group: 'apps' },
    { id: 'Projects/B/Repos/tools/baz', group: 'tools' },
  ];
  const projects = [
    { idPrefix: 'Projects/A/', repoScope: { groups: ['apps'] } },
    { idPrefix: 'Projects/B/', repoScope: {} },
  ];
  const scoped = scopeRepos(repos, projects).map((r) => r.id);
  // A's own 'tools' group is excluded by A's own scope, and never leaks in from B's
  // same-named 'tools' group even though B's scope is wide open.
  assert.deepEqual(scoped.sort(), ['Projects/A/Repos/apps/bar', 'Projects/B/Repos/tools/baz'].sort());
});

// A repo's report deliverables (a rendered .html, a .pdf export, chart .pngs beside a
// markdown summary) should be visible the same as its docs; its actual source code
// (100k+ files across every mounted project, measured) should not.
test('DOC_FILE recognizes report deliverables (html/pdf/images) alongside docs, not source', () => {
  for (const f of ['report.pdf', 'chart.png', 'photo.jpg', 'icon.svg', 'diagram.webp', 'page.html', 'fragment.htm', 'notes.md', 'data.json', 'LICENSE']) {
    assert.ok(DOC_FILE.test(f), `${f} should be visible inside a repo`);
  }
  for (const f of ['app.ts', 'main.py', 'style.css', 'binary.exe', 'archive.zip']) {
    assert.ok(!DOC_FILE.test(f), `${f} should still be hidden inside a repo`);
  }
});

test('index.html carries every placeholder the server substitutes', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const token of ['%TITLE%', '%FAVICON%', '%PORT%', '%FRAME_ANCESTORS%']) {
    assert.ok(html.includes(token), `index.html is missing ${token}`);
  }
  assert.equal((html.match(/%NONCE%/g) || []).length, 2, 'both inline scripts need a nonce');
  // Every placeholder in the file must be one the server actually knows how to fill.
  const known = new Set(['%TITLE%', '%FAVICON%', '%PORT%', '%NONCE%', '%FRAME_ANCESTORS%']);
  for (const found of html.match(/%[A-Z_]+%/g) || []) {
    assert.ok(known.has(found), `index.html uses ${found}, which the server does not substitute`);
  }
});

// P7-15. The search box is a combobox: arrowing through results used to change only a
// visual class, so a screen reader was never told which option was active. There is no
// DOM here, so this pins the wiring rather than the behaviour -- enough to fail loudly
// if any one of the four pieces is dropped again.
test('the search combobox keeps its ARIA wiring', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  const input = /<input id="q"[\s\S]*?>/.exec(html)?.[0] || '';
  for (const attr of ['role="combobox"', 'aria-autocomplete="list"', 'aria-expanded=', 'aria-controls=']) {
    assert.ok(input.includes(attr), `#q is missing ${attr}`);
  }
  // aria-controls must name listboxes that actually get built.
  for (const id of /aria-controls="([^"]+)"/.exec(input)[1].split(/\s+/)) {
    assert.ok(html.includes(`list.id = '${id}'`), `nothing ever creates a listbox with id ${id}`);
  }
  assert.ok(/function syncCombobox/.test(html), 'syncCombobox was removed');
  assert.ok(html.includes('aria-activedescendant'), 'the active option is never announced');
  // Every path that repaints results has to re-sync: the render pass, the arrow keys,
  // the inside-documents section, which appends after the main list is
  // already on the page, and a document tab's kept page, which skips renderView.
  assert.equal((html.match(/syncCombobox\(/g) || []).length, 5,
    'syncCombobox must be defined and called from renderView, the arrow keys, searchContents and showTabPage');
});

// ── bookmarks and recents (P7-10) ──────────────────────────────────────────
// The lists survive a browser restart, so the storage round trip is the thing that
// actually breaks: a bad entry written by an older version must not take the sidebar
// down with it. localStorage is stubbed as the string it really is.

test('bookmarks round-trip through storage and survive junk written by anything else', () => {
  const store = new Map();
  const write = (list) => store.set('hub.bookmarks', JSON.stringify(list));
  const read = () => parseList(store.get('hub.bookmarks'));

  let list = toggleBookmark([], 'Documents/ROADMAP.md', 'ROADMAP.md', 1000);
  list = toggleBookmark(list, 'Projects/hub', 'hub', 2000);
  write(list);
  assert.deepEqual(read().map((e) => e.path), ['Documents/ROADMAP.md', 'Projects/hub']);

  // Toggling is how one control both shows and changes the state.
  assert.ok(isBookmarked(read(), 'Projects/hub'));
  write(toggleBookmark(read(), 'Projects/hub'));
  assert.equal(read().length, 1);
  assert.ok(!isBookmarked(read(), 'Projects/hub'));

  // Renaming keeps the path; an emptied label falls back to the basename.
  write(renameBookmark(read(), 'Documents/ROADMAP.md', 'Hub roadmap'));
  assert.equal(read()[0].label, 'Hub roadmap');
  write(renameBookmark(read(), 'Documents/ROADMAP.md', ''));
  assert.equal(read()[0].label, 'ROADMAP.md');

  // Drag-to-reorder, including the out-of-range drops a drag can genuinely produce.
  const three = parseList(JSON.stringify([{ path: 'a' }, { path: 'b' }, { path: 'c' }]));
  assert.deepEqual(moveBookmark(three, 0, 2).map((e) => e.path), ['b', 'c', 'a']);
  assert.deepEqual(moveBookmark(three, 2, 0).map((e) => e.path), ['c', 'a', 'b']);
  for (const bad of [[0, 9], [-1, 1], [NaN, 0], [1, 1]]) {
    assert.deepEqual(moveBookmark(three, ...bad).map((e) => e.path), ['a', 'b', 'c']);
  }

  // The Explorer's saved folder order: in place, unknown ids last in scan order, stale ids ignored.
  const roots = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.equal(orderByIds(roots, ['c', 'gone', 'a']), roots);
  assert.deepEqual(roots.map((r) => r.id), ['c', 'a', 'b', 'd']);
  assert.deepEqual(orderByIds([{ id: 'x' }, { id: 'y' }], []).map((r) => r.id), ['x', 'y']);

  // Dot-entries move within their own group; folders stay ahead of files either way.
  const scanned = ['docs/', 'temp/', '.claude/', '.github/', 'README.md', '.env.md'].map((name) => ({ name }));
  const isDir = (n) => n.name.endsWith('/');
  assert.deepEqual(orderDots(scanned, true, isDir).map((n) => n.name),
    ['.claude/', '.github/', 'docs/', 'temp/', '.env.md', 'README.md']);
  assert.deepEqual(orderDots(scanned, false, isDir).map((n) => n.name),
    ['docs/', 'temp/', '.claude/', '.github/', 'README.md', '.env.md']);

  // The settings file: only known keys travel, lists merge with existing rows winning,
  // scalar preferences are replaced, and anything else is not our file.
  const settings = exportSettings({ 'hub.theme': 'nord', 'hub.bookmarks': JSON.stringify([{ path: 'a', label: 'theirs' }, { path: 'b' }]), evil: 'x' },
    { folders: [{ name: 'Notes', dir: 'D:/Work/Notes' }, { name: 7 }], folderIcons: { Notes: 'docs' } });
  assert.ok(!settings.includes('evil'));
  const back = importSettings({ 'hub.bookmarks': JSON.stringify([{ path: 'a', label: 'mine' }]) }, settings);
  assert.equal(back.local['hub.theme'], 'nord');
  assert.deepEqual(JSON.parse(back.local['hub.bookmarks']).map((e) => e.label), ['mine', 'b']);
  assert.deepEqual(back.server.folders.map((f) => f.name), ['Notes']);
  assert.deepEqual(back.server.folderIcons, { Notes: 'docs' });
  const forged = JSON.stringify({ format: 'project-hub-settings', local: { 'hub.theme': 'mono', other: 'x', 'hub.zoom': 5 } });
  assert.deepEqual(importSettings({}, forged).local, { 'hub.theme': 'mono' });
  for (const bad of ['', 'not json', '{}', exportPins([])]) assert.equal(importSettings({}, bad), null);

  // Anything that is not a usable list of paths reads back as empty, never as a throw.
  for (const junk of [undefined, null, '', 'not json', '{}', '[1,2]', '[{"label":"no path"}]']) {
    assert.deepEqual(parseList(junk), [], `parseList(${JSON.stringify(junk)}) should be empty`);
  }
  // Duplicate paths from a corrupted write collapse to one row.
  assert.equal(parseList('[{"path":"a"},{"path":"a"}]').length, 1);
});

test('bookmark groups are a name on each bookmark and vanish when emptied', () => {
  let list = parseList(JSON.stringify([{ path: 'a' }, { path: 'b' }, { path: 'c' }, { path: 'd', group: 7 }]));
  assert.equal(list[3].group, undefined, 'a non-string group is dropped');
  list = setBookmarkGroup(list, 'b', '  GitHub org ');
  list = setBookmarkGroup(list, 'd', 'GitHub org');
  list = setBookmarkGroup(list, 'c', 'Printer');
  // Survives storage, ungrouped first, then groups in first-appearance order.
  list = parseList(JSON.stringify(list));
  assert.deepEqual(groupBookmarks(list).map((g) => [g.name, g.entries.map((e) => e.path)]),
    [['', ['a']], ['GitHub org', ['b', 'd']], ['Printer', ['c']]]);
  // Rename merges onto an existing name; renaming to '' ungroups.
  assert.deepEqual(groupBookmarks(renameBookmarkGroup(list, 'Printer', 'GitHub org')).map((g) => g.name), ['', 'GitHub org']);
  assert.deepEqual(groupBookmarks(renameBookmarkGroup(list, 'GitHub org', '')).map((g) => g.entries.length), [3, 1]);
  // Removing the last member removes the group, and the ungrouped entry loses the key entirely.
  list = setBookmarkGroup(list, 'c', '');
  assert.ok(!('group' in list[2]));
  assert.deepEqual(groupBookmarks(list).map((g) => g.name), ['', 'GitHub org']);
  // A created-but-empty group is listed last; one that already has members isn't doubled.
  assert.deepEqual(groupBookmarks(list, ['Printer', 'GitHub org', ' ', 7]).map((g) => [g.name, g.entries.length]),
    [['', 2], ['GitHub org', 2], ['Printer', 0]]);
});

test('one document can carry several bookmarks, each edited on its own', () => {
  let list = parseList(JSON.stringify([{ path: 'a', group: 'G' }, { path: 'b' }]));
  list = duplicateBookmark(list, 'a', undefined, 1);          // same group, right after
  list = duplicateBookmark(list, 'a', 'H', 2);                // copy into another group
  list = duplicateBookmark(list, 'a', '', 3);                 // copy out of any group
  assert.deepEqual(list.map(keyOf), ['a', 'a#4', 'a#3', 'a#2', 'b'], 'each copy lands right after the original, with a unique key');
  // Survives storage; the original keeps no key, so old saved lists need no migration.
  list = parseList(JSON.stringify(list));
  assert.ok(!('key' in list[0]));
  assert.deepEqual(groupBookmarks(list).map((g) => [g.name, g.entries.length]), [['', 2], ['G', 2], ['H', 1]]);
  // Rename, regroup and remove touch only the one copy.
  const copy = list.find((e) => e.group === 'H');
  list = renameBookmark(list, keyOf(copy), 'Other name');
  assert.deepEqual(list.filter((e) => e.label === 'Other name').length, 1);
  list = setBookmarkGroup(list, keyOf(copy), 'G');
  assert.deepEqual(groupBookmarks(list).map((g) => [g.name, g.entries.length]), [['', 2], ['G', 3]]);
  list = removeBookmark(list, keyOf(copy));
  assert.equal(list.filter((e) => e.path === 'a').length, 3);
  assert.ok(isBookmarked(list, 'a'));
  assert.equal(duplicateBookmark(list, 'nope'), list, 'an unknown key is a no-op');
});

test('dragging a group header moves the whole group up or down', () => {
  const list = ['A', 'B', 'C'].flatMap((g) => [{ path: g + '1', group: g }, { path: 'x' + g }, { path: g + '2', group: g }]);
  const order = (l) => groupBookmarks(l).slice(1).map((g) => g.name + g.entries.map((e) => e.path.slice(1)).join(''));
  assert.deepEqual(order(moveBookmarkGroup(list, 'C', 'A')), ['C12', 'A12', 'B12']);
  assert.deepEqual(order(moveBookmarkGroup(list, 'A', 'B')), ['B12', 'A12', 'C12']);
  assert.deepEqual(order(moveBookmarkGroup(list, 'A', 'C')), ['B12', 'C12', 'A12']);
  assert.equal(moveBookmarkGroup(list, 'A', 'nope'), list, 'an unknown or empty target is a no-op');
  assert.equal(moveBookmarkGroup(list, 'A', 'A'), list);
});

test('a bookmarks file round-trips and merges without clobbering what is already here', () => {
  const there = parseList(JSON.stringify([{ path: 'a', label: 'A' }, { path: 'b', group: 'Docs' }]));
  const file = exportPins(there, ['Later']);
  const here = parseList(JSON.stringify([{ path: 'a', label: 'mine' }]));
  const r = importPins(here, ['Local'], file);
  assert.equal(r.added, 1);
  assert.deepEqual(r.bookmarks.map((e) => [e.path, e.label, e.group]), [['a', 'mine', undefined], ['b', 'b', 'Docs']]);
  assert.deepEqual(r.groups, ['Local', 'Later']);
  // Anything that is not our file is refused rather than half-imported.
  for (const junk of ['', 'nope', '[]', '{"bookmarks":[]}', '{"format":"project-hub-bookmarks"}']) {
    assert.equal(importPins(here, [], junk), null, junk);
  }
});

test('recents are newest-first, deduplicated by path, and capped', () => {
  let recent = [];
  for (const name of ['one', 'two', 'three']) recent = pushRecent(recent, 'Docs/' + name, name);
  assert.deepEqual(recent.map((e) => e.label), ['three', 'two', 'one']);

  // Reopening a document moves it to the top rather than adding a second row.
  recent = pushRecent(recent, 'Docs/one', 'one');
  assert.deepEqual(recent.map((e) => e.label), ['one', 'three', 'two']);
  assert.equal(recent.length, 3);

  for (let i = 0; i < RECENT_MAX + 12; i++) recent = pushRecent(recent, 'Docs/f' + i, 'f' + i);
  assert.equal(recent.length, RECENT_MAX);
  assert.equal(recent[0].path, 'Docs/f' + (RECENT_MAX + 11));
  assert.ok(!recent.some((e) => e.path === 'Docs/one'), 'the cap must actually drop the tail');
});

test('a bookmark whose file is gone survives the scan as unresolved, with one relink offer', () => {
  const list = parseList(JSON.stringify([
    { path: 'Docs/here.md', label: 'here' },
    { path: 'Docs/moved.md', label: 'moved' },
    { path: 'Docs/deleted.md', label: 'deleted' },
  ]));
  const present = new Set(['Docs/here.md', 'Docs/sub/moved.md']);
  const suggest = (p) => (p === 'Docs/moved.md' ? 'Docs/sub/moved.md' : '');
  const marked = resolveBookmarks(list, (p) => present.has(p), suggest);

  assert.equal(marked.length, 3, 'a missing file must never silently drop its bookmark');
  assert.deepEqual(marked.map((e) => e.unresolved), [false, true, true]);
  // A suggestion is offered, never applied: the stored path is untouched.
  assert.equal(marked[1].suggestion, 'Docs/sub/moved.md');
  assert.equal(marked[1].path, 'Docs/moved.md');
  assert.equal(marked[2].suggestion, '', 'no candidate means no relink offer');

  // Recovery: the file comes back and the entry resolves again with no user action.
  present.add('Docs/deleted.md');
  assert.equal(resolveBookmarks(list, (p) => present.has(p))[2].unresolved, false);
});

test('the sidebar keeps bookmarks and recents wired, and stores paths only', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.ok(html.includes('<div id="pins">'), 'the sidebar has no pins host');
  // Each list is its own activity-bar view; a first visit still lands on the Explorer.
  for (const view of ['explorer', 'bookmarks', 'recent', 'web', 'settings']) {
    assert.ok(html.includes(`data-view="${view}"`), `the activity bar has no ${view} button`);
  }
  assert.ok(html.includes("let sideView = 'explorer';"), 'the sidebar must default to the Explorer view');
  for (const call of ['recordRecent(', 'togglePin(', 'renderPins()', 'bookmarkBtn(', 'pinContext(', 'setSideView(']) {
    assert.ok(html.includes(call), `index.html never calls ${call}`);
  }
  // Only the two path lists are persisted; nothing writes document text to storage.
  const written = [...html.matchAll(/localStorage\.setItem\(([^,]+),/g)].map((m) => m[1].trim());
  for (const key of written) {
    assert.ok(['BOOKMARKS_KEY', 'RECENT_KEY', "'hub.rail'", "'hub.theme'", "'hub.design'", "'hub.sbw'", "'hub.collapsed'", "'hub.folderview'", "'hub.reader'", "'hub.side'", "'hub.websrc'", "'hub.links'", "'hub.doctabs'", "'hub.favsource'", "'hub.zoom'", "'hub.bmgroups'", "'hub.rootorder'", "'hub.dots'", "'hub.landing'", 'settingsKey'].includes(key),
      `unexpected localStorage key ${key}`);
  }
  // Settings → Backup has to carry every preference. A key the page writes is either
  // exported or deliberately not (a one-time marker); a new one must pick a side.
  const notExported = ['hub.design'];
  for (const name of written.filter((k) => k.startsWith("'")).map((k) => k.slice(1, -1))) {
    assert.ok(SETTINGS_KEYS.includes(name) || notExported.includes(name),
      `${name} is written to localStorage but is not in SETTINGS_KEYS, so Settings → Backup would not export it`);
  }
  for (const id of ['settings-export', 'settings-import', 'settings-file']) assert.ok(html.includes(`id="${id}"`), `Settings has no #${id}`);
});

// ── folder list view (P7-09) ───────────────────────────────────────────────
// Modified times are fetched per folder instead of riding on every scanned node, so the
// thing worth pinning is that the fetch stays cheap: immediate children only, names not
// ids, no recursion, and no file contents read.

test('folderStamps reads one folder, by name, without recursing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-stat-test-'));
  try {
    fs.writeFileSync(path.join(root, 'a.md'), 'a');
    fs.writeFileSync(path.join(root, 'b with space.md'), 'b');
    fs.mkdirSync(path.join(root, 'sub'));
    fs.writeFileSync(path.join(root, 'sub', 'deep.md'), 'deep');

    const times = folderStamps(root);
    assert.deepEqual(Object.keys(times).sort(), ['a.md', 'b with space.md', 'sub']);
    assert.ok(!('deep.md' in times), 'a nested file must not appear — this never recurses');
    for (const [name, ms] of Object.entries(times)) {
      assert.equal(typeof ms, 'number', name);
      assert.ok(ms > 0 && ms <= Date.now() + 1000, `${name} has an implausible mtime`);
    }
    // Keys are bare names: repeating the folder prefix per row is the payload weight
    // this endpoint exists to avoid in the first place.
    assert.ok(!Object.keys(times).some((k) => k.includes('/')), 'keys must be names, not ids');

    // A path that is not a readable directory is null, which the endpoint turns into 404.
    assert.equal(folderStamps(path.join(root, 'does-not-exist')), null);
    assert.equal(folderStamps(path.join(root, 'a.md')), null, 'a file is not a folder listing');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the stat endpoint resolves through resolveId and the list view is wired', () => {
  const server = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const handler = /if \(url\.pathname === '\/api\/stat'\) \{[\s\S]*?\n  \}/.exec(server)?.[0] || '';
  assert.ok(handler, '/api/stat handler not found');
  // Same gate every other path-addressed endpoint uses; without it this reads any folder.
  assert.ok(handler.includes('resolveId.real('), '/api/stat must resolve through resolveId, links followed (P9-52)');
  assert.ok(handler.includes("403"), '/api/stat must refuse paths outside the roots');

  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const call of ['folderList(', 'folderTimesFor(', 'setFolderMode(', 'fmtAgo(']) {
    assert.ok(ui.includes(call), `index.html never calls ${call}`);
  }
  // A scan landing must drop cached timestamps, or the list shows times from a stale scan.
  assert.ok(/folderTimesGen\+\+; folderTimes\.clear\(\)/.test(ui),
    'a new scan must invalidate the folder timestamp cache');
});

// ── reader tools (P7-12) ───────────────────────────────────────────────────
test('the source toggle asks for raw explicitly, and every reader tool is wired', () => {
  const server = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const handler = /if \(url\.pathname === '\/api\/file'\) \{[\s\S]*?\n  \}/.exec(server)?.[0] || '';
  assert.ok(handler, '/api/file handler not found');
  // The 2026-09-08 note said a view-source toggle belongs behind ?raw=1 rather than in
  // every reply -- 44% of the bytes of a large README. Keep it that way.
  assert.ok(handler.includes("get('raw') === '1'"), 'source view must be opt-in per request');
  assert.ok(!/raw:\s*text/.test(handler), 'raw text must never ride along with the rendered reply');
  // A non-markdown file has no rendered form, so it is source whether or not raw is asked.
  assert.match(handler, /raw'\) === '1' \|\| !\/\\.md\$\/i\.test\(abs\)/);

  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const call of ['buildOutline(', 'addCopyButtons(', 'cycleReader(', 'window.print()']) {
    assert.ok(ui.includes(call), `index.html never calls ${call}`);
  }
  assert.ok(ui.includes("'&raw=1'"), 'the client never requests raw source');
  // The measure is on the children of .md, not on .md itself, so the panel chrome stays
  // full width. Wide children are held to the measure and scroll inside it -- they have
  // their own overflow-x already, so nothing is ever clipped.
  assert.ok(ui.includes('.md>*{max-width:var(--read-width,none)}'), 'reading width must apply to children of .md');
  const END = String.fromCharCode(10) + '}';
  const printCss = ui.slice(ui.indexOf('@media print{'), ui.indexOf(END, ui.indexOf('@media print{')));
  assert.ok(printCss.startsWith('@media print{'), 'no print stylesheet');
  // Everything hidden here is chrome whose only job is getting you to the document.
  for (const hidden of ['aside', 'header', '.ph', '.outline', '.copycode']) {
    assert.ok(printCss.includes(hidden), `print stylesheet never mentions ${hidden}`);
  }
  assert.ok(printCss.includes('.md>*{max-width:none}'), 'print must drop the reading measure');
});

// ── scan status detail (P7-16) ─────────────────────────────────────────────
// The point of this item was that "19 read errors" behind a green `ready` is not
// actionable. Pin the two halves that make it actionable: the server records which path
// failed and why, and the UI stops describing the index as "only docs and config".

test('read errors are recorded with a path and a reason, bounded and paths-only', () => {
  const server = serverSource();
  const note = /function noteReadError\([\s\S]*?\n\}/.exec(server)?.[0] || '';
  assert.ok(note, 'noteReadError not found');
  assert.ok(note.includes('readErrorLog.delete(file)') && note.includes('readErrorLog.set(file'),
    'a repeat failure on one path must move it, not add a second entry');
  assert.ok(/readErrorLog\.size > READ_ERROR_MAX/.test(note), 'the log must be bounded');
  // Paths and an errno only. A read error means a file could not be read; storing any of
  // its content here would be both useless and a leak.
  assert.ok(!/(text|content|buf|head)\b/.test(note), 'noteReadError must not capture file content');

  // Both counting sites now record the path; neither may go back to a bare increment.
  const bumps = [...server.matchAll(/(?<![.\w])readErrors\+\+/g)];
  assert.equal(bumps.length, 1, 'readErrors++ should live only inside noteReadError');
  assert.ok(server.includes('readErrorPaths:'), '/api/health must expose the failing paths');
  assert.ok(/readErrorPaths:[^\n]*rel\(file\)/.test(server), 'paths must be relative ids, not absolute');
});

test('the UI explains what is indexed instead of understating it', () => {
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  // The old wording predated PDF, HTML-report and image support and was simply wrong.
  assert.ok(!ui.includes('only docs and config'), 'the understated indexing text is back');
  assert.ok(ui.includes('showStatusPanel('), 'the status detail panel is not wired');
  assert.ok(ui.includes("activate($('#live')"), 'the scan status must be clickable');
  // The panel has to name the things the roadmap called invisible.
  for (const shown of ['Last successful scan', 'Where the time went', 'Read errors', 'What gets indexed']) {
    assert.ok(ui.includes(shown), `status panel is missing the "${shown}" section`);
  }
  // Its file-type list must actually match the scanner's, or it is a new lie for an old one.
  const kinds = DOC_FILE.source.toLowerCase();
  for (const ext of ['pdf', 'svg', 'webp', 'toml', 'csv']) {
    assert.ok(kinds.includes(ext), `DOC_FILE no longer indexes ${ext}`);
    assert.ok(ui.includes(ext), `the status panel does not mention ${ext}`);
  }
});

// ── image browsing (P7-13) ─────────────────────────────────────────────────
// The scale risk here is a folder of two thousand photos. Pin that thumbnails stay lazy
// and that the viewer's controls exist; the numbers themselves are a browser measurement.
test('image thumbnails are lazy and the viewer has its controls', () => {
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  const thumb = /if \(c\.kind === 'image'\) \{[\s\S]*?\n    \}/.exec(ui)?.[0] || '';
  assert.ok(thumb, 'image cards never build a thumbnail');
  // Native lazy loading is the entire mechanism -- no observer to write or get wrong.
  assert.ok(thumb.includes("thumb.loading = 'lazy'"), 'thumbnails must not load eagerly');
  assert.ok(thumb.includes("decoding = 'async'"), 'thumbnails must decode off the main thread');
  assert.ok(thumb.includes('thumb.onerror'), 'a broken image must remove itself, not leave a gap');

  for (const bit of ['imageSiblings(', 'ZOOM_STEPS', 'naturalWidth', "el('div', 'imgwrap'"]) {
    assert.ok(ui.includes(bit), `the image viewer is missing ${bit}`);
  }
  // Zoom is session state shared across images: flipping through a folder at 100% must
  // stay at 100%. If this becomes a localStorage key, the allowlist test will catch it.
  assert.ok(/let imgZoom = null;/.test(ui), 'zoom must default to fit');

  // Arrow keys belong to the tree and the search box first; the viewer only gets them
  // when neither has focus and an image is actually open.
  const keys = /if \(e\.key !== 'ArrowLeft' && e\.key !== 'ArrowRight'\) return;[\s\S]*?\n\}\);/.exec(ui)?.[0] || '';
  assert.ok(keys, 'no arrow-key navigation for images');
  assert.ok(keys.includes("closest('#tree')"), 'arrow keys must not be stolen from the tree');
  assert.ok(keys.includes('INPUT|TEXTAREA|SELECT'), 'arrow keys must not be stolen from a text field');
  assert.ok(keys.includes('e.altKey'), 'Alt+arrow is Back/Forward and must still work');
});

test('copy paths use the configured base, home and cross-drive ids', () => {
  assert.equal(absolutePath('Projects/Demo/a #1.md', 'E:/Work', 'C:/Users/demo'), 'E:/Work/Projects/Demo/a #1.md');
  assert.equal(absolutePath('~/Pictures/photo.png', 'E:/Work', 'C:/Users/demo'), 'C:/Users/demo/Pictures/photo.png');
  assert.equal(absolutePath('F:/Reports/a.md', 'E:/Work'), 'F:/Reports/a.md');
  assert.equal(absolutePath('../Docs/a.md', '/work/projects'), '/work/Docs/a.md');
  assert.equal(absolutePath('@projects', 'E:/Work'), '');
});

test('vscode://file links resolve to an absolute path the hub can look up', () => {
  assert.equal(vscodeFilePath('vscode://file/D:/Work/Docs/diagram.html'), 'D:/Work/Docs/diagram.html');
  assert.equal(vscodeFilePath('vscode://file/D:/Work/a%20b.md:12:3'), 'D:/Work/a b.md');
  assert.equal(vscodeFilePath('vscode://file/home/you/x.md'), '/home/you/x.md');
  assert.equal(vscodeFilePath('vscode://file/D:/Work/Docs'), 'D:/Work/Docs');
  assert.equal(vscodeFilePath('https://x.dev'), '');
  assert.match(sanitizeHtml('<a href="vscode://file/D:/Work/x.html">'), /href="vscode:/);
  assert.doesNotMatch(sanitizeHtml('<a href="vscode://some.extension/run?x=1">'), /href/);
});

// A module script that declares a name it also imports fails to load at all, and the page
// sits on its loading state with one console line to say why. node --check cannot see it
// without the imports, so compare the two lists directly.
test('index.html declares nothing it also imports', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  const script = /<script type="module"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1];
  const imported = [...script.matchAll(/^import \{([^}]*)\} from/gm)]
    .flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean));
  const declared = new Set([...script.matchAll(/^(?:async\s+)?(?:function\s+(\w+)|(?:const|let|class)\s+(\w+))/gm)].map((m) => m[1] || m[2]));
  const clashes = imported.filter((name) => declared.has(name));
  assert.deepEqual(clashes, [], `declared and imported: ${clashes.join(', ')}`);
});

// Both are opt-in: a new viewer's links open in a browser tab, and Favorites is the hub's own
// list. Each turns on only when its exact stored value says so, so a missing, corrupt or
// older value lands on the default.
test('hub tabs and favorites sync are off unless a viewer turns them on; document tabs are on', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.ok(html.includes('const prefs = { hubTabs: false, favSync: false, docTabs: true };'), 'website tabs and sync default off, document tabs on');
  assert.ok(html.includes("prefs.docTabs = localStorage.getItem('hub.doctabs') !== 'off';"), 'document tabs must need an explicit opt-out');
  assert.ok(html.includes("prefs.hubTabs = localStorage.getItem('hub.links') === 'hub';"), 'hub tabs must need an explicit opt-in');
  assert.ok(html.includes("prefs.favSync = localStorage.getItem('hub.favsource') === 'sync';"), 'favorites sync must need an explicit opt-in');
  assert.ok(!/id="set-links"[^>]*\bchecked\b/.test(html) && !/id="set-favsync"[^>]*\bchecked\b/.test(html), 'neither switch starts checked in the markup');
});

// ── content search (P9-04) ─────────────────────────────────────────────────
// A fixed in-memory "filesystem" so the caps, the reuse and the ranking are exact.
test('the content index honours both caps, reuses unchanged files and counts what it left out', async () => {
  const files = { '/w/a.md': 'Alpha beta. ALPHA again, alpha.', '/w/b.txt': 'nothing here', '/w/long.md': 'x'.repeat(50) + ' alpha', '/w/gone.md': null };
  const reads = [];
  const read = (abs, bytes) => { reads.push(abs); return files[abs] == null ? null : files[abs].slice(0, bytes); };
  const docs = [
    { id: 'a.md', abs: '/w/a.md', size: 32, mtime: 1 },
    { id: 'b.txt', abs: '/w/b.txt', size: 12, mtime: 1 },
    { id: 'long.md', abs: '/w/long.md', size: 56, mtime: 1 },
    { id: 'gone.md', abs: '/w/gone.md', size: 5, mtime: 1 },
    { id: 'empty.md', abs: '/w/empty.md', size: 0, mtime: 1 },
  ];
  const caps = { perFile: 40, total: 90 };
  const index = await buildContentIndex(docs, new Map(), read, caps);
  assert.deepEqual([...index.entries.keys()], ['a.md', 'b.txt', 'long.md']);
  assert.equal(index.entries.get('long.md').text.length, 40, 'a long file is clipped to the per-file cap');
  assert.equal(index.clipped, 1);
  assert.equal(index.unread, 1, 'an unreadable file is counted, not fatal');
  assert.equal(index.bytes, 32 + 12 + 40);
  assert.ok(!reads.includes('/w/empty.md'), 'an empty file is never opened');

  // The total budget: a fourth file that would cross it is left out and counted.
  const over = await buildContentIndex([...docs.slice(0, 3), { id: 'c.md', abs: '/w/a.md', size: 32, mtime: 1 }], new Map(), read, caps);
  assert.equal(over.skipped, 1);
  assert.ok(!over.entries.has('c.md'));

  // A rebuild reads only what moved: same size and mtime reuses the text.
  reads.length = 0;
  const again = await buildContentIndex([{ ...docs[0] }, { ...docs[1], mtime: 2 }], index.entries, read, caps);
  assert.deepEqual(reads, ['/w/b.txt']);
  assert.equal(again.entries.get('a.md').text, index.entries.get('a.md').text);
});

test('content search is a case-insensitive literal match ranked by occurrences, with a snippet', () => {
  const entries = new Map([
    ['one.md', { text: 'An alpha here.' }],
    ['three.md', { text: 'alpha ALPHA Alpha' }],
    ['regex.md', { text: 'costs $5 (a.b) today' }],
    ['far.md', { text: 'y'.repeat(200) + ' alpha ' + 'z'.repeat(200) }],
  ]);
  const { hits, total } = searchContent({ entries }, 'Alpha');
  assert.equal(total, 3);
  assert.deepEqual(hits.map((h) => [h.id, h.count]), [['three.md', 3], ['far.md', 1], ['one.md', 1]]);
  assert.equal(hits.find((h) => h.id === 'one.md').snippet, 'An alpha here.');
  const far = hits.find((h) => h.id === 'far.md').snippet;
  assert.ok(far.startsWith('…') && far.endsWith('…') && far.includes('alpha') && far.length < 140, 'the snippet is a window, not the file');
  // Regex metacharacters are literal text, and a one-character query searches nothing.
  assert.deepEqual(searchContent({ entries }, '(a.b)').hits.map((h) => h.id), ['regex.md']);
  assert.equal(searchContent({ entries }, '.*').total, 0);
  assert.equal(searchContent({ entries }, 'a').total, 0);
  assert.equal(searchContent({ entries }, 'alpha', 1).hits.length, 1, 'the limit caps the list but not the total');

  // Texts are held as UTF-8 bytes in latin1 (one heap byte each). ASCII letters fold, other
  // bytes match exactly, and the snippet comes back decoded with no half-characters.
  const utf = new Map([['cafe.md', { text: Buffer.from('Le Café — résumé ', 'utf8').toString('latin1') + 'x'.repeat(100) + '日本' }]]);
  assert.equal(searchContent({ entries: utf }, 'CAFé').hits[0]?.snippet, 'Le Café — résumé ' + 'x'.repeat(46) + '…', 'the window is 60 bytes either side');
  assert.equal(searchContent({ entries: utf }, 'café — rés').total, 1);
  assert.equal(searchContent({ entries: utf }, 'CAFÉ').total, 0, 'non-ASCII letters match exactly');
  assert.ok(!searchContent({ entries: utf }, 'xxxx').hits[0].snippet.includes('�'), 'a window edge must not leave a broken character');
  assert.equal(CONTENT_FILE.test('notes.TXT') && CONTENT_FILE.test('a.md') && !CONTENT_FILE.test('a.json') && !CONTENT_FILE.test('a.pdf'), true);
});

test('content search is opt-in, never runs in a scan, and only indexes what resolveId admits', () => {
  const server = serverSource();
  assert.ok(/contentDocs = flat\.filter\([^\n]*resolveId\(n\.id\)/.test(server), 'the content index must be gated by resolveId');
  const scanFn = /async function scan\(fresh = false[^)]*\) \{[\s\S]*?\n\}/.exec(server)[0];
  assert.ok(!scanFn.includes('buildContentIndex('), 'a scan must never read documents for content search');
  const handler = /if \(url\.pathname === '\/api\/content'\) \{[\s\S]*?\n  \}/.exec(server)?.[0] || '';
  assert.ok(handler.includes('contentIndexNow()'), '/api/content must build the index lazily');

  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.ok(ui.includes("searchContent:false,"), 'the toggle must start off');
  assert.ok(ui.includes("if (!wasSearching) { S.searchRoot = ''; S.searchType = ''; S.searchContent = false; }"), 'a fresh query must start with content search off');
  assert.ok(/function reindex\(data\) \{[^}]*contentSearches\.clear\(\)/.test(ui), 'a new scan must drop cached content answers');
  // viewSearch lowercases its `q`; the server matches non-ASCII bytes exactly, so the query
  // has to reach it as typed or "Émile" can never be found.
  assert.ok(ui.includes('searchContents(contents, asTyped,') && !ui.includes('searchContents(contents, q,'), 'content search must send the query as typed');
  assert.ok(ui.includes('aria-controls="search-results content-results"'), 'the combobox must own the content results');
});

test('resolveId serves roots and walked runtime paths, never runtime session state (P9-50)', () => {
  // Real absolute paths for this platform; a hardcoded drive letter is relative on Linux CI.
  const abs = (...p) => path.resolve(os.tmpdir(), ...p).replace(/\\/g, '/');
  const home = abs('you');
  const work = abs('Work');
  const runtimes = [
    { dir: `${home}/.claude`, dirs: ['skills', 'agents'], files: ['settings.json'] },
    { dir: `${home}/.gemini/antigravity-cli`, dirs: ['builtin/skills'], files: [] },
  ];
  const serve = runtimeServePaths(runtimes);
  const resolveId = createResolveId({ serveDirs: [work, ...serve.dirs], serveExact: serve.exact, base: work, home });
  assert.equal(resolveId('Example_Workspace/README.md'), `${work}/Example_Workspace/README.md`);
  assert.equal(resolveId('~/.claude/skills/x/SKILL.md'), `${home}/.claude/skills/x/SKILL.md`);
  assert.equal(resolveId('~/.claude/settings.json'), `${home}/.claude/settings.json`);
  assert.equal(resolveId('~/.claude'), `${home}/.claude`, 'the runtime folder itself stays openable');
  assert.equal(resolveId('~/.gemini/antigravity-cli/builtin/skills/a.md'), `${home}/.gemini/antigravity-cli/builtin/skills/a.md`);
  for (const id of ['~/.claude/projects/p/session.jsonl', '~/.claude/settings.json.bak', '~/.claude/skillsx/a.md',
    '~/.gemini/antigravity-cli/brain/b.md', '~/.codex/sessions/s.jsonl', '../outside.md', abs('Elsewhere', 'a.md')]) {
    assert.equal(resolveId(id), null, `${id} must be refused`);
  }
  assert.equal(resolveId('Example_Workspace/keys/token.txt'), null, 'SECRET_DIRS');
  assert.equal(resolveId('Example_Workspace/certs/a.md'), null, 'SECRET_DIRS');
  assert.equal(resolveId('Example_Workspace/id.pem'), null, 'CREDENTIAL_FILE');
});

test('markdown link and image targets cannot break out of their attribute or run script (P9-51)', () => {
  const link = md2html('[x](a" onmouseover="alert(1))');
  // The payload survives only as text inside the one quoted value; the tag has no other attribute.
  assert.ok(link.includes('<a href="a&quot; onmouseover=&quot;alert(1" data-md-link>x</a>'), link);
  const img = md2html('![a" onerror="x](b.png)');
  assert.ok(img.includes('<img src="b.png" alt="a&quot; onerror=&quot;x">'), img);
  for (const bad of ['[x](javascript:alert(1))', '[x](JavaScript:alert(1))', '[x](java\tscript:alert(1))',
    '[x](java\nscript:alert(1))', '![i](data:text/html,x)', '[x](vbscript:x)']) {
    const html = md2html(bad);
    assert.ok(!/href=|src=/.test(html), `${JSON.stringify(bad)} kept its target: ${html}`);
  }
  assert.ok(md2html('[ok](./b.md)').includes('<a href="./b.md" data-md-link>ok</a>'));
  assert.ok(md2html('[s](https://x.y/?a=1&b=2)').includes('href="https://x.y/?a=1&amp;b=2"'));
  assert.ok(md2html('![d](./d.svg)').includes('<img src="./d.svg" alt="d">'));
  assert.ok(md2html('| a | <https://x.y/?a=1&b=2> |').includes('<a href="https://x.y/?a=1&amp;b=2" data-md-link>https://x.y/?a=1&amp;b=2</a>'));
  assert.ok(!md2html('<javascript:alert(1)>').includes('<a'));
});

test('resolveId.real follows junctions and refuses ones that leave the roots (P9-52)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-real-'));
  const work = fs.realpathSync.native(tmp).replace(/\\/g, '/');
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  try {
    for (const d of ['root/inside', 'outside', 'real-root', 'root/inside/keys']) fs.mkdirSync(path.join(work, d), { recursive: true });
    fs.writeFileSync(path.join(work, 'root/inside/a.md'), 'a');
    fs.writeFileSync(path.join(work, 'outside/secret.md'), 's');
    fs.writeFileSync(path.join(work, 'real-root/b.md'), 'b');
    fs.writeFileSync(path.join(work, 'root/inside/keys/k.md'), 'k');
    fs.symlinkSync(path.join(work, 'outside'), path.join(work, 'root/escape'), kind);
    fs.symlinkSync(path.join(work, 'root/inside'), path.join(work, 'root/alias'), kind);
    fs.symlinkSync(path.join(work, 'root/inside/keys'), path.join(work, 'root/plain'), kind);
    fs.symlinkSync(path.join(work, 'real-root'), path.join(work, 'linked-root'), kind);
    const resolveId = createResolveId({ serveDirs: [`${work}/root`, `${work}/linked-root`], base: work, home: work });
    assert.equal(resolveId('root/escape/secret.md'), `${work}/root/escape/secret.md`, 'the name alone looks fine');
    assert.equal(resolveId.real('root/escape/secret.md'), null, 'a junction out of the roots is refused');
    assert.equal(resolveId.real('root/alias/a.md'), `${work}/root/inside/a.md`, 'a junction within the roots is followed');
    assert.equal(resolveId.real('root/plain/k.md'), null, 'the deny-list applies to the target');
    assert.equal(resolveId.real('linked-root/b.md'), `${work}/real-root/b.md`, 'a root that is itself a junction still works');
    assert.equal(resolveId.real('root/missing.md'), `${work}/root/missing.md`, 'a missing file is left for the caller to 404');
    assert.equal(resolveId.real('outside/secret.md'), null);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
});

test('linked skills are read as folders, and dangling or folder links elsewhere are left out (P9-07)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-links-'));
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  try {
    const shared = path.join(root, 'shared', 'linked-skill');
    fs.mkdirSync(shared, { recursive: true });
    fs.writeFileSync(path.join(shared, 'SKILL.md'), '---\nname: linked-skill\ndescription: Lives in the shared pile.\n---\n# Linked\n');
    const skills = path.join(root, 'runtime', 'skills');
    fs.mkdirSync(skills, { recursive: true });
    fs.symlinkSync(shared, path.join(skills, 'linked-skill'), kind);
    fs.mkdirSync(path.join(root, 'gone'));
    fs.symlinkSync(path.join(root, 'gone'), path.join(skills, 'dangling'), kind);
    fs.rmdirSync(path.join(root, 'gone'));
    const docs = path.join(root, 'docs');
    fs.mkdirSync(docs);
    fs.writeFileSync(path.join(docs, 'README.md'), '# Docs');
    fs.symlinkSync(path.join(root, 'shared'), path.join(docs, 'loop'), kind);

    const { flat } = scanTree({
      projects: [], sharedRoots: [{ name: 'Docs', dir: docs.split(path.sep).join('/') }],
      userRuntimes: [{ name: 'Test', dir: path.join(root, 'runtime').split(path.sep).join('/'), dirs: ['skills'], files: [] }],
    });
    const skill = flat.find((n) => n.name === 'linked-skill');
    assert.ok(skill, 'the linked skill is listed');
    assert.ok(skill.doc?.endsWith('linked-skill/SKILL.md'), `doc points into the folder: ${skill.doc}`);
    assert.equal(skill.desc, 'Lives in the shared pile.');
    assert.ok(!flat.some((n) => n.name === 'dangling'), 'a dangling link is left out');
    assert.ok(!flat.some((n) => n.name === 'loop'), 'a folder link outside a bucket is not walked or shown as a file');
    assert.ok(flat.some((n) => n.name === 'README.md'), 'the rest of the root still scans');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a cached git result is reused only while the repo and its working tree are untouched (P9-08)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gitsig-'));
  try {
    const repo = path.join(root, 'Repo');
    fs.mkdirSync(path.join(repo, '.git', 'refs', 'heads'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main');
    fs.writeFileSync(path.join(repo, '.git', 'index'), 'v1');
    assert.equal(gitSignature(root), null, 'not a repo');
    const sig = gitSignature(repo);
    assert.ok(sig);
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(repo, '.git', 'index'), later, later);
    assert.notEqual(gitSignature(repo), sig, 'staging or committing moves the signature');

    const abs = repo.split(path.sep).join('/');
    const now = Date.now();
    const hit = { at: now, sig: 'a', val: {} };
    const ok = (over) => gitHitValid(hit, { sig: 'a', abs, touched: [], now, ...over });
    assert.equal(ok({}), true, 'nothing moved: reuse');
    assert.equal(ok({ sig: 'b' }), false, 'git state moved');
    assert.equal(ok({ sig: null }), false, 'no signature (worktree, submodule): never reuse');
    assert.equal(ok({ touched: [(abs + '/src/a.md').toLowerCase()] }), false, 'a working-tree edit');
    assert.equal(ok({ touched: [(abs + 'Other/a.md').toLowerCase()] }), true, 'a sibling folder sharing the prefix');
    assert.equal(ok({ touched: true }), false, 'unknown changes');
    assert.equal(ok({ now: now + 11 * 60_000 }), false, 'the relative commit time would be stale');
    assert.equal(gitHitValid(undefined, { sig: 'a', abs, touched: [], now }), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// P9-12: pass/fail comes from the runner's markers in a log's tail, not its last line.
test('a routine log reads as ok, failed or unknown', () => {
  const ok = '[08:02:22] [INFO] Claude exited with code 0.\n[08:02:25] [DONE] PR opened: x\n[08:02:28] [INFO] email: sent\n[08:02:28] [INFO] feedback: saved 1 new lesson(s)\n';
  assert.equal(routineStatus(ok), 'ok');
  assert.equal(routineStatus('[05:45:02] [INFO] exit code: 0\n[05:45:02] [INFO] completed cleanly.\n'), 'ok');
  assert.equal(routineStatus('[09:00:03] [INFO] completed with 2 warning line(s).\n'), 'ok');
  assert.equal(routineStatus('[08:02:22] [INFO] Claude exited with code 1.\n[08:02:24] [ERROR] Claude exited with code 1 after 1 attempt(s)\n[08:02:27] [INFO] email: sent\n'), 'failed');
  // An [ERROR] quoted inside model output or a tool line is not the runner's own.
  assert.equal(routineStatus('[10:00:00] [claude] grep found "[10:00:00] [ERROR] x"\n[10:00:01] [DONE] ok\n'), 'ok');
  assert.equal(routineStatus('[14:24:15] [INFO] Cleanup requested.\n[14:24:15] [INFO] No worktree; nothing to remove.\n'), 'unknown');
  assert.equal(routineStatus('[08:00:00] [INFO] exit code: 10\n'), 'unknown');
  assert.equal(routineStatus(''), 'unknown');
  assert.equal(routineStatus(null), 'unknown');
});

// P9-10: the changed-files list and the one-file diff behind "uncommitted".
test('git status -z parses into changed files, renames included, capped', () => {
  const out = ' M src/a b.md\0?? notes/new.md\0R  docs/new.md\0docs/old.md\0D  gone.txt\0UU both.md\0';
  const { files, total } = parseStatusZ(out);
  assert.equal(total, 5);
  assert.deepEqual(files, [
    { code: ' M', path: 'src/a b.md' },
    { code: '??', path: 'notes/new.md' },
    { code: 'R ', path: 'docs/new.md', from: 'docs/old.md' },
    { code: 'D ', path: 'gone.txt' },
    { code: 'UU', path: 'both.md' },
  ]);
  assert.deepEqual(parseStatusZ(''), { files: [], total: 0 });
  const many = Array.from({ length: 5 }, (_, i) => ` M f${i}.md`).join('\0') + '\0';
  assert.deepEqual(parseStatusZ(many, 2), { files: [{ code: ' M', path: 'f0.md' }, { code: ' M', path: 'f1.md' }], total: 5 });
});

test('the repo diff route is same-origin, serves only listed files, and applies the deny list', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const route = src.slice(src.indexOf("url.pathname === '/api/repo/changes'"), src.indexOf("url.pathname === '/api/open'"));
  assert.match(route, /if \(!sameOrigin\(req\)\) \{ res\.writeHead\(403\)/);
  assert.match(route, /const abs = resolveId\.real\(id\);/);
  assert.match(route, /const hit = changes\.files\.find\(\(f\) => f\.path === file\);\n\s+if \(!hit\) \{ res\.writeHead\(404\)/);
  assert.ok(route.includes("if (!resolveId.real(id.replace(/\\/$/, '') + '/' + file)) {\n        res.writeHead(403)"));
});

// P9-17: roadmap progress on repo cards.
test('roadmap progress counts done and open checkboxes outside code fences', () => {
  const md = [
    '# Roadmap', 'Markers: `- [ ]` open, `- [x]` done',
    '- [x] P1 · shipped', '- [X] P2 · shipped', '  - [ ] nested open', '* [ ] star bullet',
    '- [-] claimed by a run', '- [!] blocked', '- [ ]no space after is not an item',
    '```md', '- [ ] example inside a fence', '- [x] also an example', '```',
    '~~~', '- [ ] tilde fence', '~~~', '1. [ ] numbered lists are not counted',
  ].join('\r\n');
  assert.deepEqual(roadmapProgress(md), { open: 4, done: 2 });
  assert.equal(roadmapProgress('# No items\n\nJust prose.\n'), null);
  assert.equal(roadmapProgress(''), null);
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(ui, /tr\.append\(n, el\('span', 'm', r\.group\), br, st, roadmapBar\(r\.roadmap\), cm\);/);
  assert.match(ui, /\.trow>:nth-child\(n\+2\):nth-child\(-n\+5\)\{display:none\}/);
});

// P9-18: "Changed this week" on the landing page.
test('recent documents are the last 7 days, newest first, documents only, capped', () => {
  const now = Date.UTC(2026, 10, 6), day = 86_400_000;
  const node = (id, ago) => { const n = { id, name: id.split('/').pop() }; Object.defineProperty(n, 'mtime', { value: now - ago, enumerable: false }); return n; };
  const flat = [
    node('A/old.md', 8 * day), node('A/new.md', 1000), node('A/mid.pdf', 3 * day),
    node('A/app.js', 1000), node('A/secrets/k.md', 1000), node('A/page.html', 2 * day),
    node('A/future.md', -day), { id: 'A/nostamp.md', name: 'nostamp.md' },
  ];
  const allowed = (n) => !n.id.includes('/secrets/');
  const r = recentDocs(flat, now, allowed);
  assert.deepEqual(r.docs.map((d) => d.id), ['A/new.md', 'A/page.html', 'A/mid.pdf']);
  assert.equal(r.total, 3);
  assert.equal(r.docs[0].mtime, now - 1000);
  const many = Array.from({ length: RECENT_DOCS_MAX + 5 }, (_, i) => node(`B/${i}.md`, i * 1000));
  const capped = recentDocs(many, now, () => true);
  assert.equal(capped.docs.length, RECENT_DOCS_MAX);
  assert.equal(capped.total, RECENT_DOCS_MAX + 5);
  assert.equal(capped.docs[0].id, 'B/0.md');
});

// P9-11: the on-demand link check.
test('link targets skip code; heading anchors match the renderer and explicit anchors', () => {
  const md = [
    '[a](other.md#Setup) ![img](pics/x.png "title") [ext](https://x.dev) `[no](code.md)`',
    '```', '[fenced](nope.md)', '```', '<img src="logo.svg">', '[angle](<My Notes.md>)',
  ].join('\n');
  assert.deepEqual(linkTargets(md).map((l) => [l.href, l.image, l.line]), [
    ['other.md#Setup', false, 1], ['pics/x.png', true, 1], ['https://x.dev', false, 1],
    ['logo.svg', true, 5], ['My Notes.md', false, 6],
  ]);
  const ids = headingAnchors('# Set up & run\n## Set up & run\n```\n# not a heading\n```\n<a id="audit-1"></a>\n');
  assert.deepEqual([...ids].sort(), ['audit-1', 'set-up--run', 'set-up--run-1']);
});

test('checkLinks reports missing files, images, headings and out-of-root targets', async () => {
  const root = path.resolve(os.tmpdir(), 'lc-root');
  const files = {
    [path.join(root, 'a.md')]: '# Top\n[ok](b.md#Intro) [bad heading](b.md#nope) [gone](c.md) ![pic](img/x.png)\n[self](#top) [selfbad](#missing) [out](../../etc/passwd) [web](https://x.dev) [bad%](%E0.md)\n',
    [path.join(root, 'b.md')]: '# Intro\n',
  };
  const r = await checkLinks([{ id: 'R/a.md', abs: path.join(root, 'a.md') }], {
    allowed: (abs) => abs.startsWith(root),
    read: async (abs) => files[abs] ?? null,
    exists: (abs) => abs in files,
  });
  assert.equal(r.links, 8);
  assert.deepEqual(r.problems.map((p) => [p.kind, p.href]), [
    ['missing heading', 'b.md#nope'], ['missing file', 'c.md'], ['missing image', 'img/x.png'],
    ['missing heading', '#missing'], ['outside roots', '../../etc/passwd'], ['malformed', '%E0.md'],
  ]);
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  const route = src.slice(src.indexOf("url.pathname === '/api/links'"), src.indexOf("url.pathname === '/api/repo/changes'"));
  assert.match(route, /if \(!sameOrigin\(req\)\) \{ res\.writeHead\(403\)/);
  assert.match(route, /if \(!resolveId\.real\(id\)\) \{ res\.writeHead\(403\)/);
  assert.match(route, /allowed: \(abs\) => !!resolveId\(abs\)/);
});

// P9-19: frontmatter tags, the reader's metadata strip, and tag: search.
test('frontmatter tags parse from flow lists, block lists and plain strings', () => {
  assert.deepEqual(docTags(frontmatter('---\ntags: [AI, "agents", #ops]\n---\n')), ['ai', 'agents', 'ops']);
  assert.deepEqual(docTags(frontmatter('---\ntags:\n  - Roadmap\n  - "release"\ntitle: x\n---\n')), ['roadmap', 'release']);
  assert.deepEqual(docTags(frontmatter('---\ntags: alpha beta alpha\n---\n')), ['alpha', 'beta']);
  assert.deepEqual(docTags(frontmatter('---\nkeywords: one, two\n---\n')), ['one', 'two']);
  assert.deepEqual(docTags(frontmatter('# no frontmatter\n')), []);
  // An empty key with no list after it stays empty, as before.
  assert.equal(frontmatter('---\nname:\ndescription: d\n---\n').name, '');
  assert.deepEqual(docMeta('---\ntags: [a]\nstatus: draft\nlast_updated: 2026-11-06\ncreated: 2026-01-02\nauthor: x\n---\n# T\n'),
    { tags: ['a'], status: 'draft', dates: [['last_updated', '2026-11-06'], ['created', '2026-01-02']] });
  assert.equal(docMeta('# plain\n'), null);
});

test('tag: content search matches frontmatter tags exactly, and tags are reused across rebuilds', async () => {
  const files = {
    '/w/a.md': '---\ntags: [ops, agents]\n---\nmentions agents in text\n',
    '/w/b.md': '---\ntags: [opsec]\n---\n',
    '/w/c.md': 'tag:ops appears only as text\n',
  };
  const docs = Object.keys(files).map((abs, i) => ({ id: 'W/' + path.basename(abs), abs, size: files[abs].length, mtime: i }));
  let reads = 0;
  const read = async (abs) => { reads++; return Buffer.from(files[abs], 'utf8').toString('latin1'); };
  const index = await buildContentIndex(docs, new Map(), read);
  assert.deepEqual(searchContent(index, 'tag:ops').hits.map((h) => h.id), ['W/a.md']);
  assert.deepEqual(searchContent(index, 'tag: #OPS').hits.map((h) => h.id), ['W/a.md']);
  assert.equal(searchContent(index, 'tag:ops').hits[0].snippet, 'tags: ops, agents');
  assert.equal(searchContent(index, 'tag:none').total, 0);
  const again = await buildContentIndex(docs, index.entries, read);
  assert.equal(reads, 3);
  assert.deepEqual(again.entries.get('W/a.md').tags, ['ops', 'agents']);
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(ui, /chip\.href = searchHash\('tag:' \+ t, false, 200, \{ content: true \}\);/);
  assert.match(ui, /if \(meta\) host\.prepend\(metaStrip\(meta\)\);/);
});

// P9-20: scan-time history in the status panel.
test('the status panel draws the last 20 scan durations as a sparkline', () => {
  const src = fs.readFileSync(path.join(HERE, 'hub.mjs'), 'utf8');
  assert.match(src, /export const SCAN_LOG_MAX = 20;/);
  assert.match(src, /if \(scanLog\.length > SCAN_LOG_MAX\) scanLog\.shift\(\);/);
  assert.match(src, /recentScanMs: scanLog\.map\(\(x\) => x\.ms\),/);
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(ui, /if \(\(h\.recentScanMs \|\| \[\]\)\.length > 1\) panel\.append\(scanSparkline\(h\.recentScanMs\)\);/);
  // Colors come from CSS: a var() in an SVG presentation attribute never resolves.
  const fn = ui.slice(ui.indexOf('function scanSparkline('), ui.indexOf('function statusRow('));
  assert.doesNotMatch(fn, /setAttribute\('(stroke|fill)', 'var\(/);
  assert.match(ui, /\.sparkrow polyline\{fill:none;stroke:var\(--blue\)/);
});

// P9-22: a syntax error in a module only the browser loads, or in the page's inline script,
// fails no import above. `node --check` parses without running or resolving imports.
test('every hub module and both inline scripts in index.html parse', async () => {
  const { execFile } = await import('node:child_process');
  // In parallel: one process per file, and a Windows spawn costs most of a second.
  const check = (file) => new Promise((resolve, reject) => execFile(process.execPath, ['--check', file],
    (err, _out, stderr) => (err ? reject(new Error(`${path.basename(file)} does not parse:\n${stderr}`)) : resolve())));
  const files = fs.readdirSync(HERE).filter((f) => f.endsWith('.mjs')).map((f) => path.join(HERE, f));
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  const scripts = [...ui.matchAll(/<script( type="module")? nonce="%NONCE%">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2, 'expected the theme script and the app module');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-syntax-'));
  try {
    for (const [i, m] of scripts.entries()) {
      // Classic script as CommonJS, module as ESM; the %PORT% placeholder sits inside quotes.
      const file = path.join(dir, `inline-${i}${m[1] ? '.mjs' : '.cjs'}`);
      fs.writeFileSync(file, m[2]);
      files.push(file);
    }
    await Promise.all(files.map(check));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// P9-23 found it: a routine's prompt, JSON and log are not tree nodes, so go() returned
// early and the routine page's chips did nothing. They load into the Document panel.
test('routine file chips load into the page instead of navigating to a non-tree id', () => {
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  const block = ui.slice(ui.indexOf("if (n.kind === 'routine') {\n    // A job's prompt"), ui.indexOf('if (jump.childElementCount)'));
  assert.ok(block.includes('[n.lastLog, \'latest log\']'), 'routine chips block not found');
  assert.ok(block.includes('loadDoc(id, body)'), 'a chip must load its file into the Document panel');
  assert.ok(!block.includes('go(id)'), 'go() ignores ids that are not tree nodes');
});

// P9-37: eleven Live Sites cards filled a project page's first screen before any repo.
test('project and portfolio pages put the repo table before Live Sites', () => {
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const [fn, next] of [['function viewOverview(', '// portfolio ----'], ['function viewPortfolio(', '\n}\n']]) {
    const start = ui.indexOf(fn);
    const body = ui.slice(start, ui.indexOf(next, start + fn.length));
    const repos = body.indexOf('repoTableSection(');
    const sites = body.indexOf("foldable('Live Sites'");
    assert.ok(repos > 0 && sites > 0, `${fn} is missing the repo table or Live Sites`);
    assert.ok(repos < sites, `${fn} must render repos before Live Sites`);
  }
});

// "Changed this week" starts folded. Its expansion is stored as `open:<label>`, so an entry
// saved while the section still started open can't invert it.
test('Changed this week is folded by default and remembers being opened', () => {
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(ui, /const FOLDED_BY_DEFAULT = new Set\(\['Changed this week'\]\);/);
  assert.match(ui, /return foldable\('Changed this week',/);
  const src = ui.slice(ui.indexOf('const FOLDED_BY_DEFAULT'), ui.indexOf('/** Wrap a section heading'));
  const COLLAPSED = new Set(['Changed this week']);   // an entry from before the change
  const localStorage = { setItem() {} };
  const api = new Function('COLLAPSED', 'localStorage', src + '\nreturn { foldIsOpen, remember };')(COLLAPSED, localStorage);
  assert.equal(api.foldIsOpen('Changed this week'), false, 'folded by default, whatever was stored before');
  assert.equal(api.foldIsOpen('Repos'), true, 'other sections still start open');
  api.remember('Changed this week', true);
  assert.equal(api.foldIsOpen('Changed this week'), true, 'opening it is remembered');
  api.remember('Changed this week', false);
  assert.equal(api.foldIsOpen('Changed this week'), false);
  api.remember('Repos', false);
  assert.equal(api.foldIsOpen('Repos'), false);
  const ui2 = ui.match(/d\.open = (\w+)\(key\);/g);
  assert.deepEqual(ui2, ['d.open = foldIsOpen(key);', 'd.open = foldIsOpen(key);'], 'both fold helpers go through foldIsOpen');
});

// The hosted demo carries the commit it was built from, so the org's surface-drift check can
// tell a stale deploy from a current one (Homepage refresh, 2026-11-09). The check matches
// `<meta name="build" content="<7-40 hex>">` with `name` first; the build stamps CI's
// GITHUB_SHA, or HEAD locally, after the viewport tag.
test('the demo page is stamped with the commit it was built from', async () => {
  const { buildSha, stampTag } = await import('../demo/stamp.mjs');
  const full = 'a'.repeat(40);
  assert.equal(buildSha(full, () => { throw new Error('not consulted'); }), full, 'CI sha wins, git is not called');
  assert.equal(buildSha(' ABCDEF1234567\n', null), 'abcdef1234567', 'trimmed and lowercased');
  assert.equal(buildSha(undefined, () => `${full}\n`), full, 'a local build falls back to HEAD');
  assert.equal(buildSha('', () => { throw new Error('no git'); }), null, 'no git gives no stamp, not a crash');
  for (const bad of ['main', 'abc12', 'g'.repeat(40), 'a'.repeat(41), 'abc1234"><script>']) {
    assert.equal(buildSha(bad, () => bad), null, `${bad} is not a commit id`);
    assert.throws(() => stampTag(bad), /not a commit id/);
  }
  const tag = stampTag('0123456789abcdef0123456789abcdef01234567');
  assert.equal(tag, '<meta name="build" content="0123456789abcdef0123456789abcdef01234567">');
  // The drift check's own pattern, verbatim.
  assert.match(tag, /<meta[^>]+name="build"[^>]+content="([0-9a-f]{7,40})"/i);

  const build = fs.readFileSync(path.join(ROOT, 'demo', 'build-demo.mjs'), 'utf8');
  assert.match(build, /import \{ buildSha, stampTag \} from '\.\/stamp\.mjs';/);
  assert.match(build, /buildSha\(process\.env\.GITHUB_SHA,/);
  const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
  assert.ok(build.includes(`const viewport = '${viewport}';`), 'the build anchors the stamp on the viewport tag');
  const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.equal(ui.split(viewport).length - 1, 1, 'index.html still has exactly one viewport tag to anchor on');
  assert.ok(!/<meta[^>]+name="build"/i.test(ui), 'the local hub page carries no stamp of its own');
});

test("shellTargets: the parent's own origin when the browser names it, else every allowed one", () => {
  const SUITE = 'http://localhost:9005', HUB2 = 'http://127.0.0.1:9005', list = [SUITE, HUB2];
  const win = (ancestor, referrer = '') => ({ location: { ancestorOrigins: ancestor === undefined ? undefined : [ancestor] }, document: { referrer } });
  assert.deepEqual(shellTargets(list, win(SUITE)), [SUITE]);
  assert.deepEqual(shellTargets(list, win(undefined, `${HUB2}/#cronsole`)), [HUB2], 'Firefox: from the referrer');
  assert.deepEqual(shellTargets(list, win('http://evil.test')), [], 'a parent not on the list gets nothing');
  assert.deepEqual(shellTargets(list, win('null')), list, 'unknown: every allowed origin');
  assert.deepEqual(shellTargets(list, win(undefined)), list);
});

test("shellKey: only the Suite shell's shortcuts, and only with Alt alone", () => {
  const k = (code, mods = { altKey: true }) => shellKey({ altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, code, ...mods });
  assert.equal(k('KeyS'), 's');
  assert.equal(k('Digit0'), '0');
  assert.equal(k('Digit5'), '5');
  assert.equal(k('KeyS', {}), null);
  assert.equal(k('Digit1', { altKey: true, ctrlKey: true }), null);
  assert.equal(k('Digit1', { altKey: true, shiftKey: true }), null);
  assert.equal(k('ArrowLeft'), null, 'Alt+arrows stay Back/Forward');
  assert.equal(k('Numpad1'), null);
});

// P9-67: registry/ is generated, and Cronsole trusts it by sha256 over exact bytes, so a
// hand edit or a forgotten rebuild ships a template every consumer rejects.
test('the Cronsole catalog in registry/ is current and validates', () => {
  const files = build();
  assert.deepEqual(staleFiles(files), { stale: [], orphans: [] }, 'run node scripts/build-registry.mjs');
  assert.deepEqual(validateIndex(files), []);
  const index = JSON.parse(files['index.json']);
  assert.deepEqual(index.packs.map((p) => p.id), ['project-hub']);
  assert.deepEqual(index.packs[0].templateIds, TEMPLATES.map((t) => t.id).sort(), 'every template is in the pack');
  // The watchdog goes through the hidden wrapper, never pwsh straight from the task
  // (https://project-hub.ai-automation-tools.dev/docs/health.html, The scheduled task: a console window every 15 minutes).
  const dog = TEMPLATES.find((t) => t.id === 'project-hub-watchdog');
  assert.equal(dog.trigger.cron, '*/15 * * * *');
  assert.equal(dog.commandTemplate,
    'conhost.exe --headless pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "{{watchdogScript}}"');
  assert.doesNotMatch(JSON.stringify(dog), /wscript|vbs/i, 'nothing in the template needs VBScript');
  // The help and the template must give the same command, or one of them is wrong.
  const launch = dog.commandTemplate.split('"')[0];
  for (const f of ['run-watchdog-hidden.ps1', 'Watch-Hubs.ps1']) {
    assert.ok(fs.readFileSync(path.join(HERE, f), 'utf8').includes(launch), `${f} names the launcher`);
  }
});

// P9-72: a headless conhost exits 0 whatever its child returned, so without the wrapper's
// hand-off the task reports success on every restart. Runs the shipped wrapper beside a stub
// Watch-Hubs.ps1, never the real one: that would check, and restart, the live hub.
const canLaunch = process.platform === 'win32' && spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).status === 0;
test('the hidden watchdog launcher returns the watchdog\'s exit code', { skip: !canLaunch && 'needs Windows and pwsh' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub dog '));
  try {
    const wrapper = path.join(dir, 'run-watchdog-hidden.ps1');
    fs.copyFileSync(path.join(HERE, 'run-watchdog-hidden.ps1'), wrapper);
    const run = (last) => {
      fs.writeFileSync(path.join(dir, 'Watch-Hubs.ps1'),
        `param([switch] $Restart, [switch] $Quiet)\nSet-Content "$PSScriptRoot/args.txt" "$Restart $Quiet"\n${last}\n`);
      // Through Start-Process, which like Task Scheduler hands conhost no std handles. Given
      // Node's pipes (or NUL) it reads end-of-input and quits before pwsh has started.
      return spawnSync('pwsh', ['-NoProfile', '-Command',
        '$p = Start-Process conhost.exe -ArgumentList $env:LAUNCH -PassThru; $null = $p.Handle; $p.WaitForExit(); exit $p.ExitCode'],
      { timeout: 60000, env: { ...process.env, LAUNCH: `--headless pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "${wrapper}"` } }).status;
    };
    assert.equal(run('exit 1'), 1, 'a restart was needed');
    assert.equal(fs.readFileSync(path.join(dir, 'args.txt'), 'utf8').trim(), 'True True', '-Restart -Quiet reach it');
    assert.equal(run('exit 0'), 0, 'all healthy');
    assert.equal(run("throw 'broken'"), 1, 'a watchdog that dies is a problem, not a pass');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the catalog builder refuses what Cronsole would reject', () => {
  const good = TEMPLATES[0];
  const errs = (patch) => validateTemplate({ ...good, ...patch });
  assert.deepEqual(errs({}), []);
  assert.match(errs({ commandTemplate: 'pwsh.exe "{{other}}"' }).join(), /placeholders and parameters differ: other, watchdogScript/);
  assert.match(errs({ trigger: { kind: 'schedule', cron: '*/15 * * *' } }).join(), /5-field/);
  assert.match(errs({ id: 'watchdog' }).join(), /project-hub-/);
  assert.match(errs({ compatibleTargets: ['windows', 'amiga'] }).join(), /compatibleTargets/);
  assert.match(errs({ runtime: 'cobol' }).join(), /runtime/);
  assert.throws(() => build([good, good]), /duplicate template ids/);

  const files = build();
  const tampered = { ...files, 'templates/project-hub-watchdog.json': files['templates/project-hub-watchdog.json'].replace('15', '16') };
  assert.match(validateIndex(tampered).join(), /sha256 does not match templates\/project-hub-watchdog\.json/);
  const { 'packs/project-hub.json': _, ...noPack } = files;
  assert.match(validateIndex(noPack).join(), /pack project-hub: sha256 does not match/);
});
