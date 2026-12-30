import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createReportHandler, REPORT_CSP } from './reports.mjs';
import { kindOfFile, fileStamp, scanSignature } from './hub.mjs';
import { routeHash, parseRoute, searchHash, parseSearch, documentTarget, markdownLink, includeInSearch,
  SEARCH_TYPES, filterSearchPool, rankSearch, editDistance, isMenuKey, menuStep, sidebarKeyWidth,
  reportGroups, formatLabel, rowRange, contextText, CONTEXT_CAPS } from './navigation.mjs';
import { launchNative } from './open-native.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ui = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');

test('PDF and HTML report filenames enter search without indexing ordinary source', () => {
  for (const [name, kind] of [['report.PDF', 'pdf'], ['report.html', 'html'], ['report.htm', 'html'], ['chart.png', 'image']]) {
    assert.equal(kindOfFile(name), kind);
    assert.equal(includeInSearch({ name, kind: kindOfFile(name) }), true);
  }
  assert.equal(includeInSearch({ name: 'app.ts', kind: kindOfFile('app.ts') }), false);
});

test('copied context lists titles, paths and links, and holds contents only when asked (P9-14)', async () => {
  const items = [
    { title: 'Guide [v2]', path: 'Work/a b/guide.md', link: 'http://127.0.0.1:4273/#Work%2Fa%20b%2Fguide.md' },
    { title: 'notes.txt', path: 'Work/odd`name.txt', link: 'http://127.0.0.1:4273/#x' },
  ];
  assert.deepEqual(await contextText(items), {
    text: '- [Guide \\[v2\\]](<http://127.0.0.1:4273/#Work%2Fa%20b%2Fguide.md>): `Work/a b/guide.md`\n'
      + '- [notes.txt](<http://127.0.0.1:4273/#x>): ``Work/odd`name.txt``\n',
    partial: false,
  });

  const full = await contextText(items.slice(0, 1), async (it) => 'text of ' + it.path + '\n');
  assert.ok(full.text.endsWith('\n\n## Work/a b/guide.md\n\n```\ntext of Work/a b/guide.md\n```\n'), full.text);
  assert.equal(full.partial, false);
  // A document with its own fences can't close the one around it.
  const fenced = await contextText(items.slice(0, 1), async () => '````js\nx\n````');
  assert.ok(fenced.text.includes('\n`````\n````js\nx\n````\n`````\n'), fenced.text);
});

test('context contents are capped per file and in total, and what is missing is named (P9-14)', async () => {
  const items = ['a', 'b', 'c', 'd'].map((name) => ({ title: name, path: name, link: '#' + name }));
  const reads = [];
  const { text, partial } = await contextText(items, async ({ path: p }) => {
    reads.push(p);
    if (p === 'a') throw new Error('binary file');
    return p.repeat(100);
  }, { perFile: 60, total: 90 });
  assert.equal(partial, true);
  assert.ok(text.includes('## a\n\nContents left out: binary file'));
  assert.ok(text.includes('b'.repeat(60) + '\n```\n\nCut to the first 60 of 100 characters.'));
  assert.ok(text.includes('c'.repeat(30) + '\n```\n\nCut to the first 30 of 100 characters.'));
  assert.ok(text.includes('## d\n\nContents left out: the size limit was reached.'));
  assert.deepEqual(reads, ['a', 'b', 'c'], 'nothing is read once the total is used up');
  assert.ok(CONTEXT_CAPS.perFile <= CONTEXT_CAPS.total);
});

test('a Shift+click range runs either way and falls back to the clicked row (P9-14)', () => {
  const rows = ['a', 'b', 'c', 'd'];
  assert.deepEqual(rowRange(rows, 'b', 'd'), ['b', 'c', 'd']);
  assert.deepEqual(rowRange(rows, 'd', 'b'), ['b', 'c', 'd']);
  assert.deepEqual(rowRange(rows, 'folded-away', 'c'), ['c']);
  assert.deepEqual(rowRange(rows, null, 'c'), ['c']);
});

test('search routes round-trip so Back returns to the results, not the previous document', () => {
  // The defect this covers: opening a result cleared the query and left no route behind,
  // so Back landed on the last document instead of the search you came from.
  for (const q of ['readme', 'pdf: quarterly report', 'A & B', '日本語']) {
    assert.deepEqual(parseSearch(searchHash(q)), { query: q, scoped: false, limit: 200, root: '', type: '', content: false });
  }
  assert.deepEqual(parseSearch(searchHash('readme', true, 600)), { query: 'readme', scoped: true, limit: 600, root: '', type: '', content: false });

  // Clean URLs: defaults are never spelled out, and an empty query has no route at all.
  assert.equal(searchHash('readme'), '#?q=readme');
  assert.equal(searchHash('readme', false, 200), '#?q=readme');
  assert.equal(searchHash(''), '');

  // Document routes and search routes must not be mistaken for one another.
  assert.equal(parseSearch(routeHash('Projects/Example_Workspace')), null);
  assert.equal(parseSearch(routeHash('Docs/README.md', 'install')), null);
  assert.equal(parseSearch('#'), null);
  assert.equal(parseSearch('#?scoped=1'), null);
  assert.equal(parseRoute(searchHash('readme')).id, '');

  // A hand-edited or hostile limit must not become an unbounded render.
  assert.equal(parseSearch('#?q=x&limit=999999').limit, 200);
  assert.equal(parseSearch('#?q=x&limit=-5').limit, 200);
  assert.equal(parseSearch('#?q=x&limit=abc').limit, 200);
});

test('search root and type chips ride in the route and narrow the pool (P9-02)', () => {
  // Back has to restore a narrowed search as it was left, including a root id with spaces.
  const filters = { root: 'Documents/A & B', type: 'pdf' };
  assert.deepEqual(parseSearch(searchHash('report', false, 400, filters)),
    { query: 'report', scoped: false, limit: 400, root: 'Documents/A & B', type: 'pdf', content: false });
  assert.equal(searchHash('report', false, 200, { root: '', type: '' }), '#?q=report');
  // P9-04: the content toggle is per query, so it rides in the route too, and only when on.
  assert.equal(searchHash('report', false, 200, { content: true }), '#?q=report&content=1');
  assert.equal(parseSearch('#?q=report&content=1').content, true);
  assert.equal(parseSearch('#?q=report&content=yes').content, false);
  // A hand-edited type outside the chip set is dropped, not turned into a kind filter.
  assert.equal(parseSearch('#?q=x&type=skill').type, '');
  assert.deepEqual(SEARCH_TYPES, ['md', 'html', 'pdf', 'image']);

  const pool = [
    { id: 'Projects/Alpha/README.md', kind: 'md' },
    { id: 'Projects/Alpha/report.pdf', kind: 'pdf' },
    { id: 'Documents/guide.md', kind: 'md' },
    { id: 'Documents/chart.png', kind: 'image' },
    { id: 'Skills/demo/SKILL.md', kind: 'skill' },
  ];
  const rootOf = (id) => ({ Projects: '@projects' }[id.split('/')[0]] || id.split('/')[0]);
  const ids = (f) => filterSearchPool(pool, f, rootOf).map((h) => h.id);
  assert.equal(ids({}).length, pool.length);
  assert.deepEqual(ids({ root: 'Documents' }), ['Documents/guide.md', 'Documents/chart.png']);
  assert.deepEqual(ids({ type: 'md' }), ['Projects/Alpha/README.md', 'Documents/guide.md']);
  assert.deepEqual(ids({ root: '@projects', type: 'pdf' }), ['Projects/Alpha/report.pdf']);
  // Prefix and chip both apply: a disagreement is empty, never one silently winning.
  assert.deepEqual(ids({ kind: 'skill', type: 'pdf' }), []);
  assert.deepEqual(ids({ kind: 'skill' }), ['Skills/demo/SKILL.md']);
  assert.deepEqual(ids({ root: 'Nowhere' }), []);
});

test('P9-03: typo tolerance only runs when the substring pass finds nothing', () => {
  assert.equal(editDistance('kalhsi', 'kalshi', 2), 1, 'a transposition is one edit');
  assert.equal(editDistance('roadmap', 'roadmpa', 1), 1);
  assert.equal(editDistance('abc', 'abcdef', 1), 2, 'gives up past the budget');
  assert.equal(editDistance('deploy', 'deploy', 1), 0);

  const index = [
    { id: 'Skills/kalshi-trader/SKILL.md', name: 'kalshi-trader', kind: 'skill' },
    { id: 'Projects/Alpha/ROADMAP.md', name: 'ROADMAP.md', kind: 'md' },
    { id: 'Projects/Alpha/roadmap-notes.md', name: 'roadmap-notes.md', kind: 'md' },
    { id: 'Projects/Alpha/deploy.json', name: 'deploy.json', kind: 'config' },
    { id: 'Projects/Beta', name: 'Beta', kind: 'repo', desc: 'the roadmap service' },
  ];
  const names = (q) => rankSearch(index, q).ranked.map((x) => x.h.name);

  // Real matches: same order and same members as before the fallback existed.
  const exact = rankSearch(index, 'roadmap');
  assert.equal(exact.typo, false);
  assert.deepEqual(names('roadmap'), ['ROADMAP.md', 'roadmap-notes.md', 'Beta']);

  // A typo with no substring hit falls through to edit distance on names, stems and words.
  const typo = rankSearch(index, 'kalhsi');
  assert.equal(typo.typo, true);
  assert.deepEqual(names('kalhsi'), ['kalshi-trader']);
  assert.deepEqual(names('roadmpa'), ['ROADMAP.md', 'roadmap-notes.md']);
  assert.deepEqual(names('delpoy.json'), ['deploy.json']);

  // Short queries get no tolerance, and nothing close stays honestly empty.
  assert.deepEqual(names('btea'), ['Beta']);
  assert.deepEqual(names('bta'), []);
  assert.deepEqual(rankSearch(index, 'zzzzzz'), { ranked: [], typo: false });

  // An empty query is still everything, best kinds first.
  assert.equal(rankSearch(index, '').ranked[0].h.kind, 'repo');
});

test('P9-06: the sidebar divider resizes from the keyboard as a window splitter', () => {
  assert.equal(sidebarKeyWidth('ArrowRight', 284), 300, 'right widens the left-hand sidebar');
  assert.equal(sidebarKeyWidth('ArrowLeft', 284), 268);
  assert.equal(sidebarKeyWidth('ArrowUp', 284), 300, 'up/down mirror right/left');
  assert.equal(sidebarKeyWidth('ArrowDown', 284), 268);
  assert.equal(sidebarKeyWidth('ArrowRight', 284, true), 348, 'Shift takes a bigger step');
  assert.equal(sidebarKeyWidth('ArrowRight', 470), 480, 'clamped at the maximum');
  assert.equal(sidebarKeyWidth('ArrowLeft', 205), 200, 'clamped at the minimum');
  assert.equal(sidebarKeyWidth('Home', 300), 200);
  assert.equal(sidebarKeyWidth('End', 300), 480);
  assert.equal(sidebarKeyWidth('Home', 300, false, 150, 600), 150, 'limits are parameters');
  assert.equal(sidebarKeyWidth('Enter', 300), null, 'other keys are left alone');
  assert.equal(sidebarKeyWidth('Tab', 300), null);

  // The wiring: a focusable separator with its value range, the key handler persisting
  // through setSbw like a drag, and the image viewer not stealing the same arrows.
  assert.match(ui, /id="sidedrag"[^>]*role="separator" tabindex="0"/);
  assert.match(ui, /aria-controls="sidebar"/);
  assert.match(ui, /<aside id="sidebar">/);
  assert.match(ui, /aria-valuemin="200" aria-valuemax="480" aria-valuenow="284"/);
  assert.match(ui, /const SBW_MIN = 200, SBW_MAX = 480, SBW_DEFAULT = 284;/);
  assert.match(ui, /sidebarKeyWidth\(e\.key, sbw, e\.shiftKey, SBW_MIN, SBW_MAX\)/);
  assert.match(ui, /setAttribute\('aria-valuenow', w\)/);
  assert.match(ui, /if \(e\.defaultPrevented\) return;\s+\/\/ the sidebar divider took the key/);
});

test('P9-05: the context menu opens from the keyboard and walks like a menu', () => {
  assert.equal(isMenuKey({ key: 'ContextMenu' }), true);
  assert.equal(isMenuKey({ key: 'F10', shiftKey: true }), true);
  assert.equal(isMenuKey({ key: 'F10' }), false, 'plain F10 is the browser menu bar');
  assert.equal(isMenuKey({ key: 'F10', shiftKey: true, ctrlKey: true }), false);
  assert.equal(isMenuKey({ key: 'Enter' }), false);

  // Five enabled items; -1 means focus isn't on one yet.
  assert.equal(menuStep(5, 0, 'ArrowDown'), 1);
  assert.equal(menuStep(5, 4, 'ArrowDown'), 0, 'down wraps to the top');
  assert.equal(menuStep(5, 0, 'ArrowUp'), 4, 'up wraps to the bottom');
  assert.equal(menuStep(5, -1, 'ArrowDown'), 0);
  assert.equal(menuStep(5, -1, 'ArrowUp'), 4);
  assert.equal(menuStep(5, 2, 'Home'), 0);
  assert.equal(menuStep(5, 2, 'End'), 4);
  assert.equal(menuStep(5, 2, 'Enter'), -1, 'other keys are left to the button');
  assert.equal(menuStep(0, -1, 'ArrowDown'), -1);

  // The wiring: both lists answer the key, the menu carries its roles, and Escape hands
  // focus back to the row it was opened on.
  assert.match(ui, /\['#tree', '\.node', treeRowMenu\], \['#pins', '\.pin', pinRowMenu\]/);
  assert.match(ui, /if \(!isMenuKey\(e\)\) return;/);
  assert.match(ui, /menu\.setAttribute\('role', 'menu'\)/);
  assert.match(ui, /b\.setAttribute\('role', 'menuitem'\)/);
  assert.match(ui, /closeCtxMenu\(true\);\n\}/);
  assert.match(ui, /ctxOpener\.focus\(\)/);
});

test('heading routes preserve old links and round-trip punctuation and Unicode', () => {
  for (const id of ['Projects/Example_Workspace', '~/skills/test/SKILL.md', 'Documents/A & B/日本語.md']) {
    assert.deepEqual(parseRoute(routeHash(id, 'setup & use')), { id, heading: 'setup & use' });
  }
  assert.deepEqual(parseRoute('#Projects/Example_Workspace'), { id: 'Projects/Example_Workspace', heading: '' });
  assert.deepEqual(parseRoute('#bad%zz'), { id: '', heading: '' });
  assert.deepEqual(documentTarget('Docs/Guide/README.md', '../Other%20Doc.md#install%20now'), { id: 'Docs/Other Doc.md', heading: 'install now' });
  assert.deepEqual(documentTarget('Docs/README.md', '#top'), { id: 'Docs/README.md', heading: 'top' });
  assert.equal(documentTarget('Docs/README.md', '%zz'), null);
  assert.equal(markdownLink('A [draft]', 'http://localhost/#A B'), '[A \\[draft\\]](<http://localhost/#A%20B>)');
});

// P9-09: the two verification gaps that need no browser.
test('malformed or missing heading destinations resolve safely', () => {
  // Empty fragments mean "the document itself", not a heading named ''.
  assert.deepEqual(documentTarget('Docs/README.md', '#'), { id: 'Docs/README.md', heading: '' });
  assert.deepEqual(documentTarget('Docs/README.md', 'Other.md#'), { id: 'Docs/Other.md', heading: '' });
  assert.deepEqual(parseRoute('#Docs/a.md?heading='), { id: 'Docs/a.md', heading: '' });
  assert.deepEqual(parseRoute('#Docs/a.md?foo=1'), { id: 'Docs/a.md', heading: '' });
  // A bad escape in the fragment rejects the link; one in the route's query stays literal.
  assert.equal(documentTarget('Docs/README.md', 'Other.md#%E0'), null);
  assert.deepEqual(parseRoute('#Docs/a.md?heading=%zz'), { id: 'Docs/a.md', heading: '%zz' });
  // Only the first # splits; a link that climbs past the top is rejected, not clamped.
  assert.deepEqual(documentTarget('Docs/README.md', 'Other.md#a#b'), { id: 'Docs/Other.md', heading: 'a#b' });
  assert.equal(documentTarget('Docs/README.md', '../../x.md'), null);
  assert.deepEqual(documentTarget('Docs/Guide/README.md', '../x.md'), { id: 'Docs/x.md', heading: '' });
  // The reader reports both failures instead of failing silently.
  assert.match(ui, /if \(!target\) \{ toast\('invalid document link'\); return; \}/);
  assert.match(ui, /else if \(S\.sel === id\) toast\('anchor not found: ' \+ S\.heading\)/);
});

test('copy-link output keeps paths with spaces intact', () => {
  const id = 'Docs/My Notes/a b.md';
  const hash = routeHash(id, 'Set up');
  assert.equal(hash, '#Docs%2FMy%20Notes%2Fa%20b.md?heading=Set%20up');
  assert.doesNotMatch(hash, / /);
  assert.deepEqual(parseRoute(hash), { id, heading: 'Set up' });
  assert.deepEqual(documentTarget('Docs/README.md', './My%20Notes/a b.md#Set up'), { id, heading: 'Set up' });
  const link = 'http://127.0.0.1:4273/' + routeHash(id);
  assert.equal(markdownLink('a b (c).md', link), '[a b (c).md](<http://127.0.0.1:4273/#Docs%2FMy%20Notes%2Fa%20b.md>)');
  assert.equal(markdownLink('x', 'http://h/#a b<c>'), '[x](<http://h/#a%20b%3Cc%3E>)');
  // Copy Hub Link and Copy as Markdown Link both build on routeHash.
  assert.match(ui, /function hubLink\(id, heading = ''\) \{ return location\.origin \+ location\.pathname \+ routeHash\(id, heading\); \}/);
  assert.match(ui, /copy\(markdownLink\(n\.name, hubLink\(n\.id\)\)\)/);
});

test('same-length edits change the scan signature without changing descriptions', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-revision-test-'));
  const file = path.join(folder, 'report.md');
  try {
    fs.writeFileSync(file, 'value: 10');
    fs.utimesSync(file, 100000, 100000);
    const before = { id: 'report.md', desc: 'unchanged', ...fileStamp(file) };
    fs.writeFileSync(file, 'value: 11');
    fs.utimesSync(file, 100002, 100002);
    const after = { id: 'report.md', desc: 'unchanged', ...fileStamp(file) };
    assert.equal(before.size, after.size);
    assert.notEqual(scanSignature([before], []), scanSignature([after], []));
  } finally { fs.unlinkSync(file); fs.rmdirSync(folder); }
});

test('native launch treats paths as data and propagates process errors', async () => {
  const file = 'D:\\Reports\\A & B $(test) %PATH%.pdf';
  let called = false;
  await launchNative(file, 'code', (program, args, options, cb) => {
    called = true;
    assert.equal(program, 'powershell.exe');
    assert.equal(options.env.HUB_OPEN_PATH, file);
    assert.equal(options.windowsHide, true);
    const script = Buffer.from(args.at(-1), 'base64').toString('utf16le');
    assert.ok(!script.includes(file));
    assert.match(script, /\$env:HUB_OPEN_PATH/);
    cb(null);
  });
  assert.ok(called);
  await launchNative('D:/Reports/a.pdf', 'reveal', (_p, _a, options, cb) => {
    assert.equal(options.env.HUB_OPEN_PATH, 'D:\\Reports\\a.pdf');
    cb(null);
  });
  await assert.rejects(launchNative(file, 'default', (_p, _a, _o, cb) => cb(new Error('failed'))), /launch request failed/);
  await assert.rejects(launchNative(file, 'bad'), /unsupported/);
});

test('inline UI module remains syntactically valid', () => {
  const source = /<script type="module"[^>]*>([\s\S]*?)<\/script>/.exec(ui)[1];
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  // Import lists wrap across lines, so strip to the first line-ending semicolon.
  assert.doesNotThrow(() => new AsyncFunction(source.replace(/^import [\s\S]*?;$/mg, '')));
});

test('refresh failures keep readable content and recover; startup retries restore the link', async () => {
  // Exercise the actual load functions with small UI ports, without simulating a browser.
  const controls = new Map();
  const select = (key) => {
    if (!controls.has(key)) controls.set(key, { textContent: key === '#view' ? 'readable document' : '', scrollTop: 123, hidden: true, classList: { add() {}, remove() {} } });
    return controls.get(key);
  };
  let fail = true, fatal = 0, navigated = null;
  const old = { sig: 'one', scannedAt: '2026-09-08T00:00:00Z' };
  const state = { data: old, sig: 'one', sel: 'Docs/README.md', byId: new Map([['Docs/README.md', {}]]) };
  const context = vm.createContext({
    S: state, $: select, AbortController, setTimeout, clearTimeout, Date,
    orderByIds() {}, rootOrder: [],
    fetch: async () => { if (fail) throw new Error('offline'); return { ok: true, json: async () => old }; },
    showFatal: () => { fatal++; }, reindex: (data) => { state.data = data; },
    renderTree() {}, renderPins() {}, folderTimes: new Map(), folderTimesGen: 0, renderView() {}, go: (...args) => { navigated = args; },
    parseRoute, parseSearch, location: { hash: routeHash('Docs/README.md', 'install') },
  });
  vm.runInContext(ui.slice(ui.indexOf('let loading = null;'), ui.indexOf("const HUB_PORT =")) + '\nglobalThis.runLoad = load;', context);
  await context.runLoad({ quiet: true });
  assert.equal(fatal, 0);
  assert.equal(select('#view').textContent, 'readable document');
  assert.equal(select('#view').scrollTop, 123);
  assert.equal(select('#connection').hidden, false);
  fail = false;
  await context.runLoad({ quiet: true });
  assert.equal(select('#connection').hidden, true);
  state.data = null; state.sig = null; fail = true;
  await context.runLoad();
  assert.equal(fatal, 1);
  fail = false;
  await context.runLoad();
  assert.deepEqual(navigated, ['Docs/README.md', 'install']);
});

test('a reloaded search URL restores the query instead of navigating to a document', async () => {
  const controls = new Map();
  const select = (key) => {
    if (!controls.has(key)) controls.set(key, { textContent: '', value: '', scrollTop: 0, hidden: true, classList: { add() {}, remove() {} } });
    return controls.get(key);
  };
  const data = { sig: 'one', scannedAt: '2026-09-08T00:00:00Z' };
  const state = { data: null, sig: null, sel: null, byId: new Map() };
  let navigated = null, rendered = 0;
  const context = vm.createContext({
    S: state, $: select, AbortController, setTimeout, clearTimeout, Date,
    orderByIds() {}, rootOrder: [],
    fetch: async () => ({ ok: true, json: async () => data }),
    showFatal: () => {}, reindex: (d) => { state.data = d; },
    renderTree() {}, renderPins() {}, folderTimes: new Map(), folderTimesGen: 0, renderView() { rendered++; }, go: (...args) => { navigated = args; },
    parseRoute, parseSearch, location: { hash: searchHash('readme', true, 400, { root: 'Documents', type: 'md', content: true }) },
  });
  vm.runInContext(ui.slice(ui.indexOf('let loading = null;'), ui.indexOf("const HUB_PORT =")) + '\nglobalThis.runLoad = load;', context);
  await context.runLoad();
  assert.equal(navigated, null, 'a search URL must not navigate to a document');
  assert.equal(state.query, 'readme');
  assert.equal(state.searchScoped, true);
  assert.equal(state.hitLimit, 400);
  assert.equal(state.searchRoot, 'Documents');
  assert.equal(state.searchType, 'md');
  assert.equal(state.searchContent, true);
  assert.equal(select('#q').value, 'readme');
  assert.ok(rendered > 0);
});

test('report HTTP delivery resolves assets, serves PDFs, and confines signed directories', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-report-test-'));
  const reportDir = path.join(root, 'report');
  fs.mkdirSync(reportDir);
  fs.mkdirSync(path.join(reportDir, 'charts'));
  fs.writeFileSync(path.join(reportDir, 'page.html'), '<img src="charts/plot.svg"><script src="app.js"></script>');
  fs.writeFileSync(path.join(reportDir, 'charts/plot.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync(path.join(reportDir, 'app.js'), 'document.title="working";');
  fs.writeFileSync(path.join(reportDir, 'data.json'), '{"value":1}');
  fs.writeFileSync(path.join(reportDir, 'report.pdf'), '%PDF-1.4\nfixture');
  fs.writeFileSync(path.join(root, 'outside.txt'), 'outside');
  fs.mkdirSync(path.join(reportDir, 'sub'));
  fs.writeFileSync(path.join(reportDir, 'sub/deep.html'), '<link rel="stylesheet" href="../app.js">');
  fs.writeFileSync(path.join(reportDir, 'sub/far.html'), '<a href="../../../../../too-far">');
  const relative = (file) => path.relative(root, file).replaceAll('\\', '/');
  const resolve = (id) => {
    const file = path.resolve(root, id);
    const rel = path.relative(root, file);
    return rel.startsWith('..') || path.isAbsolute(rel) ? null : file;
  };
  // Same rule as hub.mjs's sameOrigin().
  const sameOrigin = (req) => [undefined, 'same-origin', 'none'].includes(req.headers['sec-fetch-site']);
  const handler = createReportHandler({ resolveId: resolve, toId: relative, sameOrigin });
  const server = http.createServer(async (req, res) => {
    if (!await handler(req, res, new URL(req.url, 'http://localhost'))) res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (url, options) => fetch(new URL(url, base), options);
  try {
    const redirect = await get('/api/raw?path=report/page.html', { redirect: 'manual' });
    assert.equal(redirect.status, 302);
    const entry = new URL(redirect.headers.get('location'), base);
    // P9-53: a foreign page can't reach the path-addressed routes; the token route still
    // serves the report's own opaque-origin frame, which reads cross-site.
    const crossSite = { headers: { 'sec-fetch-site': 'cross-site' }, redirect: 'manual' };
    for (const route of ['/api/raw?path=report/page.html', '/api/raw?path=report/report.pdf', '/api/preview?path=report/page.html']) {
      const refused = await get(route, crossSite);
      assert.equal(refused.status, 403, route); await refused.text();
    }
    const framed = await get(new URL('app.js', entry), crossSite);
    assert.equal(framed.status, 200); await framed.text();
    const html = await get(entry);
    assert.equal(html.headers.get('content-security-policy'), REPORT_CSP);
    assert.ok(!REPORT_CSP.includes('allow-same-origin'));
    assert.match(await html.text(), /charts\/plot.svg/);
    for (const asset of ['charts/plot.svg', 'app.js', 'data.json']) {
      const response = await get(new URL(asset, entry));
      assert.equal(response.status, 200, asset);
      assert.equal(response.headers.get('access-control-allow-origin'), '*');
      await response.arrayBuffer();
    }
    const pdf = await get('/api/raw?path=report/report.pdf');
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.match(pdf.headers.get('content-security-policy'), /frame-ancestors 'self'/);
    assert.equal(pdf.headers.get('access-control-allow-origin'), null);
    assert.match(await pdf.text(), /^%PDF/);
    const range = await get('/api/raw?path=report/report.pdf', { headers: { range: 'bytes=0-3' } });
    assert.equal(range.status, 206); assert.equal(await range.text(), '%PDF');
    const invalidRange = await get('/api/raw?path=report/report.pdf', { headers: { range: 'bytes=999-1000' } });
    assert.equal(invalidRange.status, 416); await invalidRange.text();
    const download = await get('/api/raw?path=report/report.pdf&download=1');
    assert.match(download.headers.get('content-disposition'), /^attachment/); await download.arrayBuffer();
    const token = entry.pathname.split('/')[3];
    const forged = await get('/api/artifact/' + token.slice(0, -1) + '!/page.html');
    assert.equal(forged.status, 403); await forged.text();
    const escaped = await get('/api/artifact/' + token + '/%2e%2e%2foutside.txt');
    assert.equal(escaped.status, 403); await escaped.text();
    const head = await get(entry, { method: 'HEAD' });
    assert.equal(head.status, 200); assert.equal(await head.text(), '');
    // A page that reaches up for shared assets gets a scope that far up, capped at the root.
    const deep = new URL((await get('/api/preview?path=report/sub/deep.html', { redirect: 'manual' })).headers.get('location'), base);
    assert.match(deep.pathname, /^\/api\/artifact\/[^/]+\/sub\/deep\.html$/);
    const shared = await get(new URL('../app.js', deep));
    assert.equal(shared.status, 200); await shared.text();
    const far = (await get('/api/preview?path=report/sub/far.html', { redirect: 'manual' })).headers.get('location');
    assert.match(far, /^\/api\/artifact\/[^/]+\/report\/sub\/far\.html$/, 'climbs no higher than the root');
    const wrongType = await get('/api/preview?path=report/report.pdf');
    assert.equal(wrongType.status, 415); await wrongType.text();
    // Windows junction creation does not require Developer Mode/admin privileges.
    const junction = path.join(reportDir, 'escape');
    fs.symlinkSync(root, junction, process.platform === 'win32' ? 'junction' : 'dir');
    try {
      const response = await get(new URL('escape/outside.txt', entry));
      assert.equal(response.status, 403); await response.text();
    } finally { fs.unlinkSync(junction); }
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    // Only fixture files in this freshly created absolute temporary directory.
    for (const file of ['report/sub/deep.html', 'report/sub/far.html', 'report/page.html', 'report/app.js', 'report/data.json', 'report/report.pdf', 'report/charts/plot.svg', 'outside.txt']) fs.unlinkSync(path.join(root, file));
    fs.rmdirSync(path.join(reportDir, 'sub')); fs.rmdirSync(path.join(reportDir, 'charts')); fs.rmdirSync(reportDir); fs.rmdirSync(root);
  }
});

test('SVG keeps its sandbox everywhere except when the browser loads it as an image', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-svg-test-'));
  fs.writeFileSync(path.join(root, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>');
  fs.writeFileSync(path.join(root, 'page.html'), '<p>report</p>');
  const relative = (file) => path.relative(root, file).split(path.sep).join('/');
  const resolve = (id) => {
    const file = path.resolve(root, id);
    const rel = path.relative(root, file);
    return rel.startsWith('..') || path.isAbsolute(rel) ? null : file;
  };
  const handler = createReportHandler({ resolveId: resolve, toId: relative });
  const server = http.createServer(async (req, res) => {
    if (!await handler(req, res, new URL(req.url, 'http://localhost'))) res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (dest) => fetch(new URL('/api/raw?path=icon.svg', base), { headers: dest ? { 'sec-fetch-dest': dest } : {} });
  try {
    // A `sandbox` CSP puts the response in an opaque origin, and Chrome then will not
    // decode it inside <img> at all -- blank box, no error event. Scripting is disabled
    // for SVG-as-image by spec, so the sandbox buys nothing there.
    const asImage = await get('image');
    assert.equal(asImage.status, 200);
    assert.equal(asImage.headers.get('content-type'), 'image/svg+xml');
    assert.equal(asImage.headers.get('content-security-policy'), null, 'SVG in <img> must be decodable');

    // Every other destination is the case the sandbox exists for and must keep it.
    for (const dest of ['document', 'iframe', 'object', 'empty', null]) {
      const other = await get(dest);
      assert.equal(other.headers.get('content-security-policy'), REPORT_CSP, `sec-fetch-dest: ${dest}`);
    }
    // The header is browser-set; HTML is unconditional either way and never negotiates.
    const asHtml = await fetch(new URL('/api/raw?path=page.html', base), {
      headers: { 'sec-fetch-dest': 'image' }, redirect: 'manual',
    });
    assert.equal(asHtml.status, 302, 'HTML must still redirect to the signed route');
  } finally { server.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('a report and its formats and charts group into one entry, named by shared basenames', () => {
  const file = (name) => ({ id: 'Docs/' + name, name, kind: kindOfFile(name) });
  const kids = ['q3.PDF', 'q3.html', 'Q3.md', 'q3-revenue.png', 'q3-costs.svg', 'q3-revenue.md',
    'q3-revenue-detail.png', 'q3extra.png', 'notes.md', 'logo.png', 'logo.svg', 'q3.json', 'Q3'].map(file);
  const groups = reportGroups(kids);
  const names = (id) => groups.get('Docs/' + id)?.members.map((m) => m.name);

  // Markdown first, then HTML, PDF and images; the extension's case doesn't matter.
  assert.deepEqual(names('q3.html'), ['Q3.md', 'q3.html', 'q3.PDF', 'q3-costs.svg']);
  assert.equal(groups.get('Docs/q3.PDF').primary.name, 'Q3.md');
  // A chart joins the longest document basename it extends, not the shortest.
  assert.deepEqual(names('q3-revenue.md'), ['q3-revenue.md', 'q3-revenue-detail.png', 'q3-revenue.png']);
  // No separator, no document, a lone document, config and extensionless files: no group.
  for (const lone of ['q3extra.png', 'logo.png', 'logo.svg', 'notes.md', 'q3.json', 'Q3']) {
    assert.equal(groups.has('Docs/' + lone), false, lone);
  }
  assert.equal(reportGroups([file('a.png'), file('a.svg')]).size, 0);
  assert.equal(reportGroups([]).size, 0);

  // Buttons say the format; charts that would all say `png` say their names instead.
  const q3 = groups.get('Docs/q3.html');
  assert.deepEqual(q3.members.map((m) => formatLabel(m, q3)), ['md', 'html', 'pdf', 'svg']);
  const rev = groups.get('Docs/q3-revenue.md');
  assert.deepEqual(rev.members.map((m) => formatLabel(m, rev)), ['md', 'q3-revenue-detail.png', 'q3-revenue.png']);

  // The page groups cards and offers the switch from the reader, the image viewer and the top bar (HTML preview).
  const html = fs.readFileSync(fileURLToPath(new URL('./index.html', import.meta.url)), 'utf8');
  assert.match(html, /const groups = reportGroups\(kids\)/);
  assert.equal(html.match(/const formats = formatSwitch\(n\)/g)?.length, 3);
  assert.match(html, /aria-label', 'Formats of this report'/);
});
