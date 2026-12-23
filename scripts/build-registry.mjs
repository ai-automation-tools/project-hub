#!/usr/bin/env node
/**
 * Build the Cronsole catalog (Registry v1) for Project Hub's scheduled jobs.
 *
 * Writes, from TEMPLATES and PACK below:
 *
 *   registry/templates/<id>.json    one template per file
 *   registry/packs/project-hub.json every template as one importable bundle
 *   registry/index.json             the manifest, with a sha256 per file
 *
 * Cronsole checks each file's sha256 over its exact bytes, so the output is LF and
 * deterministic: no timestamp anywhere, not even `updatedAt` (optional in v1), or every
 * build would change the hashes and `--check` would always fail. `.gitattributes` keeps
 * *.json LF on checkout. Never hand-edit registry/: edit this file and rerun it.
 *
 *   node scripts/build-registry.mjs           write registry/
 *   node scripts/build-registry.mjs --check   change nothing; exit 1 if registry/ is stale
 *
 * The validator mirrors Cronsole's `backend/src/catalog/schema.ts` (the Zod schema every
 * registry template is parsed with), the same way agent-skills' and ai-automation-recipes'
 * builders do. Node standard library only, like the rest of the repo.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(ROOT, 'registry');

export const TEMPLATES = [
  {
    schemaVersion: '1.0',
    id: 'project-hub-watchdog',
    name: 'Project Hub: Watchdog',
    description:
      'Checks every Project Hub in your clone answers /api/health, and restarts any that is down or ' +
      'reports itself unwell. It runs hub\\Watch-Hubs.ps1 -Restart -Quiet through run-watchdog-hidden.ps1, ' +
      'under a headless console host so no window opens: run straight from Task Scheduler, pwsh pops a console ' +
      'every 15 minutes. Restarts go through Start-Hub.ps1, which never stops a process that is not a hub. ' +
      'Each run appends a line to hub\\watchdog.log; the exit code is 0 when every hub was healthy and 1 ' +
      'when one needed a restart. Needs PowerShell 7 (pwsh) on PATH.',
    runtime: 'executable',
    os: 'windows',
    category: 'monitoring',
    tags: ['project-hub', 'watchdog', 'health', 'windows'],
    icon: 'Activity',
    trigger: { kind: 'schedule', cron: '*/15 * * * *' },
    // The quotes around the placeholder are the tokenizer's signal that a path with spaces
    // is one argument. The .ps1 wrapper, not Watch-Hubs.ps1 itself: a headless conhost always
    // exits 0, and the wrapper is what makes it return the watchdog's code.
    commandTemplate: 'conhost.exe --headless pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "{{watchdogScript}}"',
    parameters: [
      {
        key: 'watchdogScript',
        label: 'Watchdog wrapper',
        type: 'path',
        default: '',
        required: true,
        help: 'Absolute path to hub\\run-watchdog-hidden.ps1 in your Project Hub clone, e.g. C:\\Users\\you\\project-hub\\hub\\run-watchdog-hidden.ps1.',
      },
    ],
    compatibleTargets: ['windows'],
    execution: { runLevel: 'limited' },
    author: 'ai-automation-tools',
    version: '1.1.0',
  },
];

export const PACK = {
  id: 'project-hub',
  name: 'Project Hub',
  description: 'Keep your Project Hub servers running: a health check that restarts any hub that stops answering.',
};

// Registry v1 vocabulary, from Cronsole's schema.ts.
const RUNTIMES = new Set(['powershell', 'batch', 'bash', 'zsh', 'python', 'node', 'applescript', 'vbscript', 'executable', 'http', 'ai-prompt']);
const OS_TARGETS = new Set(['windows', 'macos', 'linux', 'cross-platform']);
const CATEGORIES = new Set(['backup', 'cleanup', 'monitoring', 'dev-workflow', 'data-sync', 'ai-agent', 'notification', 'media', 'system', 'other']);
const TARGETS = new Set(['windows', 'cronsole-native', 'macos', 'linux', 'claude-code', 'chatgpt', 'gemini']);
const ID_RE = /^[a-z0-9]+([_-][a-z0-9]+)*$/;
const KEY_RE = /^\w+$/;
const SHA_RE = /^[a-f0-9]{64}$/;

/** Every problem with one template, as `<id>: <what>` strings; empty when it is valid. */
export function validateTemplate(t) {
  const errs = [];
  const req = (ok, msg) => { if (!ok) errs.push(`${t?.id ?? '?'}: ${msg}`); };
  req(t.schemaVersion === '1.0', "schemaVersion must be '1.0'");
  req(typeof t.id === 'string' && ID_RE.test(t.id), 'invalid id');
  // This repo's own rule, not Cronsole's: ids are namespaced so a pack can sit beside others.
  req(typeof t.id === 'string' && t.id.startsWith('project-hub-'), "id must start with 'project-hub-'");
  req(typeof t.name === 'string' && t.name.length > 0, 'name is required');
  req(RUNTIMES.has(t.runtime), `runtime ${JSON.stringify(t.runtime)} not allowed`);
  req(OS_TARGETS.has(t.os), `os ${JSON.stringify(t.os)} not allowed`);
  req(CATEGORIES.has(t.category), `category ${JSON.stringify(t.category)} not allowed`);
  req(t.trigger?.kind === 'schedule' && String(t.trigger?.cron ?? '').trim().split(/\s+/).length === 5,
    'trigger must be a 5-field schedule');
  req(typeof t.commandTemplate === 'string' && t.commandTemplate.length > 0, 'commandTemplate is required');
  const targets = t.compatibleTargets ?? [];
  req(targets.length > 0 && targets.every((x) => TARGETS.has(x)), `compatibleTargets invalid: ${JSON.stringify(targets)}`);
  const keys = new Set();
  for (const p of t.parameters ?? []) {
    req(KEY_RE.test(String(p.key ?? '')), `bad parameter key ${JSON.stringify(p.key)}`);
    keys.add(p.key);
    req(!('default' in p) || typeof p.default === 'string', `parameter ${p.key}: default must be a string`);
    req(p.type !== 'select' || (p.options ?? []).includes(p.default ?? p.options?.[0]),
      `parameter ${p.key}: default not in options`);
  }
  // A placeholder with no parameter can never be filled; a parameter with no placeholder
  // asks the user for something nothing reads.
  const used = new Set([...String(t.commandTemplate ?? '').matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
  const diff = [...used].filter((k) => !keys.has(k)).concat([...keys].filter((k) => !used.has(k)));
  req(diff.length === 0, `placeholders and parameters differ: ${diff.sort().join(', ')}`);
  return errs;
}

/**
 * Every problem with a built registry, given its files as `{ 'index.json': text, ... }`:
 * index shape, each entry's path present and its sha256 matching those exact bytes, and
 * each pack naming only templates the index has. This is what a consumer checks on fetch.
 */
export function validateIndex(files) {
  const errs = [];
  let index;
  try { index = JSON.parse(files['index.json']); } catch (e) { return [`index.json: ${e.message}`]; }
  if (index.registryVersion !== '1.0') errs.push("index.json: registryVersion must be '1.0'");
  const sha = (rel) => createHash('sha256').update(files[rel] ?? '').digest('hex');
  const ids = new Set();
  for (const e of index.templates ?? []) {
    ids.add(e.id);
    for (const k of ['id', 'name', 'path']) if (typeof e[k] !== 'string') errs.push(`index.json: ${e.id}: ${k} missing`);
    if (!Array.isArray(e.compatibleTargets)) errs.push(`index.json: ${e.id}: compatibleTargets missing`);
    if (!(e.path in files)) errs.push(`index.json: ${e.id}: ${e.path} missing`);
    else if (!SHA_RE.test(e.sha256) || e.sha256 !== sha(e.path)) errs.push(`index.json: ${e.id}: sha256 does not match ${e.path}`);
  }
  if (!ids.size) errs.push('index.json: no templates');
  for (const p of index.packs ?? []) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(p.id)) errs.push(`index.json: pack ${p.id}: invalid id`);
    if (!p.templateIds?.length) errs.push(`index.json: pack ${p.id}: no templates`);
    for (const id of p.templateIds ?? []) if (!ids.has(id)) errs.push(`index.json: pack ${p.id}: unknown template ${id}`);
    if (!(p.path in files) || p.sha256 !== sha(p.path)) errs.push(`index.json: pack ${p.id}: sha256 does not match ${p.path}`);
  }
  return errs;
}

const dump = (obj) => JSON.stringify(obj, null, 2) + '\n';

/** The registry as `{ <path relative to registry/>: text }`. Throws on an invalid template. */
export function build(templates = TEMPLATES, pack = PACK) {
  const errors = templates.flatMap(validateTemplate);
  const ids = templates.map((t) => t.id);
  if (new Set(ids).size !== ids.length) errors.push(`duplicate template ids: ${ids.join(', ')}`);
  if (errors.length) throw new Error(`Registry validation failed:\n  ${errors.join('\n  ')}`);

  const sorted = [...templates].sort((a, b) => a.id.localeCompare(b.id));
  const sha = (text) => createHash('sha256').update(text).digest('hex');
  const files = {};
  const entries = sorted.map((t) => {
    const path = `templates/${t.id}.json`;
    files[path] = dump(t);
    return {
      id: t.id, name: t.name, description: t.description, category: t.category, tags: t.tags,
      runtime: t.runtime, os: t.os, compatibleTargets: t.compatibleTargets, path, sha256: sha(files[path]),
    };
  });
  const packPath = `packs/${pack.id}.json`;
  files[packPath] = dump({ cronsoleCatalogVersion: '1.0', pack, templates: sorted });
  const packs = [{ ...pack, templateIds: sorted.map((t) => t.id), path: packPath, sha256: sha(files[packPath]) }];
  files['index.json'] = dump({ registryVersion: '1.0', templates: entries, packs });
  return files;
}

/** Paths under `dir` (relative, `/`-separated) of every .json file there now. */
export function existingFiles(dir = OUT) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.json'));
}

/** Files that differ from a fresh build, and files a fresh build would not write. */
export function staleFiles(files, dir = OUT) {
  const stale = Object.keys(files).filter((rel) => {
    const p = join(dir, rel);
    return !existsSync(p) || readFileSync(p, 'utf8') !== files[rel];
  });
  const orphans = existingFiles(dir).filter((rel) => !(rel in files));
  return { stale, orphans };
}

function main() {
  const check = process.argv.includes('--check');
  const files = build();
  const invalid = validateIndex(files);
  if (invalid.length) throw new Error(`Built registry does not validate:\n  ${invalid.join('\n  ')}`);
  const { stale, orphans } = staleFiles(files);
  const show = (rel) => relative(ROOT, join(OUT, rel)).replaceAll('\\', '/');

  if (check) {
    for (const rel of [...stale, ...orphans]) console.log(`stale: ${show(rel)} (run node scripts/build-registry.mjs)`);
    if (!stale.length && !orphans.length) console.log(`registry: ${TEMPLATES.length} template(s), 1 pack, up to date`);
    return stale.length || orphans.length ? 1 : 0;
  }
  for (const rel of orphans) unlinkSync(join(OUT, rel));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(OUT, rel)), { recursive: true });
    writeFileSync(join(OUT, rel), text);
  }
  console.log(`registry: ${TEMPLATES.length} template(s), 1 pack -> registry/`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
