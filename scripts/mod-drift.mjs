#!/usr/bin/env node
// mod-drift: detects what changed in the installed Claude Desktop and engine since the build the mod-kit
// references were measured on, so a person or an agent knows which reference lines may be stale.
//
//   node scripts/mod-drift.mjs snapshot [--out <file>] [--asar <ion-dist.asar>] [--desktop-version <v>]
//                                       [--engine-version <v>] [--dts <claude-code.d.ts>] [--no-docs] [--offline]
//                                       [--timeout-ms <ms>] [--mod-kit-ref <ref>]
//   node scripts/mod-drift.mjs from-tsv <cds-colors.tsv> --desktop-version <v> [--dts <file>] [--out <file>]
//   node scripts/mod-drift.mjs compare <old.json> <new.json> [--json]
//   node scripts/mod-drift.mjs run [--baseline <file>] [--state <dir>] [--no-docs] [--offline] [--timeout-ms <ms>]
//   node scripts/mod-drift.mjs stale <report.json> [--refs <skill folder>]   (the reference lines each finding touches)
//
// Exit codes: 0 no change (or --help), 1 changes found, 2 usage or unreadable CLI inputs, 3 a source is missing and nothing else changed.
// A snapshot holds versions, hashes, token values, selector names, anchor status and API names. It never holds
// a file or a code excerpt from the app; the extracted bundle stays in a cache outside any Git work tree.
import { execFileSync, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { gitTreeOf, writeWhole } from './desktop-preview/asar.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const MOD_KIT_ROOT = process.env.MOD_KIT_ROOT ?? path.resolve(here, '..')
const STATE = path.join(MOD_KIT_ROOT, '.private', 'mod-drift')
export const DOC_PAGES = ['overview', 'create', 'interface', 'api', 'events', 'reference', 'test', 'troubleshoot', 'gallery']
export const DEFAULT_TIMEOUT_MS = 30_000
export const DEFAULT_FETCH_TIMEOUT_MS = 10_000
const DOC_BASE = 'https://code.claude.com/docs/en/plugins/mods/'
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex')
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
export const stable = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? sortObj(x) : x), 1) + '\n'
const cmpVer = (a, b) => { const p = (s) => s.split('.').map(Number); const [x, y] = [p(a), p(b)]; for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d } return 0 }
const isDocHash = (h) => /^[0-9a-f]{16}$/.test(h ?? '')

export class UsageError extends Error {}

function resolveTimeoutMs(raw, fallback) {
  if (raw === undefined || raw === null) return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || !(n > 0)) throw new UsageError('--timeout-ms takes milliseconds > 0')
  return Math.round(n)
}

function dtsHash(dtsPath) {
  const buf = fs.readFileSync(dtsPath)
  return sha(buf.subarray(buf.indexOf(10) + 1))
}

// ---------- sources ----------

/** Desktop's version and asar path (Windows Store install; others need --asar and --desktop-version). */
export function findDesktop(args) {
  if (args.asar) {
    if (!fs.existsSync(args.asar)) throw new UsageError(`--asar file not found: ${args.asar}`)
    return { asar: args.asar, version: args['desktop-version'] ?? 'unknown' }
  }
  if (process.platform !== 'win32') throw new Error('only the Windows Store install is found on its own; pass --asar and --desktop-version')
  const timeout = resolveTimeoutMs(args['timeout-ms'], DEFAULT_TIMEOUT_MS)
  const out = execFileSync('powershell', ['-NoProfile', '-Command', '(Get-AppxPackage -Name Claude | Select-Object -First 1 | ForEach-Object { $_.Version + "|" + $_.InstallLocation })'], { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const [version, loc] = out.split('|')
  const asar = loc && path.join(loc, 'app', 'resources', 'ion-dist.asar')
  if (!asar || !fs.existsSync(asar)) throw new Error('no Claude Desktop Store install found; pass --asar')
  return { asar, version: version.replace(/\.0$/, '') }
}

/** The engine Desktop runs: the newest folder under %APPDATA%/Claude/claude-code. */
export function findEngineVersion(args) {
  if (args['engine-version']) return args['engine-version']
  const dir = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'Claude', 'claude-code')
  const vs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((v) => /^\d+\.\d+\.\d+$/.test(v)).sort(cmpVer) : []
  return vs.at(-1) ?? null
}

/** Every claude-code.d.ts the engine wrote on this machine, by the version on its first line. */
export function findTypes() {
  const found = new Map()
  const add = (f) => {
    try {
      const v = /Written by Claude Code (\d+\.\d+\.\d+)/.exec(fs.readFileSync(f, 'utf8').slice(0, 200))?.[1]
      if (v && !found.has(v)) found.set(v, f)
    } catch {}
  }
  const ls = (d) => { try { return fs.readdirSync(d).map((x) => path.join(d, x)) } catch { return [] } }
  for (const v of ls(path.join(os.tmpdir(), 'claude', 'bundled-skills'))) for (const h of ls(v)) add(path.join(h, 'plugin-authoring', 'types', 'claude-code.d.ts'))
  for (const s of ls(path.join(os.homedir(), '.claude', 'dev-mods'))) for (const m of ls(s)) add(path.join(m, '.claude-plugin', 'types', 'claude-code', 'index.d.ts'))
  return found
}

// ---------- extractors ----------

/**
 * Every declaration of a stylesheet as [at-rule chain, selector chain, property, value].
 * Skips comments and keeps strings and escapes whole.
 */
export function cssDecls(css) {
  const rows = [], stack = []
  let buf = '', inStr = null
  const flush = (decl) => {
    const m = decl.match(/^\s*(--[\w-]+|[a-z-]+)\s*:\s*([\s\S]+?)\s*$/i)
    if (!m) return
    rows.push([stack.filter((s) => s.at).map((s) => s.head).join(' > '), stack.filter((s) => !s.at).map((s) => s.head).join(' >> '), m[1], m[2]])
  }
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (inStr) { buf += ch; if (ch === '\\') { buf += css[++i]; continue } if (ch === inStr) inStr = null; continue }
    if (ch === '/' && css[i + 1] === '*') { i = css.indexOf('*/', i + 2) + 1; if (i === 0) break; continue }
    if (ch === '\\') { buf += ch + css[++i]; continue }
    if (ch === '"' || ch === "'") { inStr = ch; buf += ch; continue }
    if (ch === '{') { const head = buf.trim(); stack.push({ head, at: head.startsWith('@') }); buf = ''; continue }
    if (ch === '}') { flush(buf); buf = ''; stack.pop(); continue }
    if (ch === ';') { flush(buf); buf = ''; continue }
    buf += ch
  }
  return rows
}

export const TOKEN_COLUMNS = ['light', 'dark', 'comfortable', 'fizzy_light', 'fizzy_dark']

/**
 * The resolved token table, one row per --cds-* name. An empty column means
 * "same as light" (dark, fizzy_light) or "same as dark or light" (fizzy_dark).
 */
export function tokensOf(css) {
  const rows = cssDecls(css).filter((r) => r[2].startsWith('--cds-'))
  const pick = (pred) => { const m = new Map(); for (const [at, sel, name, val] of rows) if (pred(at, sel) && !m.has(name)) m.set(name, val); return m }
  const layer = (...preds) => { const m = new Map(); for (const p of preds) for (const [at, sel, name, val] of rows) if (p(at, sel)) m.set(name, val); return m }
  // Desktop 19.39161 writes the base palette's list as `:where(:root),:where(:host),...`; earlier builds as one `:where(:root,:host),...`.
  const base = layer((at, sel) => at === '' && sel === ':root', (at, sel) => at === '' && /^:where\(:root(,:host)?\),/.test(sel), (at, sel) => at === '' && sel === '.cds-root')
  const dark = pick((at, sel) => at === '@media screen' && sel.startsWith('[data-mode=dark] .cds-root:not([data-mode=light])'))
  const comfy = pick((at, sel) => at === '' && (sel === '.cds-root[data-density=comfortable]' || sel === '.cds-root.cds-root[data-density=comfortable]'))
  const fizzL = pick((at, sel) => at === '' && (sel.startsWith('[data-cds-fizzy-lake~=color]:not') || sel.startsWith('.cds-root:is([data-cds-fizzy-lake~=color]') || sel.startsWith(':root[data-cds-fizzy-lake~=color]')))
  const fizzD = pick((at, sel) => at === '@media screen' && sel.startsWith('[data-mode=dark] .cds-root:is([data-cds-fizzy-lake~=color]'))
  const resolve = (v, maps, depth = 0) => (depth > 25 || v === undefined ? v : v.replace(/var\((--[\w-]+)(?:,([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (_, n, fb) => {
    let r
    for (const m of maps) if (m.has(n)) { r = m.get(n); break }
    r ??= fb?.trim()
    return r === undefined ? `var(${n})` : resolve(r, maps, depth + 1)
  }))
  const out = {}
  for (const n of [...new Set([...base.keys(), ...dark.keys(), ...comfy.keys()])].sort()) {
    const l = resolve(base.get(n), [base])
    const d = dark.has(n) || /var\(/.test(base.get(n) ?? '') ? resolve(dark.get(n) ?? base.get(n), [dark, base]) : ''
    const c = comfy.has(n) ? resolve(comfy.get(n), [comfy, base]) : ''
    const fl = fizzL.has(n) || /var\(/.test(base.get(n) ?? '') ? resolve(fizzL.get(n) ?? base.get(n), [fizzL, base]) : ''
    const fd = resolve(fizzD.get(n) ?? fizzL.get(n) ?? dark.get(n) ?? base.get(n), [fizzD, fizzL, dark, base])
    out[n] = [l ?? '', d === l ? '' : d, c, fl === l ? '' : fl, fd === (d || l) ? '' : fd]
  }
  return out
}

/** The same table read from a desktop-tokens-<version>.tsv. */
export function tokensFromTsv(text) {
  const out = {}
  for (const line of text.split(/\r?\n/).slice(1)) { const [n, ...c] = line.split('\t'); if (n) out[n] = TOKEN_COLUMNS.map((_, i) => c[i] ?? '') }
  return out
}

/** Selectors that style the engine's sites or the glass, each with a hash of its declarations. */
export function selectorsOf(cssTexts) {
  const acc = new Map()
  for (const css of cssTexts) for (const [at, sel, prop, val] of cssDecls(css)) {
    if (!/engine|epitaxy|glass/i.test(sel)) continue
    const key = at ? `${at} ${sel}` : sel
    acc.set(key, (acc.get(key) ?? '') + `${prop}:${val};`)
  }
  return Object.fromEntries([...acc].map(([k, v]) => [k, sha(v).slice(0, 16)]))
}

/** Events, `$` calls, element names per surface, and exported type names of one claude-code.d.ts. */
export function apiOf(dtsFile, ts) {
  const program = ts.createProgram([dtsFile], { noEmit: true, skipLibCheck: true, types: [], target: ts.ScriptTarget.ES2022 })
  const checker = program.getTypeChecker()
  const mod = checker.getAmbientModules().find((m) => m.name === '"claude-code"')
  if (!mod) throw new Error(`no module 'claude-code' in ${dtsFile}`)
  const exp = new Map(checker.getExportsOfModule(mod).map((s) => [s.name, s]))
  const typeOf = (name) => { const s = exp.get(name); return s && checker.getDeclaredTypeOfSymbol(s) }
  const props = (t) => (t ? checker.getPropertiesOfType(t) : [])
  const propType = (p) => checker.getTypeOfSymbol(p)
  const events = props(typeOf('EventOf')).map((p) => p.name).sort()
  const calls = []
  for (const noun of props(typeOf('EngineInterface'))) for (const m of props(propType(noun))) calls.push(`${noun.name}.${m.name}`)
  const components = []
  for (const surface of props(typeOf('Elements'))) for (const el of props(propType(surface))) components.push(`${surface.name}.${el.name}`)
  return { events, calls: calls.sort(), components: components.sort(), types: [...exp.keys()].sort() }
}

function loadTs(timeoutMs = DEFAULT_TIMEOUT_MS) {
  const req = createRequire(import.meta.url)
  try { return req('typescript') } catch {}
  const root = process.env.TYPESCRIPT_DIR ?? spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], { encoding: 'utf8', shell: process.platform === 'win32', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'] }).stdout?.trim()
  try { return req(path.join(root, 'typescript')) } catch { return null }
}

/** The nine mods pages as Markdown, normalized: line endings and trailing spaces only. */
export async function docsOf(fetcher = fetch, { timeoutMs = DEFAULT_FETCH_TIMEOUT_MS, concurrency = 4 } = {}) {
  const results = new Array(DOC_PAGES.length)
  let nextIdx = 0
  const worker = async () => {
    while (nextIdx < DOC_PAGES.length) {
      const idx = nextIdx++
      const p = DOC_PAGES[idx]
      try {
        const signal = AbortSignal.timeout(timeoutMs)
        const r = await fetcher(`${DOC_BASE}${p}.md`, { signal })
        results[idx] = [p, r.ok ? sha((await r.text()).replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim()).slice(0, 16) : `http-${r.status}`]
      } catch (err) {
        const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError'
        results[idx] = [p, timedOut ? 'fetch-timeout' : 'fetch-failed']
      }
    }
  }
  const workers = Array.from({ length: Math.min(Math.max(1, concurrency), DOC_PAGES.length) }, worker)
  await Promise.all(workers)
  return Object.fromEntries(results)
}

/** Refuses a folder inside a Git work tree, so nothing extracted can be committed by accident. */
function assertOutsideGit(dir) {
  const tree = gitTreeOf(dir)
  if (tree) throw new Error(`cache ${dir} is inside the Git work tree ${tree}`)
}

/** Resolves asar.mjs and locate.mjs from a git ref, falling back to local disk when offline/outside git (unless a ref was pinned). */
export function resolvePreviewTools(modKitRef = null, { root = MOD_KIT_ROOT, cache = path.join(os.tmpdir(), 'mod-drift-cache'), timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  assertOutsideGit(cache)
  const loadFromGit = (gitRef) => {
    const ref = execFileSync('git', ['-C', root, 'rev-parse', gitRef], { encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    const tools = path.join(cache, 'tools', ref)
    fs.mkdirSync(tools, { recursive: true })
    for (const f of ['asar.mjs', 'locate.mjs']) {
      const t = path.join(tools, f)
      if (!fs.existsSync(t)) fs.writeFileSync(t, execFileSync('git', ['-C', root, 'show', `${ref}:scripts/desktop-preview/${f}`], { timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'] }))
    }
    return { ref, asarPath: path.join(tools, 'asar.mjs'), locatePath: path.join(tools, 'locate.mjs'), source: 'git' }
  }
  if (modKitRef != null) return loadFromGit(modKitRef)
  try {
    return loadFromGit('HEAD')
  } catch {
    const localDir = path.join(root, 'scripts', 'desktop-preview')
    const asarPath = path.join(localDir, 'asar.mjs')
    const locatePath = path.join(localDir, 'locate.mjs')
    if (!fs.existsSync(asarPath) || !fs.existsSync(locatePath)) {
      throw new Error(`cannot load preview tools from git or local disk under ${localDir}`)
    }
    const ref = `local-${sha(Buffer.concat([fs.readFileSync(asarPath), fs.readFileSync(locatePath)])).slice(0, 12)}`
    return { ref, asarPath, locatePath, source: 'local' }
  }
}

/** Extracts the asar into this tool's own cache and runs mod-kit's locate.mjs on it. */
async function desktopOf({ asar, version }, modKitRef, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const cache = path.join(os.tmpdir(), 'mod-drift-cache')
  const { ref, asarPath, locatePath } = resolvePreviewTools(modKitRef, { root: MOD_KIT_ROOT, cache, timeoutMs })
  const asarSha = sha(fs.readFileSync(asar))
  const bundle = path.join(cache, 'bundle', asarSha.slice(0, 16))
  if (!fs.existsSync(path.join(bundle, 'index.html'))) {
    fs.rmSync(bundle, { recursive: true, force: true })
    const { extractAsar } = await import(pathToFileURL(asarPath).href)
    extractAsar(asar, bundle)
  }
  const v1 = path.join(bundle, 'assets', 'v1')
  let anchors, sheets
  try {
    const { locate } = await import(pathToFileURL(locatePath).href)
    const found = locate(bundle)
    anchors = Object.fromEntries([...Object.keys(found.names), 'chunks', 'shaderWorker'].map((k) => [k, k === 'shaderWorker' ? (found.shader ? 'ok' : 'missing') : 'ok']))
    sheets = found.sheets.map((s) => path.join(bundle, s))
  } catch (e) {
    const key = /anchor "([^"]+)"/.exec(e.message)?.[1] ?? (/chunks not found/.test(e.message) ? 'chunks' : 'locate')
    anchors = { [key]: 'broken' }
    const index = fs.readFileSync(path.join(bundle, 'index.html'), 'utf8')
    sheets = [...index.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => path.join(bundle, m[1]))
  }
  const linked = sheets.filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8'))
  const main = linked.map((s) => [s, s.split('--cds-').length]).sort((x, y) => y[1] - x[1])[0]?.[0] ?? ''
  const allCss = fs.readdirSync(v1).filter((f) => f.endsWith('.css') && !f.startsWith('__')).sort().map((f) => fs.readFileSync(path.join(v1, f), 'utf8'))
  return { source: { version, asarSha256: asarSha, modKitRef: ref }, tokens: tokensOf(main), selectors: selectorsOf(allCss), anchors }
}

export async function snapshot(args, { docs } = {}) {
  const timeoutMs = resolveTimeoutMs(args['timeout-ms'], DEFAULT_TIMEOUT_MS)
  const fetchTimeoutMs = resolveTimeoutMs(args['timeout-ms'], DEFAULT_FETCH_TIMEOUT_MS)
  const snap = { schema: 1, sources: {} }
  const d = findDesktop(args)
  const desk = await desktopOf(d, args['mod-kit-ref'] ?? null, { timeoutMs })
  snap.sources.desktop = desk.source
  snap.tokens = desk.tokens
  snap.selectors = desk.selectors
  snap.anchors = desk.anchors
  Object.assign(snap, apiSection(args, findEngineVersion(args), timeoutMs))
  const skipDocs = Boolean(args['no-docs'] || args.offline)
  if (!skipDocs) snap.docs = docs ?? await docsOf(fetch, { timeoutMs: fetchTimeoutMs })
  return snap
}

function apiSection(args, engine, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (args.dts && !fs.existsSync(args.dts)) throw new UsageError(`--dts file not found: ${args.dts}`)
  const types = findTypes()
  const dts = args.dts ?? (engine && types.get(engine))
  const dtsVersion = dts && /Written by Claude Code (\d+\.\d+\.\d+)/.exec(fs.readFileSync(dts, 'utf8').slice(0, 200))?.[1]
  const source = { version: engine ?? 'unknown', dtsVersion: dtsVersion ?? null, dtsSha256: dts ? dtsHash(dts) : null }
  if (!dts) return { sources_engine: source, api: null }
  const ts = loadTs(timeoutMs)
  if (!ts) return { sources_engine: { ...source, error: 'typescript not found' }, api: null }
  return { sources_engine: source, api: apiOf(dts, ts) }
}

/** A baseline built from an older measurement: tokens from a desktop-tokens-<version>.tsv, API from a d.ts. */
export function fromTsv(tsvText, args) {
  const snap = { schema: 1, sources: { desktop: { version: args['desktop-version'] ?? 'unknown', asarSha256: null, modKitRef: null } }, tokens: tokensFromTsv(tsvText), selectors: null, anchors: null }
  if (args.dts) Object.assign(snap, apiSection(args, args['engine-version'] ?? null))
  return snap
}

// ---------- comparator ----------

const PAGE = {
  source: 'skills/mod-native-guide/references/builds-and-rules.md#what-was-measured-and-what-is-installed-now',
  token: 'skills/mod-native-guide/references/desktop-tokens.md',
  selector: 'skills/mod-native-guide/references/desktop-elements.md',
  anchor: 'skills/mod-native-guide/references/desktop-preview.md#desktop-preview',
  event: 'skills/mod-native-guide/references/api-behaviour.md',
  call: 'skills/mod-native-guide/references/api-behaviour.md',
  component: 'skills/mod-native-guide/references/desktop-elements.md',
  type: 'skills/mod-native-guide/references/api-behaviour.md',
  doc: 'skills/mod-native-guide/references/doc-only.md',
}
const LABEL = { source: 'CODE', token: 'CODE', selector: 'CODE', anchor: 'CODE', event: 'DOC', call: 'DOC', component: 'DOC', type: 'DOC', doc: 'DOC' }
const pageFor = (kind, key) => (kind === 'type' && /^(Theme|Shader)/.test(key)) || (kind === 'component' && /\.Shader$/.test(key)) ? 'skills/mod-native-guide/references/themes.md' : PAGE[kind]

export function compare(a, b) {
  const findings = []
  const push = (kind, key, o, n) => findings.push({ kind, key, old: o ?? null, new: n ?? null, reference_page: pageFor(kind, key), label: LABEL[kind] })
  const missing = []
  const map = (kind, x, y) => {
    if (x == null || y == null) { missing.push(kind); return }
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const [o, n] = [x[k], y[k]]
      if (JSON.stringify(o) !== JSON.stringify(n)) push(kind, k, o, n)
    }
  }
  const list = (kind, x, y) => {
    if (x == null || y == null) { missing.push(kind); return }
    const [sx, sy] = [new Set(x), new Set(y)]
    for (const k of x) if (!sy.has(k)) push(kind, k, 'present', null)
    for (const k of y) if (!sx.has(k)) push(kind, k, null, 'present')
  }
  const sd = [a.sources?.desktop, b.sources?.desktop], se = [a.sources_engine, b.sources_engine]
  if (sd[0]?.version !== sd[1]?.version) push('source', 'desktop.version', sd[0]?.version, sd[1]?.version)
  if (se[0]?.version !== se[1]?.version) push('source', 'engine.version', se[0]?.version, se[1]?.version)
  const unread = new Set()
  if (a.tokens == null || b.tokens == null) missing.push('token')
  else {
    for (const k of new Set([...Object.keys(a.tokens), ...Object.keys(b.tokens)])) {
      const [o, n] = [a.tokens[k], b.tokens[k]]
      if (!o) { if (!k.endsWith('--mix')) push('token', k, null, n); continue }
      if (!n) { push('token', k, o, null); continue }
      TOKEN_COLUMNS.forEach((col, i) => {
        if (o[i] === n[i]) return
        if (col === 'light' && o[2] && n[i] === o[2]) return
        if (col === 'comfortable' && o[2] && n[0] === o[2]) return
        // A link one side could not follow is a value nobody read, not a change of color.
        const links = [o[i], n[i]].map((v) => /var\((--[\w-]+)/.exec(v ?? '')?.[1])
        if (Boolean(links[0]) !== Boolean(links[1])) { unread.add(links[0] ?? links[1]); return }
        push('token', `${k} ${col}`, o[i], n[i])
      })
    }
  }
  map('selector', a.selectors, b.selectors)
  map('anchor', a.anchors, b.anchors)
  for (const k of ['events', 'calls', 'components', 'types']) list(k === 'events' ? 'event' : k.slice(0, -1), a.api?.[k], b.api?.[k])
  const unreadDocs = []
  if (a.docs && b.docs) {
    for (const p of new Set([...Object.keys(a.docs), ...Object.keys(b.docs)])) {
      const [o, n] = [a.docs[p], b.docs[p]]
      // The new side's failure is listed below; a baseline that holds no copy cannot tell a change either.
      if (o !== undefined && !isDocHash(o) && isDocHash(n)) unreadDocs.push([p, o])
      if (o !== undefined && n !== undefined && (!isDocHash(o) || !isDocHash(n))) continue
      if (o !== n) push('doc', p, o, n)
    }
  } else if (a.docs || b.docs) missing.push('doc')
  for (const [k, v] of Object.entries(b.anchors ?? {})) if (v === 'broken' && !findings.some((f) => f.kind === 'anchor' && f.key === k)) push('anchor', k, null, 'broken')
  const sourceMissing = [...new Set(missing)].map((kind) => ({ kind: 'source-missing', key: kind, old: null, new: null, reference_page: PAGE[kind], label: 'UNVERIFIED' }))
  if (b.api == null) sourceMissing.push({ kind: 'source-missing', key: `engine.dts ${b.sources_engine?.version ?? ''}`.trim(), old: null, new: b.sources_engine?.error ?? 'no claude-code.d.ts written by this engine on this machine; a session that loads plugin-authoring writes one', reference_page: PAGE.event, label: 'UNVERIFIED' })
  if (unread.size) sourceMissing.push({ kind: 'source-missing', key: 'token links', old: null, new: `${unread.size} links have no value, so the colors that use them were not compared: ${[...unread].sort().slice(0, 5).join(', ')}${unread.size > 5 ? ', ...' : ''}`, reference_page: PAGE.token, label: 'UNVERIFIED' })
  for (const [p, o] of unreadDocs) sourceMissing.push({ kind: 'source-missing', key: `doc.${p}`, old: o, new: 'the baseline holds no copy of this page to compare with', reference_page: PAGE.doc, label: 'UNVERIFIED' })
  for (const [p, h] of Object.entries(b.docs ?? {})) if (!isDocHash(h)) sourceMissing.push({ kind: 'source-missing', key: `doc.${p}`, old: null, new: h, reference_page: PAGE.doc, label: 'UNVERIFIED' })
  const order = (f) => `${f.kind}\u0000${f.key}`
  findings.sort((x, y) => (order(x) < order(y) ? -1 : 1))
  return { findings, sourceMissing, code: findings.length ? 1 : sourceMissing.length ? 3 : 0 }
}

/**
 * True only when every required source is present (non-null dts hash, non-carried engine types, complete baseline,
 * valid doc hashes unless --no-docs) and matches the baseline byte for byte. Null dts never equals null dts.
 */
export function isGateUnchanged(old, gate, { noDocs = false } = {}) {
  if (!old || !gate) return false
  if (gate.desktop == null || gate.desktop !== old.sources?.desktop?.version) return false
  if (gate.asar == null || gate.asar !== old.sources?.desktop?.asarSha256) return false
  if (gate.engine == null || gate.engine !== old.sources_engine?.version) return false
  if (gate.dts == null || gate.dts !== old.sources_engine?.dtsSha256 || old.sources_engine?.carried) return false
  if (old.tokens == null || old.api == null || old.selectors == null || old.anchors == null) return false
  // The baseline itself found the preview broken, so nothing new is not good news: the full run names it again.
  if (Object.values(old.anchors).includes('broken')) return false
  if (!noDocs) {
    if (!gate.docs || !old.docs) return false
    const vals = Object.values(gate.docs)
    if (!vals.length || !vals.every(isDocHash)) return false
    if (stable(gate.docs) !== stable(old.docs)) return false
  }
  return true
}

/**
 * The snapshot the next run compares against. What the new run could not read is carried over from the old one,
 * so a failed fetch or a missing types file is compared again next time instead of being lost.
 */
export function nextLatest(old, snap) {
  const next = structuredClone(snap)
  for (const k of ['tokens', 'selectors', 'anchors']) if (next[k] == null && old[k] != null) next[k] = old[k]
  if (next.api == null && old.api != null) {
    next.api = old.api
    next.sources_engine = { ...next.sources_engine, dtsVersion: old.sources_engine?.dtsVersion ?? null, dtsSha256: old.sources_engine?.dtsSha256 ?? null, carried: true }
  }
  if (next.docs == null && old.docs != null) next.docs = structuredClone(old.docs)
  else if (next.docs && old.docs) for (const [p, h] of Object.entries(next.docs)) if (!isDocHash(h) && old.docs[p] !== undefined) next.docs[p] = old.docs[p]
  return next
}

/**
 * The reference lines each finding may make stale.
 */
export function staleLines(findings, files) {
  const lines = files.flatMap(({ file, text }) => text.split(/\r?\n/).map((t, i) => ({ file, line: i + 1, t })))
  const short = (k) => k.replace(/^--cds-/, '').split(' ')[0]
  const out = []
  for (const f of findings) {
    const name = f.kind === 'token' ? short(f.key) : f.key
    const tick = f.kind === 'doc' ? null : new RegExp('`' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[`(/ ]')
    const old = typeof f.old === 'string' && f.old.length >= 3 && f.old !== 'present' ? f.old.toLowerCase() : null
    const strong = [], mentions = []
    for (const l of lines) {
      if (f.kind === 'doc') { if (new RegExp(`^## ${name}\\b`).test(l.t)) mentions.push(l); continue }
      if (!tick.test(l.t)) continue
      const lower = l.t.toLowerCase()
      const current = old && lower.includes(old) && !lower.includes(`was \`${old}\``) && !(typeof f.new === 'string' && lower.includes(f.new.toLowerCase()))
      const removedAndSaid = f.old && f.new == null && !/\b(gone|removed|no longer|no hit|dropped)\b/i.test(l.t)
      if (current || removedAndSaid) strong.push(l)
      else mentions.push(l)
    }
    const pick = (ls) => ls.map(({ file, line, t }) => ({ file, line, text: t.length > 160 ? t.slice(0, 157) + '...' : t }))
    out.push({ ...f, strong: pick(strong), mentions: pick(mentions), obs: strong.some((l) => /\bOBS\b/.test(l.t)) })
  }
  return out
}

export function reportMd(a, b, r) {
  const v = (s) => `Desktop ${s.sources?.desktop?.version ?? '?'}, engine ${s.sources_engine?.version ?? '?'} (types ${s.sources_engine?.dtsVersion ?? 'none'})`
  const lines = [`# mod-drift report`, '', `Old: ${v(a)}`, `New: ${v(b)}`, '', `Findings: ${r.findings.length}. Missing sources: ${r.sourceMissing.length}. Exit ${r.code}.`, '']
  const byKind = Object.groupBy(r.findings, (f) => f.kind)
  for (const [kind, fs_] of Object.entries(byKind)) {
    lines.push(`## ${kind} (${fs_.length}, ${fs_[0].label})`, '')
    for (const f of fs_) lines.push(`- \`${f.key}\`: ${JSON.stringify(f.old)} -> ${JSON.stringify(f.new)} (${f.reference_page})`)
    lines.push('')
  }
  if (r.sourceMissing.length) { lines.push('## missing sources', ''); for (const f of r.sourceMissing) lines.push(`- ${f.key}: ${f.new ?? 'one side has no data'}`); lines.push('') }
  return lines.join('\n')
}

// ---------- cli ----------

function parse(argv) {
  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        out: { type: 'string' },
        asar: { type: 'string' },
        'desktop-version': { type: 'string' },
        'engine-version': { type: 'string' },
        dts: { type: 'string' },
        'no-docs': { type: 'boolean', default: false },
        offline: { type: 'boolean', default: false },
        'timeout-ms': { type: 'string' },
        'mod-kit-ref': { type: 'string' },
        json: { type: 'boolean', default: false },
        baseline: { type: 'string' },
        state: { type: 'string' },
        refs: { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
      },
      allowPositionals: true,
      strict: true,
    })
  } catch (err) {
    throw new UsageError(err.message)
  }
  if (parsed.values['timeout-ms'] !== undefined) resolveTimeoutMs(parsed.values['timeout-ms'], DEFAULT_TIMEOUT_MS)
  return { ...parsed.values, _: parsed.positionals }
}

function readTextUsage(f, label) {
  if (!f) throw new UsageError(`missing ${label}`)
  try { return fs.readFileSync(f, 'utf8') } catch (err) { throw new UsageError(`cannot read ${label} ${f}: ${err.message}`) }
}

function readJsonUsage(f, label) {
  const text = readTextUsage(f, label)
  let parsed
  try { parsed = JSON.parse(text) } catch (err) { throw new UsageError(`invalid JSON in ${label} ${f}: ${err.message}`) }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new UsageError(`${label} ${f} must be a JSON object`)
  return parsed
}

const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); writeWhole(f, s) }

async function main() {
  const args = parse(process.argv.slice(2))
  if (args.help) {
    const head = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].replace(/^#!.*\r?\n/, '').replace(/^\/\/ ?/gm, '')
    process.stdout.write(head)
    return 0
  }
  const [cmd, ...rest] = args._
  if (cmd === 'snapshot') {
    if (rest.length) throw new UsageError(`snapshot takes no positional arguments, got: ${rest.join(' ')}`)
    const s = stable(await snapshot(args))
    args.out ? write(args.out, s) : process.stdout.write(s)
    return 0
  }
  if (cmd === 'from-tsv') {
    if (rest.length !== 1) throw new UsageError('usage: mod-drift.mjs from-tsv <cds-colors.tsv> --desktop-version <v> [--dts <file>] [--out <file>]')
    if (!args['desktop-version']) throw new UsageError('from-tsv requires --desktop-version <v>')
    const s = stable(fromTsv(readTextUsage(rest[0], 'TSV file'), args))
    args.out ? write(args.out, s) : process.stdout.write(s)
    return 0
  }
  if (cmd === 'compare') {
    if (rest.length !== 2) throw new UsageError('usage: mod-drift.mjs compare <old.json> <new.json> [--json]')
    const a = readJsonUsage(rest[0], 'old snapshot')
    const b = readJsonUsage(rest[1], 'new snapshot')
    const r = compare(a, b)
    process.stdout.write(args.json ? stable(r) : reportMd(a, b, r))
    return r.code
  }
  if (cmd === 'stale') {
    if (rest.length !== 1) throw new UsageError('usage: mod-drift.mjs stale <report.json> [--refs <skill folder>]')
    const report = readJsonUsage(rest[0], 'report')
    if (!Array.isArray(report.findings)) throw new UsageError(`report ${rest[0]} has no findings array`)
    const dir = args.refs ?? path.join(MOD_KIT_ROOT, 'skills', 'mod-native-guide')
    const refsDir = path.join(dir, 'references')
    if (!fs.existsSync(refsDir)) throw new UsageError(`references folder not found: ${refsDir}`)
    const skillMd = path.join(dir, 'SKILL.md')
    const md = [
      ...(fs.existsSync(skillMd) ? [skillMd] : []),
      ...fs.readdirSync(refsDir).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(refsDir, f)),
    ]
    const files = md.map((f) => ({ file: path.relative(dir, f).split(path.sep).join('/'), text: fs.readFileSync(f, 'utf8') }))
    const rows = staleLines(report.findings, files)
    process.stdout.write(stable({ strong: rows.filter((r) => r.strong.length).length, mentionsOnly: rows.filter((r) => !r.strong.length && r.mentions.length).length, untouched: rows.filter((r) => !r.strong.length && !r.mentions.length).length, needsCapture: rows.filter((r) => r.obs).length, rows }))
    return 0
  }
  if (cmd === 'run') {
    if (rest.length) throw new UsageError(`run takes no positional arguments, got: ${rest.join(' ')}`)
    const timeoutMs = resolveTimeoutMs(args['timeout-ms'], DEFAULT_TIMEOUT_MS)
    const fetchTimeoutMs = resolveTimeoutMs(args['timeout-ms'], DEFAULT_FETCH_TIMEOUT_MS)
    const skipDocs = Boolean(args['no-docs'] || args.offline)
    const state = args.state ?? STATE
    const last = path.join(state, 'latest.json')
    const baseline = args.baseline ?? last
    if (!fs.existsSync(baseline)) throw new UsageError(`no baseline at ${baseline}; run snapshot --out ${last} first`)
    const old = readJsonUsage(baseline, 'baseline')
    const d = findDesktop(args), engine = findEngineVersion(args)
    if (args.dts && !fs.existsSync(args.dts)) throw new UsageError(`--dts file not found: ${args.dts}`)
    const types = findTypes()
    const dts = args.dts ?? (engine && types.get(engine))
    const fetchedDocs = skipDocs ? old.docs : await docsOf(fetch, { timeoutMs: fetchTimeoutMs })
    const gate = {
      desktop: d.version,
      asar: sha(fs.readFileSync(d.asar)),
      engine,
      dts: dts ? dtsHash(dts) : null,
      docs: fetchedDocs,
    }
    if (isGateUnchanged(old, gate, { noDocs: skipDocs })) {
      console.log(`no change since ${baseline}: Desktop ${gate.desktop}, engine ${gate.engine}`)
      return 0
    }
    const snap = await snapshot(args, { docs: skipDocs ? undefined : fetchedDocs })
    const r = compare(old, snap)
    const tag = `${snap.sources.desktop.version}-${snap.sources_engine.version}`
    write(path.join(state, 'snapshots', `${tag}.json`), stable(snap))
    write(path.join(state, 'reports', `${tag}.json`), stable(r))
    write(path.join(state, 'reports', `${tag}.md`), reportMd(old, snap, r))
    write(last, stable(nextLatest(old, snap)))
    console.log(`${r.findings.length} findings, ${r.sourceMissing.length} missing sources: ${path.join(state, 'reports', `${tag}.md`)}`)
    return r.code
  }
  throw new UsageError('usage: mod-drift.mjs snapshot|from-tsv|compare|stale|run (use --help for details)')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (c) => { process.exitCode = c },
    (e) => { console.error(`mod-drift: ${e.message}`); process.exitCode = e instanceof UsageError ? 2 : 3 }
  )
}
