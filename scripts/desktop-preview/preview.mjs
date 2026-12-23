#!/usr/bin/env node
// Desktop preview: draws a mod tree, a live mod folder, and optionally a theme, with the code and stylesheets of the
// Claude Desktop app installed on this computer, in a loopback page, and saves PNGs and a measurement + diagnostic report.
// Each run extracts the app's renderer into a cache folder outside any Git work tree. No byte of the app is shipped
// with Mod Kit or written into a repository.
//
// usage: node preview.mjs [--plugin <mod dir> [--cwd <dir>] [--pane <id>] [--props <json|file>]
//                          [--press <key>]... [--input <key=text>]... [--submit <key[=text]>]...
//                          [--select <key=val>]... [--pointer <x,y>]... [--step-frames] [--no-shader] [--settle <ms>]]
//                         [--tree <tree.json>] [--site pane|rail|band|footer|message|tool|theme]
//                         [--plugin <mod dir> --site beside (names the cell; draws none)]
//                         [--site transcript (--rows <rows.json> | --from-jsonl <session.jsonl> [--last <n>])]
//                         [--theme <theme.json>] [--settings user]
//                         [--timeline <timeline.json> | --times <ms,ms,...>] [--reduced-motion] [--video]
//                         [--hover <key|text|selector>] [--crop [padPx]]
//                         [--shots <dir>] [--modes light,dark] [--size 1628x1348]
//                         [--asar <ion-dist.asar>] [--cache <dir>] [--port <n>]
//                         [--shader <plugin dir> [--frames <n,n,...> | --click <x,y,tMs[,holdMs[,upX,upY]]> | --measure <ms>]]
//                         [--test <test file> [--pair] --shots <dir>]
//                         [--preflight] [--json]
// With --preflight it checks Desktop, cache, that it can read this build's drawing code, browser, Claude CLI and ffmpeg
// readiness and exits 0 (ok) or 1 (blocked).
// With --json it emits one structured JSON report on stdout (or { ok: false, error: { code, message, fix_hint } } on errors).
// With --shots it captures each mode and exits; without it, it serves until stopped.
// With --test it runs `claude plugin test` on a temporary copy of the mod with that one test file, rewritten to print each
// tree the test mounts and, after each session trigger the test fires, the trees that changed, the mod's theme calls
// and the transcript rows the test asked, and draws every desktop tree, theme and transcript in light and dark in one
// browser session, with a contact sheet that lists each step, or "no visible effect".
// With --plugin it attaches to `claude -p` over stream-json with no user message (no model turn), runs the mod's real
// hooks, applies any --press/--input/--submit/--select/--pointer actions in order, and looks at every place the mod draws:
// one line for each place says what it saw or why there is nothing to see, `not looked at:` names what it cannot draw,
// and `next:` the flags that show the rest. A flag that names one place (--site, --pane, --props, --hover) or plays one
// (--timeline, --times, --step-frames, --frames, --click, --measure) draws that one alone.
// With --timeline, --times or --step-frames it captures one PNG per frame, with every animation paused at the frame's time.
// With --shader (or --plugin on a theme whose Backdrop returns a Shader) it plays the Shader in the app's own worker.
// Exit codes: 0 it saw something and nothing failed (or --help); 1 a hook failed, the mod did not load, there was nothing
// to look at, Desktop refused what the mod gave it, or a picture is missing; 2 CLI usage or invalid input error.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { asarMark, extractAsar, extractWhole, gitTreeOf } from './asar.mjs'
import { capture, findBrowser, killTree, letGo, removeDir, tempDir } from './capture.mjs'
import { LOCATOR_HASH, locate } from './locate.mjs'
import { settleRows } from './page/answers.mjs'
import { THEME, controlKeys, declaredPlaces, engineFailures, groupRows, isBlank, loadingWords, modLog, modProcesses, nextSteps, outcome, placeFile, placeLine, placeName, placeState, uniqueFailures, unseenPlaces } from './places.mjs'
import { ROW_COMPONENTS, parseLast, readRows, rowsFromJsonl } from './rows.mjs'
import { readSettings } from './settings.mjs'
import { resolveClaude, resolveWindowsBin } from '../mod-check.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const PAGE = path.join(here, 'page')
export const SITES = ['pane', 'rail', 'band', 'footer', 'beside', 'message', 'tool', 'theme', 'transcript']
export class UsageError extends Error {}
const cmpVer = (a, b) => { const p = (s) => s.split('.').map(Number); const [x, y] = [p(a), p(b)]; for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d } return 0 }
const waitExit = (p, ms = 500) => !p.pid || p.exitCode !== null || p.signalCode !== null ? Promise.resolve() : new Promise((ok) => { const t = setTimeout(ok, ms); t.unref?.(); p.once('exit', () => { clearTimeout(t); ok() }) })

/** Fast Windows Store Appx lookup through HKCU AppModel Repository (~25 ms vs ~1 s for PowerShell Get-AppxPackage). */
function findWindowsStoreAsar() {
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages', '/f', 'Claude_', '/k'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const keys = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('HKEY_'))
    const parsed = keys.map((k) => ({ key: k, version: /Claude_([\d.]+)_/.exec(k)?.[1] ?? '0' })).sort((a, b) => cmpVer(b.version, a.version))
    for (const { key, version } of parsed) {
      const sub = execFileSync('reg', ['query', key, '/v', 'PackageRootFolder'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      const loc = /PackageRootFolder\s+REG_SZ\s+(.+)/.exec(sub)?.[1]?.trim()
      const asar = loc && path.join(loc, 'app', 'resources', 'ion-dist.asar')
      if (asar && fs.existsSync(asar)) return { asar, version }
    }
  } catch {}
  return null
}

/** The installed renderer archive and the app version. The Windows Store install is verified; others are not. */
export function findAsar(given) {
  if (given) {
    if (!fs.existsSync(given)) throw new UsageError(`not found: ${given}`)
    return { asar: given, version: /Claude_([\d.]+)_/.exec(given)?.[1] ?? `given-${Math.round(fs.statSync(given).mtimeMs)}` }
  }
  if (process.platform === 'win32') {
    const fast = findWindowsStoreAsar()
    if (fast) return fast
    const out = execFileSync('powershell', ['-NoProfile', '-Command', '(Get-AppxPackage -Name Claude | Select-Object -First 1 | ForEach-Object { $_.Version + "|" + $_.InstallLocation })'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    const [version, loc] = out.split('|')
    const asar = loc && path.join(loc, 'app', 'resources', 'ion-dist.asar')
    if (!asar || !fs.existsSync(asar)) throw new Error('No Microsoft Store install of Claude Desktop found. Pass --asar <path to ion-dist.asar>')
    return { asar, version }
  }
  if (process.platform === 'darwin') {
    // Not verified: the usual Electron layout of /Applications/Claude.app.
    const asar = '/Applications/Claude.app/Contents/Resources/ion-dist.asar'
    if (!fs.existsSync(asar)) throw new Error(`Not found: ${asar}. Pass --asar <path to ion-dist.asar>`)
    const plist = '/Applications/Claude.app/Contents/Info.plist'
    const version = fs.existsSync(plist) ? /CFBundleShortVersionString<\/key>\s*<string>([^<]+)/.exec(fs.readFileSync(plist, 'utf8'))?.[1] : null
    return { asar, version: version ?? 'unknown' }
  }
  throw new Error(`No known Claude Desktop install on ${process.platform}. Pass --asar <path to ion-dist.asar>`)
}

/** Refuses a cache inside a Git work tree, so no extracted file can be committed by accident. */
export function assertOutsideGit(dir) {
  let tree
  try { tree = gitTreeOf(dir) } catch (e) { throw new UsageError(`cache ${dir}: ${e.message}; pick a --cache folder on a drive this computer has`) }
  if (tree) throw new UsageError(`cache ${dir} is inside the Git work tree ${tree}; pick a --cache outside any repository`)
}

/** How many of the app's files a copy holds where the page reads them, without the preview's own. */
const filesIn = (bundle) => ['assets', 'assets/v1'].reduce((n, d) => { try { return n + fs.readdirSync(path.join(bundle, d)).filter((f) => !f.startsWith('__preview-')).length } catch { return n } }, 0)

/**
 * Extracts the renderer once per archive and reuses the locator output while its hash and patched files match. The copy
 * keeps the mark of the archive it came from (asarMark), since an update can keep the path, and a --cache folder its
 * name: a copy of another archive is made again, and so is one that lost a file, as to a cleaner of temporary files. Only
 * a copy this preview made is ever replaced: one it marked, or one in its own folder of the temp folder, where a stopped
 * run can leave a copy with no mark.
 */
export function prepareBundle({ asar, version, cache, extract = extractAsar }) {
  const isNamed = cache !== undefined && cache !== null
  cache = path.resolve(cache ?? path.join(os.tmpdir(), 'mod-kit-desktop-preview', version))
  assertOutsideGit(cache)
  const bundle = path.join(cache, 'bundle'), markFile = '__preview-source.txt'
  const source = asarMark(asar), mark = (dir) => `${source}, ${filesIn(dir)} files`
  const isWhole = (dir) => fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, markFile)) && fs.readFileSync(path.join(dir, markFile), 'utf8') === mark(dir)
  if (!isWhole(bundle)) {
    const isOurs = !isNamed || [markFile, '__preview-names.json'].some((f) => fs.existsSync(path.join(bundle, f)))
    if (fs.existsSync(bundle) && !isOurs && fs.readdirSync(bundle).length) throw new UsageError(`${bundle} is not a copy this preview made, so it stays as it is; pick another --cache folder`)
    extractWhole(asar, bundle, isWhole, (archive, out) => { extract(archive, out); fs.writeFileSync(path.join(out, markFile), mark(out)) })
  }
  const namesFile = path.join(bundle, '__preview-names.json')
  if (fs.existsSync(namesFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(namesFile, 'utf8'))
      const v1 = path.join(bundle, 'assets', 'v1')
      const ok = cached.locatorHash === LOCATOR_HASH
        && fs.existsSync(path.join(v1, '__preview-engine.js'))
        && fs.existsSync(path.join(v1, '__preview-sites.js'))
        && (!cached.shader?.metrics || fs.existsSync(path.join(bundle, `.${cached.shader.metrics}`)))
        && (!cached.themeStyle?.patched || fs.existsSync(path.join(bundle, `.${cached.themeStyle.patched}`)))
        && (!cached.wire?.patched || fs.existsSync(path.join(bundle, `.${cached.wire.patched}`)))
        && (!cached.ground?.patched || fs.existsSync(path.join(bundle, `.${cached.ground.patched}`)))
      if (ok) return { cache, bundle, found: cached }
    } catch {}
  }
  return { cache, bundle, found: locate(bundle) }
}

/** The node a file or a frame gives, bare or under `tree`; null when it gives none. */
const treeIn = (t) => (t?.type ? t : t?.tree ?? null)
const isNode = (n) => ['string', 'number'].includes(typeof n) || Array.isArray(n) || typeof n?.type === 'string'

/** Reads the inputs: a tree file holds a node or { tree }, a theme file holds the $.theme.set argument plus an optional backdropTree. */
export function readInput({ tree, site, theme, settings, timeline, times, from = null }) {
  const json = (f, flag) => {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { throw new UsageError(`${flag}: cannot read or parse ${f}: ${e.message}`) }
  }
  if (settings !== undefined && settings !== null && settings !== 'user') throw new UsageError(`--settings takes "user", not ${settings}`)
  const tl = timeline ? json(timeline, '--timeline') : null
  if (timeline && (!tl || typeof tl !== 'object' || Array.isArray(tl))) throw new UsageError(`--timeline: ${timeline} holds no timeline; it takes { "frames": [{ "t": 0, "tree": <node> }] }`)
  site = site ?? tl?.site ?? 'pane'
  if (tl && site === 'transcript') throw new UsageError('--timeline takes no site transcript: a transcript draws the rows a mod is asked for, with --plugin and --rows or --from-jsonl')
  if (site === 'beside' && (tl || (times !== undefined && times !== null))) throw new UsageError('--timeline and --times take no site beside: the preview names the cell a mod draws beside the prompt, and draws none')
  if (!SITES.includes(site)) throw new UsageError(`--site must be one of ${SITES.join(', ')}, not ${site}`)
  const given = tree ? treeIn(json(tree, '--tree')) : null
  if (tree && !isNode(given)) throw new UsageError(`--tree: ${tree} holds no tree; it takes a node such as { "type": "Box", "children": [] }, or { "tree": <that node> }`)
  const input = { tree: given, site, theme: theme ? json(theme, '--theme') : null, settings: settings === 'user' ? readSettings() : null }
  const start = { tree: from?.tree ?? input.tree, theme: from?.theme ?? input.theme }
  if (tl) input.frames = resolveTimeline({ ...start, ...tl })
  else if (times !== undefined && times !== null) input.frames = resolveTimeline({ ...start, frames: parseTimes(times).map((t) => ({ t })) })
  return input
}

/**
 * Resolves a timeline into one full input per frame. A frame holds `t`, ms on the mod's clock, and `tree` or `theme`
 * when they changed; what it leaves out carries over. A tree that differs from the one before is a redraw, which
 * restarts every animation, so `svgTime` counts from the tree's last change. One given again unchanged is no redraw.
 * A `tree` of null is a mod that draws nothing then, and its frame says so with `blank`; anything else that is no node is
 * a mistake, never an empty picture.
 */
export function resolveTimeline({ tree = null, theme = null, frames }) {
  if (!Array.isArray(frames) || frames.length === 0) throw new UsageError('a timeline needs a non-empty frames list')
  const refuse = (where) => { throw new UsageError(`${where}: tree holds no tree; it takes a node such as { "type": "Box", "children": [] }, or null for nothing drawn`) }
  if (tree !== null && !isNode(tree)) refuse('timeline')
  let since = 0 // a tree given outside the frames is drawn at 0
  let isGiven = false
  return frames.map((f, i) => {
    if (!f || typeof f !== 'object') throw new UsageError(`frame ${i}: must be an object`)
    if (!Number.isFinite(f.t) || f.t < 0 || (i > 0 && f.t < frames[i - 1].t)) throw new UsageError(`frame ${i}: t must be a number of ms, 0 or more, not below the frame before`)
    if ('tree' in f) {
      const next = treeIn(f.tree)
      if (f.tree !== null && !isNode(next)) refuse(`frame ${i}`)
      isGiven = true
      if (JSON.stringify(next) !== JSON.stringify(tree)) { tree = next; since = f.t }
    }
    if ('theme' in f) theme = f.theme
    return { t: f.t, svgTime: f.t - since, tree, theme, ...(isGiven && tree === null && { blank: true }) }
  })
}

/** --size: WxH in CSS px, whole numbers from 100 to 8192. */
export function parseSize(text) {
  const m = /^(\d+)x(\d+)$/.exec(String(text ?? '').trim())
  const w = m ? Number(m[1]) : NaN, h = m ? Number(m[2]) : NaN
  if (!(w >= 100 && w <= 8192 && h >= 100 && h <= 8192)) throw new UsageError(`--size takes WxH whole pixels from 100 to 8192, such as 1628x1348; not ${text}`)
  return [w, h]
}

/** --port: whole TCP port from 0 to 65535. */
export function parsePort(text) {
  const s = String(text ?? '').trim()
  const n = /^\d+$/.test(s) ? Number(s) : NaN
  if (!(n >= 0 && n <= 65535)) throw new UsageError(`--port takes a whole number from 0 to 65535; not ${text}`)
  return n
}

/** --modes: comma-separated distinct values from light, dark. */
export function parseModes(text) {
  const parts = String(text ?? '').split(',').map((s) => s.trim())
  if (!parts.length || parts.some((m) => m !== 'light' && m !== 'dark') || new Set(parts).size !== parts.length) {
    throw new UsageError(`--modes takes distinct values from light, dark (such as light,dark); not ${text}`)
  }
  return parts
}

/** --crop [padPx]: whole padding pixels from 0 to 2000 (default 24 when omitted). */
export function parseCrop(text) {
  const s = String(text ?? '').trim()
  const n = /^\d+$/.test(s) ? Number(s) : NaN
  if (!(n >= 0 && n <= 2000)) throw new UsageError(`--crop takes a whole number of px from 0 to 2000; not ${text}`)
  return n
}

/** The longest a run waits for a mod to finish drawing when no --settle is given. */
const MAX_SETTLE_MS = 12000
const MAX_VIDEO_MS = 600000
/** --settle: whole milliseconds from 0 to 60000 (0 turns settle polling off). */
export function parseSettle(text) {
  const s = String(text ?? '').trim()
  const n = /^\d+$/.test(s) ? Number(s) : NaN
  if (!(n >= 0 && n <= 60000)) throw new UsageError(`--settle takes whole milliseconds from 0 to 60000 (0 turns it off); not ${text}`)
  return n
}

/** --times: comma-separated non-decreasing finite ms timestamps, 0 or more. */
export function parseTimes(text) {
  const raw = String(text ?? '').trim()
  const parts = raw ? raw.split(',').map((s) => s.trim()) : []
  if (!parts.length || parts.some((s) => !/^\d+(\.\d+)?$/.test(s))) {
    throw new UsageError(`--times takes non-decreasing ms numbers 0 or more, such as 0,250,500; not ${text}`)
  }
  const list = parts.map(Number)
  if (list.some((n, i) => !Number.isFinite(n) || (i > 0 && n < list[i - 1]))) {
    throw new UsageError(`--times takes non-decreasing ms numbers 0 or more, such as 0,250,500; not ${text}`)
  }
  return list
}

/** Resolves a CLI command without a shell on Windows (unwrapping .cmd shims to node + entrypoint or target .exe). */
export function tryResolveCommand(command = ['claude'], opts) {
  const [rawCmd, ...pre] = command
  if (!rawCmd) return null
  const isClaude = rawCmd === 'claude' || path.basename(rawCmd).toLowerCase() === 'claude.cmd'
  const resolved = rawCmd === 'claude'
    ? resolveClaude(opts)
    : resolveWindowsBin(rawCmd, isClaude ? ['node_modules', '@anthropic-ai', 'claude-code', 'cli.js'] : null, opts)
  if (!resolved) return null
  return [resolved.cmd, ...resolved.prefix, ...pre]
}

export function resolveCommand(command = ['claude'], opts) {
  const resolved = tryResolveCommand(command, opts)
  if (!resolved) {
    const err = new Error(`\`${command[0]}\` is not on PATH or cannot be unwrapped without a shell; install Claude Code or pass an executable path`)
    err.code = 'CLAUDE_NOT_FOUND'
    err.fix_hint = 'Install Claude Code and ensure `claude` is on PATH'
    throw err
  }
  return resolved
}

const VALUE_FLAGS = new Set([
  'plugin', 'cwd', 'pane', 'props', 'settle', 'tree', 'site', 'theme', 'settings',
  'timeline', 'times', 'hover', 'shots', 'modes', 'size', 'asar', 'cache', 'port',
  'shader', 'frames', 'click', 'measure', 'test', 'rows', 'from-jsonl', 'last',
])
const ACTION_FLAGS = new Set(['press', 'input', 'submit', 'select', 'pointer'])
const BOOL_FLAGS = new Set(['step-frames', 'no-shader', 'reduced-motion', 'video', 'pair', 'preflight', 'json'])

/** Strict CLI flag parser: rejects unknown flags, stray positional args, missing values, and invalid --crop values. */
export function parseCliArgs(argv) {
  const values = new Map()
  const flags = new Set()
  let crop = null
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]
    if (tok === '--help' || tok === '-h') return { help: true, values, flags, crop }
    if (!tok.startsWith('--')) throw new UsageError(`unexpected argument: ${tok}`)
    const name = tok.slice(2)
    if (name === 'crop') {
      flags.add('crop')
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) { crop = parseCrop(next); i++ }
      else crop = 24
      continue
    }
    if (BOOL_FLAGS.has(name)) { flags.add(name); continue }
    if (ACTION_FLAGS.has(name)) {
      flags.add(name)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) throw new UsageError(`${tok} needs a value`)
      i++
      continue
    }
    if (VALUE_FLAGS.has(name)) {
      flags.add(name)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) {
        if (name === 'test') throw new UsageError('--test needs a *.test.ts or *.test.tsx file')
        if (name === 'rows' || name === 'from-jsonl') throw new UsageError(`--${name} needs a file`)
        throw new UsageError(`${tok} needs a value`)
      }
      values.set(name, next)
      i++
      continue
    }
    throw new UsageError(`unknown flag: ${tok}`)
  }
  return { help: false, values, flags, crop }
}

/** --frames: frame numbers after the Shader's first drawn frame, whole, 0 or more, each once. */
export function parseFrames(text) {
  const parts = text.split(',').map((s) => s.trim()), list = parts.map(Number)
  if (parts.some((s) => !/^\d+$/.test(s)) || new Set(list).size !== list.length) throw new UsageError(`--frames takes distinct whole frame numbers, 0 or more, such as 0,30,60; not ${text}`)
  return list
}

/**
 * --click: x,y in CSS px of the stage, tMs on the page clock, an optional holdMs, and an optional release point
 * upX,upY (x,y when left out), each a number 0 or more.
 */
export function parseClick(text) {
  const parts = text.split(',').map((s) => s.trim())
  if (![3, 4, 6].includes(parts.length) || parts.some((s) => !/^\d+(\.\d+)?$/.test(s))) throw new UsageError(`--click takes x,y,tMs, x,y,tMs,holdMs or x,y,tMs,holdMs,upX,upY, numbers 0 or more, such as 480,300,2000,100; not ${text}`)
  const [x, y, t, hold = 100, upX = x, upY = y] = parts.map(Number)
  return { x, y, t, hold, upX, upY }
}

/** Ordered interactive actions from argv: --press <key>, --input <key=text>, --submit <key[=text]>, --select <key=val>, --pointer <x,y>. */
export function parseActions(argv) {
  const actions = []
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i], val = argv[i + 1]
    if (!['--press', '--input', '--submit', '--select', '--pointer'].includes(flag)) continue
    if (val === undefined || val.startsWith('--')) throw new UsageError(`${flag} needs a value`)
    i++
    if (flag === '--press') {
      const at = val.indexOf('@')
      actions.push(at > 0 ? { kind: 'press', key: val.slice(0, at), href: val.slice(at + 1) } : { kind: 'press', key: val })
    } else if (flag === '--input' || flag === '--select') {
      const eq = val.indexOf('=')
      if (eq <= 0) throw new UsageError(`${flag} takes key=value, not ${val}`)
      actions.push({ kind: flag.slice(2), key: val.slice(0, eq), value: val.slice(eq + 1) })
    } else if (flag === '--submit') {
      const eq = val.indexOf('=')
      actions.push(eq > 0 ? { kind: 'submit', key: val.slice(0, eq), value: val.slice(eq + 1) } : { kind: 'submit', key: val, value: null })
    } else if (flag === '--pointer') {
      const raw = val.split(',').map((s) => s.trim())
      const parts = raw.map(Number)
      if (raw.length !== 2 || raw.some((s) => !/^\d+(\.\d+)?$/.test(s)) || parts.some((n) => !Number.isFinite(n) || n < 0)) throw new UsageError(`--pointer takes x,y numbers 0 or more (0..1 stage fraction or CSS px), not ${val}`)
      actions.push({ kind: 'pointer', x: parts[0], y: parts[1] })
    }
  }
  return actions
}

/**
 * The ui.pointer data the app would send for this press, as Desktop 6.28899.6 decides it (chunk c4dc8d9c8-*): a click
 * only when the release comes within 400 ms and 8 px of the press and inside the stage, with x and y the release
 * point as fractions of the stage rounded to 1/64. `data` is null when the app sends none, and `why` says which rule.
 */
export function clickPayload({ x, y, hold, upX = x, upY = y }, stage) {
  if (!(Number.isFinite(stage?.width) && stage.width > 0 && Number.isFinite(stage?.height) && stage.height > 0)) {
    return { data: null, why: 'invalid stage size' }
  }
  const fx = upX / stage.width, fy = upY / stage.height
  const why = hold > 400 ? `held ${hold} ms, over 400` : Math.hypot(upX - x, upY - y) > 8 ? `moved ${Math.round(Math.hypot(upX - x, upY - y) * 100) / 100} px, over 8` : Math.min(fx, fy) < 0 || Math.max(fx, fy) > 1 ? 'released outside the stage' : null
  return why ? { data: null, why } : { data: { type: 'click', x: Math.round(fx * 64) / 64, y: Math.round(fy * 64) / 64 }, why: null }
}

/**
 * The ffmpeg concat list that shows each frame until the next one's t; the last frame keeps the gap before it.
 * Each frame repeats once per tick, the largest step that divides every gap, at most 60 a second, so a fixed frame
 * rate holds every gap exactly; ffmpeg drops a lone entry's duration otherwise. `seconds` is the length to cut at.
 */
export function concatList(files, times) {
  const gaps = times.map((t, i) => (i + 1 < times.length ? times[i + 1] - t : times.length > 1 ? t - times[i - 1] : 1000) || 1)
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const tick = Math.max(gaps.reduce(gcd), 1000 / 60)
  const line = (f) => `file '${f.replaceAll('\\', '/').replaceAll("'", "'\\''")}'\nduration ${(tick / 1000).toFixed(6)}`
  const body = files.flatMap((f, i) => Array.from({ length: Math.max(1, Math.round(gaps[i] / tick)) }, () => line(f)))
  return { list: `${[...body, body.at(-1).split('\n')[0]].join('\n')}\n`, fps: 1000 / tick, seconds: (body.length * tick) / 1000 }
}

/** Joins one mode's frames into an MP4 with ffmpeg from the PATH; returns null when there is none. */
export function makeVideo(files, times, out) {
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) return null
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-kit-preview-video-')), list = path.join(work, 'frames.txt')
  const { list: text, fps, seconds } = concatList(files.map((f) => path.resolve(f)), times)
  let r
  try {
    fs.writeFileSync(list, text)
    r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'format=yuv420p', '-fps_mode', 'cfr', '-r', String(fps), '-t', String(seconds), out], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000 })
  } finally { fs.rmSync(work, { recursive: true, force: true }) }
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.error?.message ?? r.stderr).trim().slice(0, 400)}`)
  return out
}

/** Whether a folder is another one or lies inside it. A drive's root holds everything on the drive. */
export const liesIn = (inner, outer) => {
  const way = path.relative(outer, inner)
  return way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way)
}

/**
 * Copies a mod folder for a run to work on. A link becomes a copy of what it points to, so nothing written or removed in
 * the copy reaches the person's files; one that points nowhere, or back at a folder the copy is inside of, is left out.
 */
export function copyMod(from, to) {
  // For each folder on the way down, the real folders it lies in: a link back to one of them would never end.
  const inside = new Map([[path.resolve(from), [fs.realpathSync(from)]]])
  const isKept = (f) => {
    if (/[\\/](\.git|node_modules)$/.test(f)) return false
    let real, isFolder
    try { real = fs.realpathSync(f); isFolder = fs.statSync(real).isDirectory() } catch { return false }
    if (!isFolder) return true
    const above = inside.get(path.dirname(path.resolve(f))) ?? []
    if (above.some((a) => liesIn(a, real))) return false
    inside.set(path.resolve(f), [...above, real])
    return true
  }
  fs.cpSync(from, to, { recursive: true, dereference: true, filter: (f) => path.resolve(f) === path.resolve(from) || isKept(f) })
}

/** Walks rendered site trees to find a pressable/input/select element by its `props.key` (or exact `props.label`). */
function findControl(sites, want) {
  let byLabel = null
  for (const { site, component, instanceId, tree } of sites) {
    // The "matched no control" error lists keys as site:key, so take that form back.
    const key = want.startsWith(`${site}:`) ? want.slice(site.length + 1) : want
    const stack = [tree]
    while (stack.length) {
      const node = stack.pop()
      if (!node || typeof node !== 'object') continue
      if (node.press?.plugin && typeof node.press?.handle === 'number') {
        const hit = { type: node.type, key: node.props?.key, label: node.props?.label, value: node.props?.value, plugin: node.press.plugin, handle: node.press.handle, component, instanceId }
        if (node.props?.key === key || node.key === key) return hit
        if (!byLabel && node.props?.label === want) byLabel = hit
      }
      if (Array.isArray(node.children)) for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i])
    }
  }
  return byLabel
}

const DEFAULT_SITE_SPEC = (site, paneId, customProps) => {
  const id = paneId ?? 'preview-pane'
  if (site === 'pane') return { component: 'Pane', instance_id: id, props: { id, title: id, placement: 'dock', bodyColumns: 42, scroll: { offset: 0, bodyRows: 30 }, ...customProps }, viewport: { columns: 42, rows: 30, isFullscreen: true } }
  if (site === 'rail') return { component: 'Pane', instance_id: id, props: { id, title: id, placement: 'rail', rows: 12, bodyColumns: 38, scroll: { offset: 0, bodyRows: 12 }, ...customProps }, viewport: { columns: 38, rows: 12, isFullscreen: true } }
  if (site === 'band') return { component: 'AbovePrompt', instance_id: 'above-prompt', props: { hasSurvey: false, isWorking: false, maxRows: 12, bodyColumns: 80, scroll: { offset: 0, bodyRows: 12 }, view: {}, ...customProps }, viewport: { columns: 80, rows: 12, isFullscreen: true } }
  if (site === 'footer') return { component: 'SessionMode', instance_id: 'session-mode', props: { modes: [], ...customProps } }
  // Desktop 18.57950 asks it as `site:beside-prompt` (CODE, `fI` in chunk c95e4d2cf); these sizes are a stand-in.
  if (site === 'beside') return { component: 'BesidePrompt', instance_id: 'site:beside-prompt', props: { maxColumns: 40, floatRows: 6, floatColumns: 80, isWorking: false, view: {}, ...customProps }, viewport: { columns: 100, rows: 40, isFullscreen: true } }
  if (site === 'message') return { component: 'AssistantMessage', instance_id: 'msg-1', props: { text: 'Checked 4 files and found no issues.', isFirstOfReply: true, ...customProps }, viewport: { columns: 80, rows: 30, isFullscreen: true } }
  if (site === 'tool') return { component: 'ToolUse', instance_id: 'tool-1', props: { tool: 'Bash', input: { command: 'npm test' }, output: 'ok', isError: false, ...customProps }, viewport: { columns: 80, rows: 30, isFullscreen: true } }
  return null
}

/**
 * One transcript row's answer, as Desktop 18.19841 reads it (CODE, `withEngineMessageRow` in chunk c2719cf1b, with its
 * drawn test `Tr` and answer store from chunk c5539b346): no answer before the timer, a refused ask, or an answer with no
 * tree reaches the store as none, so the row is `answered: false`, says nothing of hooking, and stays `native` until
 * settleRows (page/answers.mjs) decides whether Desktop withholds it; an unhooked session or a tree that is an `engine`
 * node with ref 0 is `native`, with the row's own props (the CLI 2.1.341 sent ref 0 only for a component no hook took:
 * a hook's `next(e)`, and its own `{ type: 'engine', ref: 0 }`, reached the wire as ref 1, OBS 2.1.341; Desktop 18.57950
 * tests a row the same way, CODE `sN` in chunk c782c2bbc); any other tree, a string included, is `drawn`, with the answer's
 * props when it rewrote them (the row's own then kept as `ownProps`), and the native row then shows only in the tree's
 * `engine` node, when it holds one. A native answer keeps its tree too: the page runs Desktop's wire validator on every
 * answered tree, as Desktop's `Pt` checks each answer, and a tree it refuses makes the row unanswered, with its own props
 * back (`unanswered` in page/answers.mjs).
 */
export function rowState(row, answer) {
  const none = (unanswered) => ({ state: 'native', props: row.props, answered: false, hooked: false, rewritten: false, drawnBy: [], unanswered })
  if (answer === null) return none('no answer within 5 s')
  if (answer.subtype !== 'success') return none(`refused: ${answer.error ?? 'no reason given'}`)
  const res = answer.response ?? {}, drawnBy = res.drawn_by ?? [], rewritten = res.rewritten === true, tree = res.tree
  if (tree == null) return none('no tree')
  if (res.hooked === false || (tree.type === 'engine' && tree.ref === 0)) return { state: 'native', props: row.props, tree, answered: true, hooked: res.hooked !== false, rewritten, drawnBy }
  const props = rewritten && res.props && typeof res.props === 'object' ? res.props : row.props
  return { state: 'drawn', props, ...(props !== row.props && { ownProps: row.props }), tree, answered: true, hooked: true, rewritten, drawnBy }
}

/**
 * Shared headless `claude -p` stream-json session harness for `fetchPlugin` and `fetchShader`: validates the plugin
 * manifest, resolves the CLI without a shell on Windows, copies the plugin into a temporary directory, handles line-
 * framed JSON control responses, timeouts, and process/temp-dir cleanup. `failures()` lists the hooks the engine has
 * skipped so far, or null when it wrote no log: a failed hook is answered as if the mod had passed the ask on, and its
 * line is in the log before that answer arrives (OBS 2.1.354, 12 of 12 runs). `modLines()` lists what the mod logged.
 */
async function withPluginSession({ pluginDir, flag = '--plugin', tempPrefix = 'mod-kit-preview-plugin-', cwd = null, command = ['claude'], timeoutMs = 60000, onMessage = null }, fn) {
  const manifest = path.join(pluginDir, '.claude-plugin', 'plugin.json')
  if (!fs.existsSync(manifest)) throw new UsageError(`${flag} needs a plugin folder with .claude-plugin/plugin.json: ${pluginDir}`)
  let name
  try { name = JSON.parse(fs.readFileSync(manifest, 'utf8')).name } catch (e) { throw new UsageError(`${flag}: cannot read ${manifest}: ${e.message}`) }
  if (typeof name !== 'string' || !name.trim()) throw new UsageError(`${flag}: ${manifest} needs a string name`)
  const [cmd, ...pre] = resolveCommand(command)
  const cli = execFileSync(cmd, [...pre, '--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const work = tempDir(tempPrefix)
  const engineLog = path.join(work, 'engine.log')
  const copy = path.join(work, name.replace(/[^\w-]/g, '_'))
  copyMod(pluginDir, copy)
  const runCwd = cwd ? path.resolve(cwd) : work
  const p = spawn(cmd, [...pre, '-p', '--setting-sources', 'project', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--debug-file', engineLog, '--plugin-dir', copy], { cwd: runCwd, stdio: ['pipe', 'pipe', 'pipe'] })
  const failures = () => { try { return engineFailures(fs.readFileSync(engineLog, 'utf8'), name, copy) } catch { return null } }
  const modLines = () => { try { return modLog(fs.readFileSync(engineLog, 'utf8'), name) } catch { return [] } }
  const isAlive = (pid) => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }
  const running = () => { try { return modProcesses(fs.readFileSync(engineLog, 'utf8'), name).filter((r) => isAlive(r.pid)) } catch { return [] } }
  const waiting = new Map()
  let buf = '', err = '', seq = 0, timeoutHandle = null
  const gone = new Promise((_, no) => {
    p.on('error', no)
    p.on('exit', (code) => no(new Error(`the CLI exited with ${code} before it answered: ${err.trim().slice(-400)}`)))
    timeoutHandle = setTimeout(() => no(new Error(`the CLI did not answer within ${timeoutMs / 1000} s`)), timeoutMs)
    timeoutHandle.unref?.()
  })
  gone.catch(() => {})
  p.stderr.on('data', (d) => { err += d })
  const replyHost = (id, response) => p.stdin.write(`${JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id, response } })}\n`)
  p.stdout.on('data', (d) => {
    buf += d
    for (let i; (i = buf.indexOf('\n')) >= 0;) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1)
      let j; try { j = JSON.parse(line) } catch { continue }
      if (onMessage) onMessage(j, replyHost)
      const r = j.type === 'control_response' && j.response
      if (r && waiting.has(r.request_id)) { waiting.get(r.request_id)(r); waiting.delete(r.request_id) }
    }
  })
  const post = (request, id = `q${++seq}`) => {
    const answer = new Promise((ok) => waiting.set(id, ok))
    p.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: id, request })}\n`)
    return { id, answer }
  }
  const ask = (request, id) => Promise.race([post(request, id).answer, gone]).then((r) => {
    if (r.subtype !== 'success') throw new Error(`the CLI refused ${request.subtype}: ${r.error ?? JSON.stringify(r).slice(0, 300)}`)
    return r.response
  })
  const askWithTimeout = (request, ms) => {
    const { id, answer } = post(request)
    let timer
    const late = new Promise((ok) => { timer = setTimeout(() => { waiting.delete(id); ok(null) }, ms) })
    return Promise.race([answer, late, gone]).finally(() => clearTimeout(timer))
  }
  try {
    return await fn({ name, cli, work, copy, ask, askWithTimeout, failures, modLines, running })
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle)
    // Its input stays open until it is over: a session that sees it close runs what the mod does at its end.
    killTree(p)
    await waitExit(p, 3500)
    letGo(p)
    await removeDir(work, 1000)
  }
}

/**
 * Starts a headless `claude -p` session over stream-json with a temporary copy of `pluginDir` (no user message, so no
 * model turn runs and zero tokens are spent), attaches as a desktop client, answers host UI queries (`ui_prompt_*`,
 * `ui_copy`), executes any interactive `actions`, and returns the live rendered tree, theme, shader and side effects.
 * With `rows` it reads the theme, then asks each `ask` row in order, one at a time, waiting up to `rowTimeoutMs` for
 * each (Desktop's withhold timer, 5 s on 18.19841), and returns instead of a site's tree each row's answer as read under
 * `rows`, for the page to settle after its wire check, and each row's settled state under `live.rows`.
 *
 * `look` says what the run saw: `places`, each { site, component, id, title, opened, state, failure, tree }, `failures`,
 * the hooks the engine skipped (null when it wrote no log), and `unseen`, the hooked places no picture shows. With
 * `everywhere` the run asks every place the mod can draw, the open panes, the band, the footer, a sample reply and tool
 * row, the cell beside the prompt, the theme, and each pane `declared` names that nothing opened; else only the one
 * picked. It never presses a button by itself, as a press does whatever the mod wired to it.
 */
export async function fetchPlugin({ pluginDir, cwd = null, site = null, paneId = null, customProps = null, themeOverride = null, actions = [], stepFrames = false, stageSize = { width: 1628, height: 1348 }, command = ['claude'], timeoutMs = 60000, rows = null, rowTimeoutMs = 5000, settleMs = null, everywhere = false, declared = null }) {
  if (rows) timeoutMs += rows.filter((r) => r.kind === 'ask').length * rowTimeoutMs
  timeoutMs += (settleMs ?? MAX_SETTLE_MS) * (1 + actions.length)
  const effects = { toasts: [], statuses: {}, logs: [], promptFills: [], promptSuggestions: [], copies: [], actions: [] }
  let draft = { text: '', cursor: 0 }
  const onMessage = (j, replyHost) => {
    if (j.type === 'system') {
      if (j.subtype === 'ui_toast' && j.text) effects.toasts.push({ plugin: j.plugin, text: j.text, timeoutMs: j.timeout_ms ?? 4000 })
      else if (j.subtype === 'ui_status' && j.plugin) effects.statuses[j.plugin] = j.text ?? null
      else if (j.subtype === 'ui_log' && j.text) effects.logs.push({ plugin: j.plugin, text: j.text })
    } else if (j.type === 'control_request' && j.request) {
      const q = j.request
      if (q.subtype === 'ui_prompt_read') replyHost(j.request_id, draft)
      else if (q.subtype === 'ui_prompt_fill') {
        const text = q.mode === 'append' ? draft.text + q.text : q.mode === 'insert' ? draft.text.slice(0, draft.cursor) + q.text + draft.text.slice(draft.cursor) : q.text
        draft = { text, cursor: text.length }
        effects.promptFills.push({ text: q.text, mode: q.mode, decorations: q.decorations ?? null })
        replyHost(j.request_id, { filled: true, supported: true, text: draft.text, cursor: draft.cursor })
      } else if (q.subtype === 'ui_prompt_paint') replyHost(j.request_id, { supported: true })
      else if (q.subtype === 'ui_prompt_suggest') { effects.promptSuggestions.push(q.text); replyHost(j.request_id, { shown: draft.text === '' }) }
      else if (q.subtype === 'ui_copy') { effects.copies.push({ plugin: q.plugin, text: q.text }); replyHost(j.request_id, { copied: true }) }
      else if (q.subtype === 'ui_read_selection') replyHost(j.request_id, {})
    }
  }
  return withPluginSession({ pluginDir, flag: '--plugin', tempPrefix: 'mod-kit-preview-plugin-', cwd, command, timeoutMs, onMessage }, async ({ name, cli, ask, askWithTimeout, failures, modLines, running }) => {
    // What the log gained during one ask is that place's own failure, as asks run one at a time. The engine keeps an
    // answer while nothing it read changes, so a hook's failure shows on its first ask and is remembered here.
    let logged = 0
    const failedAt = new Map()
    const newFailures = () => { const all = failures(); const fresh = all?.slice(logged) ?? []; logged = all?.length ?? logged; return fresh }
    // A row's raw answer, or null when the timer fires first; a late answer then finds no waiter and is dropped.
    const askRow = (request) => askWithTimeout(request, rowTimeoutMs)
    const client = { surface: 'desktop', client_id: 'mod-kit-preview' }
    const readThemeState = async () => {
      const th = await ask({ subtype: 'ui_render', ...client, component: 'Theme', instance_id: 'theme', props: {} })
      const tp = th.props ?? {}
      let style = null, sound = null, shader = null, backdropTree = null
      if (tp.styleHash) style = (await ask({ subtype: 'ui_render', ...client, component: 'Theme', instance_id: `style:${tp.styleHash}`, props: {} })).props?.style ?? null
      if (tp.soundHash) sound = (await ask({ subtype: 'ui_render', ...client, component: 'Theme', instance_id: `sound:${tp.soundHash}`, props: {} })).props?.sound ?? null
      const bdProps = themeOverride?.backdrop?.scene ? { ...themeOverride.backdrop, plugin: themeOverride.backdrop.plugin ?? name } : {}
      const bd = await ask({ subtype: 'ui_render', ...client, component: 'Theme', instance_id: 'backdrop', props: bdProps })
      const hasScene = Boolean(bd.drawn_by?.length || (bd.tree && bd.tree.type !== 'engine'))
      let backdrop = tp.backdrop ?? null
      if (hasScene) {
        backdrop = { ...backdrop, ...bd.props, ...(themeOverride?.backdrop ?? {}) }
        if (bd.tree?.type === 'Shader' && bd.tree.props?.ir) {
          const svgNode = bd.tree.children?.find((c) => c?.type === 'Svg') ?? null
          backdropTree = svgNode
          if (typeof svgNode?.props?.source === 'string') shader = { ir: bd.tree.props.ir, values: bd.tree.props.values ?? [], svg: svgNode.props.source, cli }
        } else backdropTree = bd.tree
      }
      const merged = {
        ...(tp.colors && { colors: tp.colors }),
        ...(tp.overrideColorScheme && { overrideColorScheme: tp.overrideColorScheme }),
        ...(backdrop && { backdrop }),
        ...(backdropTree && { backdropTree }),
        ...(style && { style }),
        ...(sound && { sound }),
        ...themeOverride,
      }
      // Whether this mod's own theme leaves something to see: a sound alone does not.
      const own = (tp.plugin === undefined || tp.plugin === name) && Boolean(tp.colors || tp.overrideColorScheme || tp.backdrop || hasScene || style)
      return { theme: Object.keys(merged).length ? merged : null, shader, themePlugin: tp.plugin ?? bd.props?.plugin ?? null, own, hasBackdrop: Boolean(backdrop) }
    }
    // A listed pane's site: the rail for a `rail` entry; Desktop 18.19841 asks any other entry, a `widget` too, as a dock tile.
    const paneSite = (pn) => pn?.placement === 'rail' ? 'rail' : 'pane'
    const askPlace = async (s, pid) => {
      const spec = DEFAULT_SITE_SPEC(s, pid, customProps)
      if (!spec) return null
      newFailures()
      const res = await ask({ subtype: 'ui_render', ...client, ...spec })
      const failure = newFailures().find((f) => f.event === 'ui.render')
      if (failure) failedAt.set(`${spec.component}\n${spec.instance_id}`, failure)
      return { site: s, component: spec.component, instanceId: spec.instance_id, ...res }
    }
    // One answered place, as the run reports it. A hook that failed once and draws now stays in the run's failures only.
    const placeOf = ({ id = null, title = null, opened, ...answer }) => {
      const state = placeState(answer, name)
      const failure = state === 'drawn' ? undefined : failedAt.get(`${answer.component}\n${answer.instanceId}`)
      return { site: answer.site, component: answer.component, id, ...(title && { title }), ...(opened !== undefined && { opened }), state, ...(failure && { failure }), tree: answer.tree ?? null, answer }
    }
    // The fixed pane ids its hooks name, for a pane nothing has opened.
    const paneIds = async () => ((await declared) ?? []).filter((d) => d.component === 'Pane' && d.id !== null).map((d) => d.id)
    const probeSites = async (chosenSite) => {
      const panesRes = await ask({ subtype: 'ui_panes', client_id: client.client_id })
      const panes = panesRes.panes ?? []
      const openPane = (paneId && panes.find((x) => x.id === paneId)) ?? panes.find((x) => x.id === panesRes.shown_id) ?? panes[0] ?? null
      const rendered = []
      const renderSpec = async (s, pid) => {
        const entry = await askPlace(s, pid)
        if (entry) rendered.push(entry)
        return entry
      }
      if (chosenSite) {
        const onlyDeclared = ['pane', 'rail'].includes(chosenSite) && !paneId && !openPane ? (await paneIds())[0] : null
        if (chosenSite === 'theme') return { panes, shownId: panesRes.shown_id ?? null, picked: { site: 'theme', tree: null, hooked: true, drawn_by: [name] }, rendered }
        const pid = paneId ?? openPane?.id ?? onlyDeclared ?? `${name}-pane`
        // Also render SessionMode and AbovePrompt when actions may target a toggle button there before opening a pane.
        if (actions.length) {
          if (chosenSite !== 'footer') await renderSpec('footer')
          if (chosenSite !== 'band') await renderSpec('band')
          for (const pn of panes) if (pn.id !== pid) await renderSpec(paneSite(pn), pn.id)
        }
        const main = await renderSpec(chosenSite, pid)
        return { panes, shownId: panesRes.shown_id ?? null, picked: main, rendered }
      }
      // Auto-detect: open pane first, then band, footer, message, tool, beside (last: the preview names it and draws none);
      // else theme if set, else pane.
      if (openPane || paneId) {
        const s = paneSite(openPane)
        if (actions.length) { await renderSpec('footer'); await renderSpec('band') }
        const main = await renderSpec(s, paneId ?? openPane.id)
        return { panes, shownId: panesRes.shown_id ?? null, picked: main, rendered }
      }
      for (const candidate of ['band', 'footer', 'message', 'tool', 'beside']) {
        const r = await renderSpec(candidate)
        // A hook that passes is drawn_by too (OBS 2.1.341), so a cell beside the prompt counts only with a tree of its own.
        if (r?.hooked && r.drawn_by?.includes(name) && (candidate !== 'beside' || r.tree?.type !== 'engine')) return { panes, shownId: null, picked: r, rendered }
      }
      return { panes, shownId: null, picked: null, rendered }
    }
    // Every place the mod can draw, asked in one pass. What it does not hook stays out, unless nothing else is left to say.
    const askEverywhere = async (ids) => {
      const panesRes = await ask({ subtype: 'ui_panes', client_id: client.client_id })
      const panes = panesRes.panes ?? []
      const own = panes.filter((x) => !x.plugin || x.plugin === name)
      const shown = own.find((x) => x.id === panesRes.shown_id)
      const asked = []
      for (const pn of [shown, ...own.filter((x) => x !== shown)].filter(Boolean)) asked.push({ ...await askPlace(paneSite(pn), pn.id), id: pn.id, title: pn.title, opened: true })
      for (const s of ['band', 'footer', 'message', 'tool', 'beside']) asked.push(await askPlace(s))
      for (const id of ids) if (!own.some((x) => x.id === id)) asked.push({ ...await askPlace('pane', id), id, opened: false })
      return { panes, shownId: panesRes.shown_id ?? null, asked }
    }
    const startedAt = Date.now()
    await ask({ subtype: 'initialize' })
    await ask({ subtype: 'ui_attach', ...client, viewport: { columns: 100, rows: 40, isFullscreen: true }, draws: ['Theme', 'Shader', 'PartCell'], answers: ['ui_copy', 'ui_prompt_read', 'ui_prompt_fill', 'ui_prompt_paint', 'ui_prompt_suggest', 'ui_read_selection'] })
    if (rows) {
      const { theme } = await readThemeState()
      const out = []
      for (const row of rows) {
        if (row.kind !== 'ask') { out.push({ n: row.n, native: row.native, requestId: row.requestId, state: 'not asked', text: row.text }); continue }
        const answer = await askRow({ subtype: 'ui_render', ...client, component: row.component, instance_id: row.requestId, props: row.props, viewport: { columns: 80, rows: 30, isFullscreen: true } })
        out.push({ n: row.n, component: row.component, requestId: row.requestId, ...rowState(row, answer) })
      }
      // `rows` keeps the answers as read, which the page settles after its wire check; `live.rows` settles them now.
      const settled = settleRows(out)
      const drawnBy = [...new Set(settled.flatMap((r) => r.drawnBy ?? []))]
      return {
        cli, plugin: name, site: 'transcript', tree: null, theme, shader: null, frames: null, rows: out,
        look: { places: [], failures: failures() && uniqueFailures(failures()), unseen: [], declared: null, log: modLines() },
        live: {
          cli, plugin: name, site: 'transcript', hooked: settled.some((r) => r.hooked), drawnBy, panes: [], shownPaneId: null, ...effects,
          rows: settled.map(({ n, component, native, requestId, state, rewritten, unanswered }) => ({ n, ...(component ? { component } : { native }), requestId, state, ...(rewritten && { rewritten }), ...(unanswered && { unanswered }) })),
        },
      }
    }
    const snapshots = []
    // A mod that loads its data after the first draw (a scan, a fetch) draws a loading state first: ask again every
    // 250 ms until the tree has not changed for quietMs, or limitMs has passed. Press handles are left out of the compare.
    // How long a mod needs depends on how busy the computer is, and so does the session's start, so both waits grow with
    // it. The quiet time counts from the end of the last process the mod waits for, and a place that has drawn nothing
    // yet, or says that it is loading, gets the whole limit.
    const startMs = Date.now() - startedAt, limitMs = settleMs ?? Math.min(MAX_SETTLE_MS, Math.max(3000, 3 * startMs))
    const settled = { waitedMs: 0, redraws: 0 }, quietMs = Math.max(500, limitMs / 6, startMs)
    let lastWaitMs = 0
    // Whether a place still owes a drawing. `hasDrawn` lives for one wait: what a place drew before a press says nothing
    // of what it draws after it.
    const isAwaited = (a, hasDrawn = new Set()) => {
      const at = `${a.component}\n${a.instanceId}`, state = placeState(a, name)
      if (state === 'drawn') { hasDrawn.add(at); return loadingWords(a.tree) !== null }
      return ['empty', 'passed'].includes(state) && !hasDrawn.has(at) && !failedAt.has(at)
    }
    const drawnKey = (value) => JSON.stringify(value, (k, v) => (k === 'press' ? undefined : v))
    const untilStill = async (st, askAgain, keyOf, isWaiting) => {
      const start = Date.now(), hasDrawn = new Set()
      let key = keyOf(st), quiet = start
      const isBusy = () => { const is = running().length > 0; if (is) quiet = Date.now(); return is }
      while (Date.now() - start < limitMs && (isBusy() || Date.now() - quiet < quietMs || isWaiting(st, hasDrawn))) {
        await new Promise((ok) => setTimeout(ok, 250))
        // The newest answer always, even when it draws the same: its press handles and what is open can have changed.
        st = await askAgain()
        if (keyOf(st) !== key) { key = keyOf(st); quiet = Date.now(); settled.redraws++ }
      }
      lastWaitMs = Date.now() - start
      settled.waitedMs += lastWaitMs
      return st
    }
    const settle = (st) => {
      if (!limitMs || !st.picked || st.picked.site === 'theme' || (!st.picked.tree && !isAwaited(st.picked))) return st
      return untilStill(st, () => probeSites(site), (s) => drawnKey(s.picked?.tree ?? null), (s, hasDrawn) => Boolean(s.picked) && isAwaited(s.picked, hasDrawn))
    }
    // A mod can set its theme after it read something, so where the theme is all there is to see the run waits for it.
    const settleTheme = async (isAll = site === 'theme') => {
      const first = await readThemeState()
      return isAll && limitMs ? untilStill(first, readThemeState, (t) => drawnKey(t.theme), (t) => !t.own) : first
    }
    // With `everywhere` the last state is settled below, with every other place.
    const settleBefore = async (idx, st) => (everywhere && idx === actions.length ? st : settle(st))
    let state = await settleBefore(0, await probeSites(site))
    let thState = await settleTheme()
    if (stepFrames && actions.length) snapshots.push({ t: 0, tree: state.picked?.tree ?? null, theme: thState.theme })
    for (let idx = 0; idx < actions.length; idx++) {
      const act = actions[idx]
      if (act.kind === 'pointer') {
        const fx = act.x > 1 ? Math.round((act.x / stageSize.width) * 64) / 64 : act.x
        const fy = act.y > 1 ? Math.round((act.y / stageSize.height) * 64) / 64 : act.y
        const targetPlugin = thState.themePlugin ?? name
        const r = await ask({ subtype: 'ui_message', ...client, plugin: targetPlugin, component: 'Theme', instance_id: 'backdrop', client: 'backdrop', module: '', data: { type: 'click', x: fx, y: fy } })
        effects.actions.push({ ...act, x: fx, y: fy, handled: r.handled })
      } else {
        const hit = findControl(state.rendered, act.key)
        if (!hit) {
          const seen = state.rendered.flatMap((s) => { const ks = []; const st = [s.tree]; while (st.length) { const n = st.pop(); if (n && typeof n === 'object') { if (n.press && n.props?.key) ks.push(`${s.site}:${n.props.key}`); if (Array.isArray(n.children)) st.push(...n.children) } } return ks })
          throw new Error(`--${act.kind} "${act.key}" matched no control in ${name} (available keys: ${seen.join(', ') || 'none'})`)
        }
        if (act.kind === 'press') {
          const r = await ask({ subtype: 'ui_press', ...client, plugin: hit.plugin, handle: hit.handle, ...(hit.key && { key: hit.key }), ...(act.href && { href: act.href }) })
          effects.actions.push({ kind: 'press', key: act.key, handled: r.handled, element: r.element ?? hit.key })
        } else if (act.kind === 'input' || act.kind === 'submit') {
          const text = act.value ?? String(hit.value ?? '')
          const r = await ask({ subtype: 'ui_input', ...client, plugin: hit.plugin, handle: hit.handle, kind: act.kind === 'submit' ? 'submit' : 'change', value: text, ...(hit.key && { key: hit.key }), component: hit.component, instance_id: hit.instanceId })
          effects.actions.push({ kind: act.kind, key: act.key, value: text, handled: r.handled })
        } else if (act.kind === 'select') {
          const r = await ask({ subtype: 'ui_select', ...client, plugin: hit.plugin, handle: hit.handle, value: act.value, ...(hit.key && { key: hit.key }), component: hit.component, instance_id: hit.instanceId })
          effects.actions.push({ kind: 'select', key: act.key, value: act.value, handled: r.handled })
        }
      }
      state = await settleBefore(idx + 1, await probeSites(site))
      thState = await settleTheme()
      if (stepFrames) snapshots.push({ t: (idx + 1) * 500, tree: state.picked?.tree ?? null, theme: thState.theme })
    }
    const themePlace = () => ({ site: 'theme', component: 'Theme', id: null, state: thState.own ? 'drawn' : 'passed', sets: Object.keys(thState.theme ?? {}), tree: null, answer: { site: 'theme', hooked: true, drawn_by: [name], tree: null } })
    const list = await declared
    let places, unseen = []
    if (everywhere) {
      const ids = await paneIds()
      const askAll = () => askEverywhere(ids)
      const keyOf = (st) => drawnKey(st.asked.map((a) => [a.id, a.opened, a.tree ?? null]))
      const last = limitMs ? await untilStill(await askAll(), askAll, keyOf, (st, hasDrawn) => st.asked.filter((a) => isAwaited(a, hasDrawn)).length > 0) : await askAll()
      thState = await settleTheme(list !== null && list.every((d) => THEME.includes(d.component)))
      const isDeclared = (p) => (list ?? []).some((d) => d.component === p.component && (d.component !== 'Pane' || d.id === null || d.id === p.id))
      const all = last.asked.map(placeOf).filter((p) => p.state !== 'not hooked' || p.failure || isDeclared(p))
      // The buttons that may open a pane nothing opened, named and never pressed.
      const openers = ['footer', 'band'].flatMap((s) => controlKeys(all.find((p) => p.site === s)?.tree, name)).slice(0, 4)
      for (const p of all) if (p.opened === false) p.openers = openers
      // A backdrop fills the window, so it comes first; a theme of colors alone comes after the places it colors.
      const drawn = all.filter((p) => p.state === 'drawn'), rest = all.filter((p) => p.state !== 'drawn')
      const inApp = drawn.filter((p) => p.site !== 'beside'), beside = drawn.filter((p) => p.site === 'beside')
      places = [...(thState.own && thState.hasBackdrop ? [themePlace()] : []), ...inApp, ...(thState.own && !thState.hasBackdrop ? [themePlace()] : []), ...beside, ...rest]
      unseen = unseenPlaces(list, places)
      state = { ...state, panes: last.panes, shownId: last.shownId, picked: places.find((p) => p.state === 'drawn')?.answer ?? state.picked }
    } else {
      const picked = state.picked
      const seat = picked && ['pane', 'rail'].includes(picked.site) ? state.panes.find((x) => x.id === picked.instanceId) ?? null : undefined
      places = !picked || picked.site === 'theme' ? [themePlace()] : [placeOf({ ...picked, ...(seat !== undefined && { id: picked.instanceId, title: seat?.title, opened: seat !== null }) })]
      if (places[0].opened === false) places[0].openers = [await askPlace('footer'), await askPlace('band')].flatMap((r) => (r.drawn_by?.includes(name) ? controlKeys(r.tree, name) : [])).slice(0, 4)
    }
    const still = [...new Set(running().map((r) => path.basename(r.command)))]
    if (still.length) settled.running = still
    const finalSite = state.picked?.site ?? (thState.theme ? 'theme' : (site ?? 'pane'))
    const finalTree = finalSite === 'theme' ? null : (state.picked?.tree?.type === 'engine' && !state.picked?.drawn_by?.length ? null : state.picked?.tree ?? null)
    const all = failures()
    return {
      cli, plugin: name, site: finalSite, tree: finalTree, theme: thState.theme, shader: thState.shader,
      look: { places: places.map(({ answer, ...p }) => p), failures: all && uniqueFailures(all), unseen, declared: list, log: modLines(), settleMs: limitMs, waitedMs: lastWaitMs },
      frames: stepFrames && snapshots.length ? resolveTimeline({ site: finalSite, frames: snapshots }) : null,
      live: {
        cli, plugin: name, site: finalSite, hooked: state.picked?.hooked ?? false, drawnBy: state.picked?.drawn_by ?? [],
        panes: state.panes, shownPaneId: state.shownId, settle: settled, ...effects,
      },
    }
  })
}

/**
 * The places a mod hooks, from `claude plugin validate --json`, or null when the CLI gives no such list: an older CLI, a
 * mod that does not load, or no answer in `timeoutMs`. Reads the mod, runs none of its code.
 */
export function readDeclared(pluginDir, { command = ['claude'], timeoutMs = 20000 } = {}) {
  return new Promise((done) => {
    const [cmd, ...pre] = resolveCommand(command)
    const p = spawn(cmd, [...pre, 'plugin', 'validate', '--json', pluginDir], { stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    const timer = setTimeout(() => { killTree(p); letGo(p); done(null) }, timeoutMs)
    p.stdout.setEncoding('utf8').on('data', (d) => { out += d })
    p.on('error', () => { clearTimeout(timer); done(null) })
    p.on('close', () => { clearTimeout(timer); try { done(declaredPlaces(JSON.parse(out))) } catch { done(null) } })
  })
}

/** The first test file of a mod, as a path from the current folder, or null: the way to a state a fresh session lacks. */
export function firstTest(pluginDir, depth = 3) {
  const walk = (dir, left) => {
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)) } catch { return null }
    const file = entries.find((e) => e.isFile() && /\.test\.tsx?$/.test(e.name))
    if (file) return path.join(dir, file.name)
    if (left > 0) for (const e of entries) if (e.isDirectory() && !['node_modules', '.git', '.claude-plugin'].includes(e.name)) { const hit = walk(path.join(dir, e.name), left - 1); if (hit) return hit }
    return null
  }
  const hit = walk(path.resolve(pluginDir), depth)
  return hit && (path.relative('.', hit) || hit).replaceAll('\\', '/')
}

/**
 * Asks the CLI for the Shader a plugin's Backdrop hook draws, as the desktop app does: ui_attach naming Theme and
 * Shader, then ui_render of the Theme backdrop. Kept with its exact contract for callers and tests.
 * Returns { ir, values, svg, cli }.
 */
export async function fetchShader({ pluginDir, theme = null, command = ['claude'], timeoutMs = 60000 }) {
  return withPluginSession({ pluginDir, flag: '--shader', tempPrefix: 'mod-kit-preview-shader-', command, timeoutMs }, async ({ name, cli, ask }) => {
    const props = { ...theme?.backdrop, scene: theme?.backdrop?.scene ?? name, plugin: theme?.backdrop?.plugin ?? name }
    const client = { surface: 'desktop', client_id: 'mod-kit-preview' }
    await ask({ subtype: 'initialize' }, 'init')
    await ask({ subtype: 'ui_attach', ...client, draws: ['Theme', 'Shader'] }, 'attach')
    const { tree } = await ask({ subtype: 'ui_render', ...client, component: 'Theme', instance_id: 'backdrop', props }, 'backdrop')
    if (tree?.type !== 'Shader' || !tree.props?.ir) throw new Error(`the Backdrop hook of ${name} answered ${tree?.type ?? 'nothing'}, not a Shader, for props ${JSON.stringify(props)}`)
    const svg = tree.children?.find((c) => c?.type === 'Svg')?.props?.source
    if (typeof svg !== 'string') throw new Error(`the Shader of ${name} holds no Svg`)
    return { ir: tree.props.ir, values: tree.props.values ?? [], svg, cli }
  })
}

/** --measure: ms of real clock to watch the player after its first drawn frame, 1000 to 20000, as the page waits 30 s. */
export function parseMeasure(text) {
  const ms = /^\d+$/.test(text?.trim() ?? '') ? Number(text) : NaN
  if (!(ms >= 1000 && ms <= 20000)) throw new UsageError(`--measure takes whole ms from 1000 to 20000, such as 5000; not ${text}`)
  return ms
}

/**
 * The control for --measure: the static cost `claude plugin validate` prints for each shader file, kept as printed,
 * with each pass's frame ms on the weak and fast GPU classes. An estimate, never the same figure as a measured frame.
 */
export function validateCost(pluginDir, command = ['claude']) {
  const resolved = tryResolveCommand(command)
  if (!resolved) return { source: 'claude plugin validate, a static estimate', exit: null, lines: [], passes: [] }
  const [cmd, ...pre] = resolved
  const r = spawnSync(cmd, [...pre, 'plugin', 'validate', pluginDir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const lines = `${r.stdout}`.split(/\r?\n/).map((l) => l.replace(/^\s*[❯>]\s*/, '').trim()).filter((l) => /^shader \S+:/.test(l))
  const passes = lines.flatMap((l) => { const m = /pass (\d+) .*?: frame ms ([\d.]+) weak, ([\d.]+) fast/.exec(l); return m ? [{ pass: Number(m[1]), weakMs: Number(m[2]), fastMs: Number(m[3]) }] : [] })
  return { source: 'claude plugin validate, a static estimate', exit: r.status, lines, passes }
}

/**
 * --test: the preview site of a mount, by its component and a Pane's placement and anchoredEdges; null when the
 * preview has none. A Pane is `rail` on placement `rail`, which Desktop 18.19841 asks its session-panel seat with (CODE,
 * chunk c95e4d2cf), or on `widget` with anchoredEdges [], the session rail by the 2.1.332 types (DOC). Any other `widget`
 * is the small form, and `inline` the terminal's seat: neither has a site.
 */
export function siteOf({ component, placement, anchoredEdges }) {
  if (component === 'Pane') return placement === 'rail' || (placement === 'widget' && Array.isArray(anchoredEdges) && anchoredEdges.length === 0) ? 'rail' : placement === 'widget' || placement === 'inline' ? null : 'pane'
  return { AbovePrompt: 'band', SessionMode: 'footer', AssistantMessage: 'message', ToolUse: 'tool' }[component] ?? null
}

const TREE_MARK = 'MODKIT-TREE '
const STEP_MARK = 'MODKIT-STEP '
// The session triggers a step records, by noun; every function of `$.classic` is one too.
const STEP_CALLS = { session: ['compact', 'start', 'end', 'measure'], turn: ['start', 'step', 'complete'], tool: ['call'], agent: ['spawn'], ui: ['render'] }
// Appended to the test file in the temporary copy. Every name is a function declaration, so it holds wherever the file
// calls `test`. The test's `$` is handed on as an object whose prototype is the engine's own `$` (which is frozen),
// with `ui.mount` and the trigger calls of STEP_CALLS and `$.classic` replaced. Each mount prints an `open` record, then
// its tree once, at unmount or when the test body ends; 500 ms before the test's time limit each mount still open prints
// an `early` tree, so a test the kit stops at its limit still leaves one; a later read that fails, as one after the kit
// ended the test does, leaves the early tree standing. Records share the mount's `id`. A `redraw` with props records
// their placement and anchoredEdges, so the tree draws at the seat it was last drawn for.
// Each trigger call prints one step record once it settles: every open mount's tree, marked `changed` against the
// mount's last read, the `$.theme.set` and `$.theme.clear` calls made while it ran, and for a desktop `ui.render` of a
// transcript row its answer. A streaming call (`turn.step`) is handed back as a stream that relays the engine's and
// settles when it is read to its end. A call still pending when the body ends prints `unsettled`, never awaited; one
// pending 500 ms before the limit prints an `early` unsettled record first. The theme calls are heard by two hooks the
// prelude registers on the test's `on` with an empty matcher before the body runs, so they sit above the test's own
// hooks (first registered is outermost, OBS 2.1.333); each passes the call on and rethrows what is beneath, so the mod
// gets what it would without the preview. A theme call made while no trigger runs goes to a step `outside a trigger`.
const PRELUDE = (testName, describeName) => `
function __kitState() { return __kitState.s || (__kitState.s = { stack: [], n: 0, steps: 0 }) }
function __kitEmit(rec) { console.log(${JSON.stringify(TREE_MARK)} + JSON.stringify(rec)) }
function __kitStep(rec) { console.log(${JSON.stringify(STEP_MARK)} + JSON.stringify(rec)) }
function __kitWhy(e) { return String((e && e.message) || e) }
async function __kitFlush(m, early) {
  if (m.done) return
  if (!early) m.done = true
  let tree
  try { tree = await m.h.drawn() } catch (e) { if (!early && !m.early) __kitEmit({ ...m.meta, refused: __kitWhy(e) }); return }
  if (early && m.done) return
  if (early) m.early = true
  __kitEmit({ ...m.meta, tree, ...(early && { early: true }) })
}
async function __kitTrees(open) {
  const out = []
  for (const m of open) {
    if (m.done) continue
    const { id, test, ...where } = m.meta
    try { const tree = await m.h.drawn(), json = JSON.stringify(tree); out.push({ mount: id, ...where, changed: json !== m.last, tree }); m.last = json } catch (e) { out.push({ mount: id, ...where, refused: __kitWhy(e) }) }
  }
  return out
}
function __kitHead(st) { return { step: st.id, test: st.ctx.title, trigger: st.trigger, detail: st.detail } }
function __kitOutside(ctx) {
  if (ctx.outside.length) __kitStep({ step: __kitState().steps++, test: ctx.title, trigger: 'outside a trigger', detail: null, trees: [], themes: ctx.outside.splice(0) })
}
async function __kitSettle(st, out) {
  const ctx = st.ctx, at = ctx.pending.indexOf(st)
  if (at >= 0) ctx.pending.splice(at, 1)
  if (st.done) return
  const trees = await __kitTrees(ctx.open)
  if (st.done) return
  st.done = true
  __kitOutside(ctx)
  const v = out.value, e = st.e
  const row = st.trigger === 'ui.render' && e && e.surface === 'desktop' && ${JSON.stringify(ROW_COMPONENTS)}.includes(e.component)
  __kitStep({
    ...__kitHead(st), ...('refused' in out && { refused: out.refused }),
    ...(st.trigger === 'session.compact' && v && typeof v === 'object' && v.skip !== undefined && { skip: String(v.skip) }),
    trees, themes: st.themes,
    ...(row && { rows: [{ component: e.component, requestId: e.requestId ?? null, props: e.props ?? {}, ...('refused' in out ? { refused: out.refused } : { tree: v ?? null }) }] }),
  })
}
function __kitRelay(st, s) {
  async function* relay() {
    let out = {}
    try { out.value = yield* s; return out.value } catch (e) { out = { refused: __kitWhy(e) }; throw e } finally { await __kitSettle(st, out) }
  }
  const g = relay()
  if ('result' in s) Object.defineProperty(g, 'result', { get: () => s.result })
  return g
}
function __kitWrap(ctx, self, trigger, fn) {
  return function (e, ...rest) {
    const d = !e || typeof e !== 'object' ? null : trigger === 'ui.render' ? [e.component, e.requestId].filter(Boolean).join(' ') || null : e.trigger ?? e.reason ?? e.source ?? e.tool ?? e.subagentType ?? null
    const st = { id: __kitState().steps++, ctx, trigger, detail: d == null ? null : String(d), themes: [], e, done: false }
    ctx.pending.push(st)
    let r
    try { r = fn.call(self, e, ...rest) } catch (err) { __kitSettle(st, { refused: __kitWhy(err) }); throw err }
    if (r && typeof r.then === 'function') return r.then((v) => __kitSettle(st, { value: v }).then(() => v), (err) => __kitSettle(st, { refused: __kitWhy(err) }).then(() => { throw err }))
    if (r && typeof r[Symbol.asyncIterator] === 'function') return __kitRelay(st, r)
    __kitSettle(st, { value: r })
    return r
  }
}
function __kitTheme(ctx, op) {
  return async function ($, e, next) {
    const rec = { op, ...(op === 'set' && { args: e }) }
    const st = ctx.pending[ctx.pending.length - 1]
    ;(st ? st.themes : ctx.outside).push(rec)
    try { const r = await next(e); rec.result = r && typeof r === 'object' && 'value' in r ? r.value : r; return r } catch (err) { rec.refused = __kitWhy(err); throw err }
  }
}
function __kitEngine($, ctx) {
  const { title, open } = ctx
  async function mount(target) {
    const meta = { id: __kitState().n++, test: title, component: target.component, surface: target.surface, requestId: target.requestId ?? null, placement: target.props?.placement ?? null, anchoredEdges: target.props?.anchoredEdges ?? null }
    let h
    try { h = await $.ui.mount(target) } catch (e) { __kitEmit({ ...meta, refused: __kitWhy(e) }); throw e }
    __kitEmit({ ...meta, open: true })
    const m = { h, meta, done: false }
    try { m.last = JSON.stringify(await h.drawn()) } catch {}
    open.push(m)
    const handle = { ...h, unmount: async () => { await __kitFlush(m); return h.unmount() } }
    if (typeof h.redraw === 'function') handle.redraw = async (props) => {
      const r = await h.redraw(props)
      if (props) { meta.placement = props.placement ?? null; meta.anchoredEdges = props.anchoredEdges ?? null }
      return r
    }
    return handle
  }
  const over = (obj, names, prefix) => {
    const props = {}
    for (const k of names) if (typeof obj[k] === 'function') props[k] = { value: __kitWrap(ctx, obj, prefix + k, obj[k]) }
    return props
  }
  const nouns = {}
  for (const [noun, verbs] of Object.entries(${JSON.stringify(STEP_CALLS)})) {
    const obj = $[noun]
    if (noun !== 'ui' && obj && typeof obj === 'object') nouns[noun] = { value: Object.create(obj, over(obj, verbs, noun + '.')) }
  }
  if ($.classic && typeof $.classic === 'object') nouns.classic = { value: Object.create($.classic, over($.classic, Object.getOwnPropertyNames($.classic), 'classic.')) }
  nouns.ui = { value: Object.create($.ui, { ...over($.ui, ['render'], 'ui.'), mount: { value: mount } }) }
  return Object.create($, nouns)
}
function ${testName}(name, a, b) {
  const body = typeof a === 'function' ? a : b, title = [...__kitState().stack, name].join(' > ')
  const limit = Number(typeof a === 'function' ? 0 : a && a.timeoutMs) || 5000
  async function run($, ...rest) {
    const open = [], ctx = { title, open, pending: [], outside: [] }, on = rest[0]
    if (typeof on === 'function') {
      try { on('theme.set', {}, __kitTheme(ctx, 'set')); on('theme.clear', {}, __kitTheme(ctx, 'clear')) } catch (e) { __kitStep({ test: title, warning: 'its theme calls are not recorded: ' + __kitWhy(e) }) }
    }
    const timer = setTimeout(() => {
      for (const m of open) __kitFlush(m, true)
      for (const st of ctx.pending) __kitStep({ ...__kitHead(st), unsettled: true, early: true, trees: [], themes: st.themes })
    }, Math.max(0, limit - 500))
    try { return await body(__kitEngine($, ctx), ...rest) } finally {
      clearTimeout(timer)
      for (const st of ctx.pending.splice(0)) { st.done = true; __kitStep({ ...__kitHead(st), unsettled: true, trees: [], themes: st.themes }) }
      __kitOutside(ctx)
      for (const m of open) await __kitFlush(m)
    }
  }
  return typeof a === 'function' ? __kitTest(name, run) : __kitTest(name, a, run)
}
${describeName ? `function ${describeName}(name, body) {
  return __kitDescribe(name, () => { const s = __kitState().stack; s.push(name); try { return body() } finally { s.pop() } })
}
` : ''}`

/**
 * --test: the test file's source with its `test` (and `describe`) imported from 'claude-code/testing' under other
 * names and wrapped, so each tree the test mounts is printed as one `MODKIT-TREE <json>` line.
 */
export function instrumentTest(source) {
  let testName = null, describeName = null
  const out = source.replace(/import\s*\{([^}]*)\}\s*from\s*(['"])claude-code\/testing\2/g, (whole, specs) => {
    const list = specs.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = /^(test|describe)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(s)
      if (!m) return s
      if (m[1] === 'test') { testName = m[2] ?? 'test'; return 'test as __kitTest' }
      describeName = m[2] ?? 'describe'
      return 'describe as __kitDescribe'
    })
    return `import { ${list.join(', ')} } from 'claude-code/testing'`
  })
  if (!testName) throw new UsageError("--test: the test file imports nothing named test from 'claude-code/testing' (write import { test } from 'claude-code/testing')")
  return `${out}\n${PRELUDE(testName, describeName)}`
}

/**
 * --test: the trees a test run printed, in mount order. A mount's last record counts, an `open` one only while it has no
 * other. `items` holds each desktop mount the preview has a site for, numbered from 0; `skipped` holds every other
 * mount with the reason. A marked line that is not JSON is left out, and `warnings` names it by its line number.
 */
export function parseTestTrees(text) {
  const recs = new Map(), warnings = []
  text.split(/\r?\n/).forEach((line, i) => {
    const at = line.indexOf(TREE_MARK)
    if (at < 0) return
    let rec
    try { rec = JSON.parse(line.slice(at + TREE_MARK.length)) } catch (e) { warnings.push(`line ${i + 1} of the test run's output is not a tree record, so it was skipped: ${e.message}`); return }
    const key = rec?.id ?? `line ${i}`
    if (!rec?.open || !recs.has(key)) recs.set(key, rec ?? {})
  })
  const items = [], skipped = []
  for (const rec of recs.values()) {
    const { test = null, component = null, surface = null, requestId = null, placement = null, anchoredEdges = null } = rec
    const site = siteOf({ component, placement, anchoredEdges })
    const reason = rec.refused !== undefined ? `refused: ${rec.refused}` : surface !== 'desktop' ? `surface ${surface}: the preview draws Desktop only` : !site ? (component === 'Pane' ? `Pane placement ${placement} has no preview site` : `component ${component} has no preview site`) : rec.open ? 'not read: the test stopped before its tree was read' : !rec.tree?.type ? 'no tree' : null
    if (reason) skipped.push({ test, component, surface, requestId, reason })
    else items.push({ n: items.length, test, component, surface, requestId, placement, site, ...(rec.early && { early: true }), tree: rec.tree })
  }
  return { items, skipped, warnings }
}

/**
 * --test: the steps a test run printed, in the order they settled (a step's first record holds its place, its last one
 * counts), and the items each step adds, numbered from `first` on. Per test it carries the theme the mod last set: a
 * `set` names the whole theme, a `clear` makes it null, and a refused call or an answer with `isDrawn` false changes
 * nothing. A step adds each open desktop mount with a site whose tree changed, every such mount when the theme changed,
 * one `theme` item when the theme changed, and one `transcript` item, every row the test asked so far, when it asked a
 * row. Each row is read as Desktop 18.19841 reads an answer (rowState), and a root `engine` node, which the kit hands
 * back for a pass and for rewritten props alike (OBS 2.1.333), stands for the native row with its own props. A
 * `session.compact` that settles without `skip` adds Desktop's own compaction line to that test's transcript. A step that
 * adds no item has `effect` 'none'. A marked line that is not JSON is left out with a warning, as is a test whose
 * theme calls could not be heard.
 */
export function parseTestSteps(text, first = 0) {
  const recs = new Map(), warnings = []
  text.split(/\r?\n/).forEach((line, i) => {
    const at = line.indexOf(STEP_MARK)
    if (at < 0) return
    let rec
    try { rec = JSON.parse(line.slice(at + STEP_MARK.length)) } catch (e) { warnings.push(`line ${i + 1} of the test run's output is not a step record, so it was skipped: ${e.message}`); return }
    if (rec?.warning) { warnings.push(`${rec.test}: ${rec.warning}`); return }
    recs.set(rec?.step ?? `line ${i}`, rec ?? {})
  })
  const steps = [], items = [], tests = new Map()
  for (const rec of recs.values()) {
    const { test = null, trigger = null, detail = null } = rec
    const t = tests.get(test) ?? { theme: undefined, rows: [] }
    tests.set(test, t)
    const step = { n: steps.length, test, trigger, detail, ...(rec.refused !== undefined && { refused: rec.refused }), ...(rec.unsettled && { unsettled: true }), items: [], unchanged: [], themes: [], rows: [], notes: [] }
    steps.push(step)
    const add = (item) => { const n = first + items.length; items.push({ n, step: step.n, test, ...item }); step.items.push(n) }
    const themed = () => (t.theme !== undefined ? { theme: t.theme } : {})
    const before = JSON.stringify(t.theme)
    for (const th of rec.themes ?? []) {
      step.themes.push({ op: th.op, ...(th.op === 'set' && { keys: Object.keys(th.args ?? {}) }), ...(th.refused !== undefined ? { refused: th.refused } : { result: th.result ?? null }) })
      if (th.refused === undefined && th.result?.isDrawn !== false) t.theme = th.op === 'set' ? th.args ?? {} : null
    }
    const themeChanged = JSON.stringify(t.theme) !== before
    for (const tr of rec.trees ?? []) {
      const site = tr.surface === 'desktop' ? siteOf(tr) : null
      if (!site) continue
      const where = `${site} (${tr.component})`
      if (tr.refused !== undefined) step.notes.push(`${where} refused: ${tr.refused}`)
      else if (!tr.changed && !themeChanged) step.unchanged.push(where)
      else if (tr.tree?.type) add({ component: tr.component, surface: 'desktop', requestId: tr.requestId ?? null, placement: tr.placement ?? null, site, tree: tr.tree, ...themed() })
    }
    if (themeChanged) {
      add({ component: 'Theme', surface: 'desktop', requestId: null, placement: null, site: 'theme', tree: null, theme: t.theme })
      if (t.theme?.backdrop?.scene) step.notes.push(`scene ${t.theme.backdrop.scene}: the Backdrop tree is not asked under --test; draw it with --plugin`)
    }
    const asked = []
    for (const row of rec.rows ?? []) {
      const own = { n: t.rows.length, component: row.component, requestId: row.requestId ?? `row-${t.rows.length}`, props: row.props ?? {} }
      // The kit answers an engine root with ref 1 for a row the mod passed on, as the wire does, so the row is drawn as
      // Desktop draws it; but also for a component no hook of the mod takes, which the wire sends as ref 0, native, and it
      // never says whether the props were rewritten (OBS 2.1.341). The note says so.
      const root = row.tree?.type === 'engine'
      const answer = row.refused !== undefined ? { subtype: 'error', error: row.refused } : { subtype: 'success', response: { tree: row.tree, hooked: true, drawn_by: [] } }
      if (root) step.notes.push(`${own.component} ${own.requestId}: the kit hands back only the engine node, so the row is drawn as a row the mod passed on, with the props the test asked; if the mod does not hook ${own.component}, the app shows it native, and a rewrite of its props does not show here`)
      const r = { ...own, ...rowState(own, answer) }
      t.rows.push(r)
      asked.push(r)
    }
    if (trigger === 'session.compact' && rec.refused === undefined && !rec.unsettled && rec.skip === undefined) {
      t.rows.push({ n: t.rows.length, native: 'compaction', requestId: `compaction-${step.n}`, state: 'not asked', text: '' })
      step.notes.push('Desktop draws its own compaction line, never asked of a mod; it joins the transcript of this test\'s next row step')
    }
    if (asked.length) {
      const settled = settleRows(t.rows)
      for (const r of asked) { const s = settled[r.n]; step.rows.push({ component: r.component, requestId: r.requestId, state: s.state, ...(s.unanswered && { unanswered: s.unanswered }) }) }
      add({ component: 'transcript', surface: 'desktop', requestId: null, placement: null, site: 'transcript', tree: null, rows: t.rows.map((r) => ({ ...r })), ...themed() })
    }
    if (rec.unsettled) step.notes.push('the call had not settled when the test ended')
    step.effect = step.items.length ? [...new Set(step.items.map((n) => items[n - first].site))] : 'none'
  }
  return { steps, items, warnings }
}

/** --test: one console line per step, naming its trigger and the sites it changed, or 'no visible effect'. */
export function stepLine(s) {
  const what = s.effect === 'none' ? 'no visible effect' : s.effect.join(', ')
  return `step ${s.n} ${s.trigger}${s.detail ? ` (${s.detail})` : ''} in ${s.test}: ${what}${s.refused !== undefined ? `; refused: ${s.refused}` : ''}${s.unsettled ? '; unsettled' : ''}`
}

/** --test: the items to draw, mounts then steps; throws when the test mounted no tree and fired no trigger. */
export function testItems(run) {
  if (!run.items.length && !run.steps.length) throw new Error(`the test mounted no tree the preview draws and fired no trigger (claude plugin test exited ${run.exit}):\n${run.output}`)
  return [...run.items, ...run.stepItems]
}

/**
 * --test: runs one test file under `claude plugin test` on a temporary copy of its mod (the nearest folder above it with
 * .claude-plugin/plugin.json), with every other test file left out of the copy and this one rewritten by
 * instrumentTest. The copy is removed afterwards. Returns the CLI version, the run's exit code, the parsed trees, the
 * parsed steps with their items (`steps`, `stepItems`) and the last 4,000 characters of its output without the tree and
 * step lines. A run past `timeoutMs`, or one under way when this
 * process gets SIGINT, SIGTERM, SIGHUP or SIGQUIT (on Windows only the ones it delivers to a handler, such as SIGINT), is
 * stopped with every process it started: on Windows through taskkill, on macOS and Linux as its own process group, where
 * a process that left the group keeps running. A signal then removes the copy and ends this process with exit code 128
 * plus the signal's number, without returning or throwing first; another signal meanwhile changes nothing. A copy a leftover process still holds stays, and
 * the run's result or error is returned as it would be. A SIGKILL to this process runs no handler, so the run's group keeps running and the copy stays.
 */
export async function runTestTrees({ testFile, command = ['claude'], timeoutMs = 300000 }) {
  const file = path.resolve(testFile)
  if (!/\.test\.tsx?$/.test(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new UsageError(`--test takes a *.test.ts or *.test.tsx file: ${testFile}`)
  let mod = path.dirname(file)
  while (!fs.existsSync(path.join(mod, '.claude-plugin', 'plugin.json'))) {
    const up = path.dirname(mod)
    if (up === mod) throw new UsageError(`--test needs a test file inside a mod folder (.claude-plugin/plugin.json): ${testFile}`)
    mod = up
  }
  const source = instrumentTest(fs.readFileSync(file, 'utf8'))
  const [cmd, ...pre] = resolveCommand(command)
  const cli = execFileSync(cmd, [...pre, '--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const work = tempDir('mod-kit-preview-run-')
  let p = null
  // A terminal's Ctrl-C or hangup reaches only its foreground process group, which a detached run has left, so each of
  // these signals stops the run as a timeout does, and removes the copy, before this process exits. The handlers stay
  // registered while that cleanup runs, so a second signal waits for it instead of ending this process at once.
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']
  let stopping = false
  const onSignal = async (sig) => {
    if (stopping) return
    stopping = true
    if (p) { killTree(p, true); await waitExit(p, 3500) }
    await removeDir(work, 5000)
    process.exit(128 + os.constants.signals[sig])
  }
  for (const s of signals) process.on(s, onSignal)
  try {
    // The copy keeps the mod folder's own name, since a test may map the engine's absolute paths through it.
    const copy = path.join(work, path.basename(mod))
    copyMod(mod, copy)
    const rel = path.relative(mod, file)
    for (const f of fs.readdirSync(copy, { recursive: true })) if (/\.test\.tsx?$/.test(f) && f !== rel) fs.rmSync(path.join(copy, f), { force: true })
    fs.writeFileSync(path.join(copy, rel), source)
    const r = await new Promise((ok, no) => {
      let stdout = '', stderr = ''
      p = spawn(cmd, [...pre, 'plugin', 'test', copy], { cwd: work, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
      p.stdout.setEncoding('utf8').on('data', (d) => { stdout += d })
      p.stderr.setEncoding('utf8').on('data', (d) => { stderr += d })
      const timer = setTimeout(() => { killTree(p, true); no(new Error(`claude plugin test did not finish: no exit within ${timeoutMs / 1000} s`)) }, timeoutMs)
      p.on('error', (e) => { clearTimeout(timer); no(new Error(`claude plugin test did not finish: ${e.message}`)) })
      p.on('close', (status) => { clearTimeout(timer); ok({ status, stdout, stderr }) })
    })
    const output = `${r.stdout}\n${r.stderr}`
    const trees = parseTestTrees(output), steps = parseTestSteps(output, trees.items.length)
    return { cli, exit: r.status, ...trees, steps: steps.steps, stepItems: steps.items, warnings: [...trees.warnings, ...steps.warnings], output: output.split(/\r?\n/).filter((l) => !l.includes(TREE_MARK) && !l.includes(STEP_MARK)).join('\n').trim().slice(-4000) }
  } finally {
    // Once a signal stops the run, its handler removes the copy and exits; returning here could let the caller go on first.
    if (stopping) await new Promise(() => {})
    for (const s of signals) process.off(s, onSignal)
    if (p) { await waitExit(p, 3500); letGo(p) }
    // A process the run left behind can still hold the copy on Windows; the run's own result or error matters more.
    await removeDir(work, 1000)
  }
}

/** --test: removes the trees, pair crops and sheet an earlier --test run left in the shots folder, by the same rule as clearPreviewShots. */
export const clearTestShots = (dir) => clearShots(dir, /^tree-\d+-(light|dark)\.json$/, /^(tree-\d+-pair\.png|contact-sheet(-\d+)?\.(png|html)|trees\.json)$/)

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/**
 * Why a BesidePrompt cell is named and not drawn. Desktop 18.57950 lays the cell in an absolute layer over the composer
 * column (`fI` in chunk c95e4d2cf), in the free gutter beside the message box (DOC 2.1.341), and runs a `Client` module
 * in its own client runner (`_O` in chunk c2719cf1b); the answer names each mod's modules only by a 64-hex string in
 * `client_modules` (OBS 2.1.341), and how Desktop loads the source from it was not traced. The preview models neither
 * the seat nor the runner, so a picture would not be Desktop's.
 */
export function besideNote(tree) {
  const modules = [], stack = [tree]
  while (stack.length) {
    const n = stack.pop()
    if (!n || typeof n !== 'object') continue
    if (n.type === 'Client') modules.push(n.props?.module ?? '?')
    if (Array.isArray(n.children)) stack.push(...n.children)
  }
  const client = modules.length ? `; its Client module${modules.length > 1 ? 's' : ''} ${modules.join(', ')} run${modules.length > 1 ? '' : 's'} in Desktop's own client runner, which the preview does not start` : ''
  return `not drawn: BesidePrompt (site:beside-prompt): Desktop lays this cell over the composer, in the gutter beside the message box, and the preview does not model that seat${client}. Check the cell with the mod's own test and in the app`
}

// One line per mode, so a run with nothing to fix says so.
export function diagnosticsLine(mode, diagnostics) {
  return `diagnostics ${mode}: ${diagnostics?.length ? diagnostics.map((d) => `${d.code} (${d.message})`).join('; ') : 'none'}`
}

// A page that joins pictures is done once each has loaded, and names one that did not: a gap must never pass for a picture.
const SAY_DONE = `addEventListener('load', () => {
  const gone = [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src.split('/').pop())
  if (gone.length) window.__report = { failed: gone.join(', ') + ' did not load' }
  window.__done = true
})`

// The mode PNGs side by side on a gray ground, cropped to the pictures. Each keeps its own size in a window as wide as
// `joinedWidth`, and is scaled down in a narrower one.
export function pairPage(files) {
  const gap = 16, n = files.length
  const imgs = files.map((f) => `<img src="${encodeURIComponent(f)}" alt="${escapeHtml(f)}">`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#808080}body{display:inline-flex;gap:${gap}px;align-items:flex-start}img{display:block;max-width:calc((100vw - ${gap * (n - 1)}px) / ${n});max-height:100vh}</style></head><body>${imgs}<script>
window.__cropClip = () => { const b = document.body.getBoundingClientRect(); return { x: 0, y: 0, width: Math.ceil(b.width), height: Math.ceil(b.height) } }
${SAY_DONE}</script></body></html>`
}

/** Several places on one picture: a row each, its name over its mode PNGs, on the same gray ground. */
export function sheetPage(rows) {
  const gap = 16
  const row = ({ label, files }) => `<section><h2>${escapeHtml(label)}</h2><div>${files.map((f) => `<img src="${encodeURIComponent(f)}" alt="${escapeHtml(f)}">`).join('')}</div></section>`
  const n = Math.max(...rows.map((r) => r.files.length))
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#808080}body{display:inline-flex;flex-direction:column;align-items:flex-start}h2{margin:0;padding:6px 8px;font:600 14px/${LABEL_PX - 12}px system-ui,sans-serif;color:#fff}section div{display:flex;gap:${gap}px;align-items:flex-start}img{display:block;max-width:calc((100vw - ${gap * (n - 1)}px) / ${n})}</style></head><body>${rows.map(row).join('')}<script>
window.__cropClip = () => { const b = document.body.getBoundingClientRect(); return { x: 0, y: 0, width: Math.ceil(b.width), height: Math.ceil(b.height) } }
${SAY_DONE}</script></body></html>`
}
const LABEL_PX = 32
// A picture past this height is read scaled down, so the next place goes on a picture of its own.
const SHEET_PX = 2000
// The same for its width: Claude was handed a picture of 3,256 px at 2,576 (OBS 2.1.354).
const SHEET_WIDE_PX = 2560

/**
 * The window a joined page needs for each PNG in `rows` (lists of files of `dir`) to keep its size, and at least `w`.
 * `gap` is the room between two, and `extra` what the page adds beside them.
 */
export const joinedWidth = (dir, rows, w, { gap = 16, extra = 0 } = {}) =>
  Math.max(w, Math.min(SHEET_WIDE_PX, extra + Math.max(0, ...rows.map((files) => files.length * Math.max(...files.map((f) => pngSize(path.join(dir, f)).width)) + gap * (files.length - 1)))))

/** A PNG's pixel size, from its header. */
export function pngSize(file) {
  const head = Buffer.alloc(24), fd = fs.openSync(file, 'r')
  try { fs.readSync(fd, head, 0, 24, 0) } finally { fs.closeSync(fd) }
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
}

/** Removes the pictures and frames an earlier --plugin or --tree run left in the shots folder, so none shows as this run's. */
export function clearPreviewShots(dir) {
  const frames = readPreviewReport(path.join(dir, 'frames.json'))
  const isPlayed = frames.ok && typeof frames.data?.reducedMotion === 'boolean' && Array.isArray(frames.data.frames)
  clearShots(dir, /^(preview|place-[\w-]+|frame-\d+)-(light|dark)\.json$/, isPlayed ? /^(preview(-\d+)?\.png|frames\.json|video-(light|dark)\.mp4)$/ : /^preview(-\d+)?\.png$/)
}

// Only a picture beside this preview's own report of it goes, and what was joined from them, so a folder that holds
// other pictures keeps them. `reports` names the reports to look for and `joined` the files made of several pictures.
function clearShots(dir, reports, joined) {
  if (!fs.existsSync(dir)) return
  const names = fs.readdirSync(dir)
  const isOurs = (f) => { const r = readPreviewReport(path.join(dir, f)); return r.ok && Boolean(r.data?.site && r.data.mode) && Array.isArray(r.data.steps) && Array.isArray(r.data.diagnostics) }
  const bases = names.filter((f) => reports.test(f) && isOurs(f)).map((f) => f.slice(0, -'.json'.length))
  if (!bases.length) return
  for (const f of names) if (bases.some((b) => f.startsWith(b) && /^(-\d+)?\.(png|json)$/.test(f.slice(b.length))) || joined.test(f)) fs.rmSync(path.join(dir, f), { force: true })
}

/** --test --pair: pair specs for each non-transcript item whose modes all rendered ok as single-file PNGs. */
export function testPairJobs(items, modes, shotMap, base) {
  if (modes.length < 2) return []
  const jobs = []
  for (const it of items) {
    if (it.site === 'transcript') continue
    const modeShots = modes.map((m) => shotMap.get(`tree-${String(it.n).padStart(4, '0')}-${m}`))
    if (modeShots.some((s) => !s || s.status !== 'ok' || s.slices)) continue
    const name = `tree-${String(it.n).padStart(4, '0')}-pair`
    jobs.push({
      item: it,
      name,
      htmlFile: `${name}.html`,
      files: modeShots.map((s) => path.basename(s.file)),
      shot: { url: `${base}/__out/${name}.html`, name, mode: 'light', crop: 0 },
    })
  }
  return jobs
}

/**
 * --test: the contact sheet, one row per drawn mount with its PNG in each mode, then the skipped mounts, then each step
 * in order: its trigger, its theme calls, its rows, the mounts it left unchanged, its notes and the PNGs of its items,
 * or "no visible effect".
 */
export function contactSheet({ test, desktop, cli, modes, items, skipped, steps = [] }) {
  const figs = (it) => `<div class="row">${modes.map((m) => `<figure><figcaption>${escapeHtml(m)}${it.status?.[m] && it.status[m] !== 'ok' ? ` · ${escapeHtml(it.status[m])}` : ''}${it.diagnostics?.[m]?.length ? ` · ${escapeHtml(it.diagnostics[m].join(', '))}` : ''}</figcaption><img src="${escapeHtml(it.files[m])}" alt="tree ${it.n} in ${escapeHtml(m)}"></figure>`).join('')}</div>`
  const rows = items.filter((it) => it.step === undefined).map((it) => `<section><h2>${it.n} · ${escapeHtml(it.site)} (${escapeHtml(it.component)}) · ${escapeHtml(it.test ?? '')}${it.early ? ' · read before its time limit' : ''}</h2>${figs(it)}</section>`)
  const skip = skipped.length ? `<h2>Not drawn</h2><ul>${skipped.map((s) => `<li>${escapeHtml(s.component ?? '?')} on ${escapeHtml(s.surface ?? '?')} · ${escapeHtml(s.test ?? '')}: ${escapeHtml(s.reason)}</li>`).join('')}</ul>` : ''
  const byN = new Map(items.map((it) => [it.n, it]))
  const theme = (th) => `${th.op}${th.keys ? ` ${th.keys.join(', ') || '(empty)'}` : ''}: ${th.refused !== undefined ? `refused: ${th.refused}` : `answered ${JSON.stringify(th.result)}`}`
  const stepHtml = steps.map((s) => {
    const lines = [
      ...(s.refused !== undefined ? [`refused: ${s.refused}`] : []),
      ...s.themes.map((th) => `theme.${theme(th)}`),
      ...s.rows.map((r) => `row ${r.component} ${r.requestId}: ${r.state}${r.unanswered ? ` (${r.unanswered})` : ''}`),
      ...(s.unchanged.length ? [`unchanged: ${s.unchanged.join(', ')}`] : []),
      ...s.notes,
      ...(s.effect === 'none' ? ['no visible effect'] : []),
    ]
    const shots = s.items.map((n) => byN.get(n)).filter(Boolean).map((it) => `<h3>${it.n} · ${escapeHtml(it.site)}${it.site === 'theme' || it.site === 'transcript' ? '' : ` (${escapeHtml(it.component)})`}</h3>${figs(it)}`)
    return `<section><h2>${s.n} · ${escapeHtml(s.trigger)}${s.detail ? ` (${escapeHtml(s.detail)})` : ''} · ${escapeHtml(s.test ?? '')}</h2>${lines.length ? `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>` : ''}${shots.join('')}</section>`
  })
  const stepPart = steps.length ? `<h2 class="part">Steps</h2>\n${stepHtml.join('\n')}` : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(test)}</title><style>
body{margin:0;padding:16px;font:13px/1.4 system-ui,sans-serif;background:#f5f5f3;color:#1f1f1e}
h1{font-size:16px;margin:0 0 12px}h2{font-size:13px;margin:0 0 6px}h2.part{font-size:15px;margin:24px 0 10px}h3{font-size:12px;margin:8px 0 4px}section{margin:0 0 20px}ul{margin:0 0 6px;padding-left:18px}
.row{display:grid;grid-template-columns:repeat(${modes.length},minmax(0,1fr));gap:12px;align-items:start}
figure{margin:0}figcaption{color:#5f5f5b;margin:0 0 4px}img{display:block;max-width:100%;border:1px solid #d6d6d1}
</style></head><body><h1>${escapeHtml(test)} · Desktop ${escapeHtml(desktop)} · ${escapeHtml(cli)}</h1>
${rows.join('\n')}
${skip}
${stepPart}
<script>${SAY_DONE}</script></body></html>
`
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8','.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon' }

/**
 * Serves the page, the extracted bundle and the inputs on 127.0.0.1 only, and answers only requests addressed to it. It
 * saves only what its own page sends: a page of another site can post to a local port, but its Origin gives it away.
 */
export function startServer({ bundle, input, saveDir, port = 0, pages = new Map() }) {
  const server = http.createServer((req, res) => {
    const { port: p } = server.address()
    if (req.headers.host !== `127.0.0.1:${p}` && req.headers.host !== `localhost:${p}`) return res.writeHead(403).end()
    const url = new URL(req.url, `http://127.0.0.1:${p}`)
    if (req.method === 'POST' && url.pathname === '/__save') {
      if (req.headers.origin !== `http://${req.headers.host}`) return res.writeHead(403).end()
      const name = (url.searchParams.get('name') ?? 'report').replace(/[^a-z0-9-]/gi, '')
      const ext = url.searchParams.get('ext') === 'png' ? 'png' : 'json'
      const parts = []; let size = 0
      req.on('data', (d) => { size += d.length; if (size > 8e6) req.destroy(); else parts.push(d) })
      req.on('end', () => { fs.mkdirSync(saveDir, { recursive: true }); fs.writeFileSync(path.join(saveDir, `${name}.${ext}`), Buffer.concat(parts)); res.writeHead(204).end() })
      return
    }
    if (req.method !== 'GET') return res.writeHead(405).end()
    if (url.pathname === '/__input.json') {
      const { frames, items, places, ...rest } = input
      const it = url.searchParams.has('item') ? items?.[Number(url.searchParams.get('item'))] : null
      // Another place of the same run: its own tree, the run's theme, and no Shader, which plays behind the first one.
      const p = url.searchParams.has('place') ? places?.[Number(url.searchParams.get('place'))] : null
      if (p) return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ...rest, shader: undefined, site: p.site, tree: p.tree ?? null, live: { ...rest.live, site: p.site, shownPaneId: p.id ?? null } }))
      const f = frames?.[Number(url.searchParams.get('frame'))]
      const one = it && { ...rest, site: it.site, tree: it.tree ?? null, ...('theme' in it && { theme: it.theme }), ...(it.rows && { rows: it.rows }) }
      return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(one || (f ? { ...rest, ...f } : rest)))
    }
    // --test's contact sheet and the PNGs, straight inside the save folder, and the pages that join the PNGs, which are
    // never written: the folder is the person's, and may hold a preview.html of their own.
    if (url.pathname.startsWith('/__out/')) {
      let name
      try { name = decodeURIComponent(url.pathname.slice('/__out/'.length)) } catch { return res.writeHead(400).end() }
      if (pages.has(name)) return res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }).end(pages.get(name))
      if (!/^(contact-sheet\.html|[\w-]+\.png)$/.test(name)) return res.writeHead(404).end()
      return fs.readFile(path.join(saveDir, name), (err, buf) => {
        if (err) return res.writeHead(404).end('not found')
        res.writeHead(200, { 'content-type': TYPES[path.extname(name)], 'cache-control': 'no-store' }).end(buf)
      })
    }
    // The frame-mode worker: shader-clock.js first, then the app's worker, in one module worker.
    if (url.pathname === '/__preview-shader-clock.js' && input.shader) {
      return res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' }).end(`import '/shader-clock.js'\nimport ${JSON.stringify(input.shader.worker)}\n`)
    }
    let rel
    try { rel = decodeURIComponent(url.pathname === '/' ? '/preview.html' : url.pathname) } catch { return res.writeHead(400).end() }
    const root = ['/preview.html', '/preview.js', '/leaves.mjs', '/answers.mjs', '/shader-clock.js'].includes(rel) ? PAGE : bundle
    const file = path.resolve(root, `.${rel}`)
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end()
    fs.readFile(file, (err, buf) => {
      if (err) return res.writeHead(404).end('not found')
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(buf)
    })
  })
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)))
}

/** Safely reads and parses a saved preview JSON report, returning { ok, data, missing, error }. */
export function readPreviewReport(file) {
  if (!fs.existsSync(file)) return { ok: false, missing: true, data: null, error: `report not found: ${file}` }
  try {
    return { ok: true, missing: false, data: JSON.parse(fs.readFileSync(file, 'utf8')), error: null }
  } catch (e) {
    return { ok: false, missing: false, data: null, error: `invalid report JSON in ${file}: ${e.message}` }
  }
}

/** Reads and summarizes one mode's shader report, guarding missing/corrupt JSON, missing frames, and null click cells. */
export function processShaderModeReport({ out, mode, shaderSpec }) {
  const file = path.join(out, `preview-${mode}.json`)
  const read = readPreviewReport(file)
  if (!read.ok) {
    const reason = read.missing ? `report missing (${file})` : read.error
    return { ok: false, failed: true, mode, missing: read.missing, error: reason, lines: [`shader ${mode}: ${reason}`], shader: null }
  }
  const report = read.data
  const s = report?.shader
  if (!s || typeof s !== 'object') {
    const reason = `report has no shader payload (${file})`
    return { ok: false, failed: true, mode, missing: false, error: reason, lines: [`shader ${mode}: ${reason}`], shader: null }
  }
  const lines = []
  let failed = false
  for (const f of s.frames ?? []) {
    const framePath = path.join(out, f.file)
    if (fs.existsSync(framePath)) {
      f.sha256 = createHash('sha256').update(fs.readFileSync(framePath)).digest('hex')
      lines.push(`${framePath}\tframe ${f.n} at ${f.t} ms${f.naps ? ` (nominal: ${f.naps} naps)` : ''}\tsize ${(f.size ?? []).join('x')}\tcenter ${(f.pixel ?? []).join(',')}\t${f.sha256}`)
    } else {
      failed = true
      lines.push(`${framePath}\tframe ${f.n} missing`)
    }
  }
  if (s.frames) fs.writeFileSync(path.join(out, `shader-frames-${mode}.json`), JSON.stringify(s.frames, null, 1))
  if (s.frames && Array.isArray(shaderSpec?.frames) && s.frames.length !== shaderSpec.frames.length) failed = true
  if (s.click) {
    s.click.pointer = report.shader.click.pointer = clickPayload(s.click, s.stage)
    fs.writeFileSync(file, JSON.stringify(report, null, 1))
    lines.push(`ui.pointer ${mode}: ${s.click.pointer.data ? JSON.stringify(s.click.pointer.data) : `none (${s.click.pointer.why})`}`)
    const cellText = Array.isArray(s.click.cell) ? s.click.cell.join(',') : 'none'
    const sampleText = (s.click.samples ?? []).map((x) => `${x.at} ${x.phase} ${(x.rgba ?? []).join(',')}`).join('; ')
    lines.push(`click ${mode}: at ${s.click.x},${s.click.y}, pressed ${s.click.pressedAt} ms, lifted ${s.click.liftedAt} ms, frost cell ${cellText}: ${sampleText}`)
  }
  const rt = s.runtime
  if (rt) {
    lines.push(`runtime ${mode} (real clock, ${rt.windowMs} ms): ms per frame ${rt.msPerFrame ? `${rt.msPerFrame.mean} mean, ${rt.msPerFrame.max} max` : `none (${rt.msPerFrameMissing})`}; fps ${rt.fps} on the player's clock, ${rt.fpsWall} on the real one; sharpness ${rt.sharpness?.last} (${rt.sharpness?.min} to ${rt.sharpness?.max}); rests ${rt.rests}; restarts ${rt.restarts?.count}; stops ${(rt.stops ?? []).join(',') || 'none'}; at ${rt.stage?.width}x${rt.stage?.height} ratio ${rt.stage?.ratio}, GPU ${rt.renderer}, Desktop ${rt.desktop}, ${rt.cli}\ncontrol ${mode} (validate, a static estimate, not the same figure): ${(rt.control?.passes ?? []).map((p) => `pass ${p.pass} ${p.weakMs} ms weak, ${p.fastMs} ms fast`).join('; ') || (rt.control?.lines ?? []).join('; ') || 'no shader line printed'}`)
  }
  const msgText = (s.messages ?? []).map((x) => JSON.stringify(x.msg ?? x.error)).join(' ')
  const frostText = Array.isArray(s.frost?.mean) ? s.frost.mean.join(',') : 'none'
  lines.push(`shader ${mode}: ${s.status}; size ${JSON.stringify(s.size)}, sharpness ${s.sharpness} at ratio ${s.stage?.ratio}; driver ${s.driver}; Desktop ${s.desktop}; messages ${msgText}; frost mean ${frostText}; GPU ${s.gpu}`)
  return { ok: !failed, failed, mode, missing: false, error: null, lines, shader: s }
}

/** What a program prints when it is asked for its version. */
const versionOf = (cmd, args, timeout) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout }).trim()

/**
 * Readiness check for Desktop, its drawing code, the cache path, a headless browser, the Claude CLI and optional ffmpeg.
 * The first time for a build it makes the copy that the first drawing would make. It never launches a browser or starts
 * a Claude session. A program that does not answer within `startMs` is called slow, not missing: a busy computer took
 * 42 s to start one that was there all along (OBS).
 */
export function runPreflight({
  asar = undefined,
  cache = undefined,
  command = ['claude'],
  needsClaude = true,
  needsVideo = false,
  findAsarFn = findAsar,
  findBrowserFn = findBrowser,
  assertOutsideGitFn = assertOutsideGit,
  prepareBundleFn = prepareBundle,
  resolveCommandFn = resolveCommand,
  startMs = 30000,
  probeVersionFn = (cmd, pre) => versionOf(cmd, [...pre, '--version'], startMs),
  probeFfmpegFn = () => versionOf('ffmpeg', ['-version'], startMs),
  existsFn = fs.existsSync,
} = {}) {
  const t0 = performance.now()
  const checks = []
  // What to say of a program that gave no version; null when it is not there.
  const fault = (e, ask) => e?.code === 'ETIMEDOUT' ? { reason: `no answer within ${startMs / 1000} s`, fix_hint: 'If this computer is busy, run this again in a moment' }
    : e?.status || e?.signal || e?.syscall && e.code !== 'ENOENT' ? { reason: e.message.trim().replace(/\s+/g, ' '), fix_hint: `Run \`${ask}\` in a terminal to see why it fails` }
      : null
  let desktop = null
  try {
    desktop = findAsarFn(asar)
    checks.push({ check: 'desktop', status: 'pass', required: true, version: desktop.version, path: desktop.asar })
  } catch (e) {
    checks.push({
      check: 'desktop', status: 'error', required: true,
      reason: e instanceof Error ? e.message : String(e),
      fix_hint: 'Install Claude Desktop or pass --asar <path to ion-dist.asar>',
    })
  }
  const cacheDir = cache ?? path.join(os.tmpdir(), 'mod-kit-desktop-preview', desktop?.version ?? 'preflight')
  try {
    assertOutsideGitFn(cacheDir)
    checks.push({ check: 'cache', status: 'pass', required: true, path: path.resolve(cacheDir) })
  } catch (e) {
    checks.push({
      check: 'cache', status: 'error', required: true,
      reason: e instanceof Error ? e.message : String(e),
      fix_hint: 'Pick a --cache directory outside any Git repository',
    })
  }
  // An update of the app can move the code the preview reads, with everything else in place. The first drawing uses this copy.
  if (checks.some((c) => c.status === 'error')) {
    checks.push({ check: 'renderer', status: 'skipped', required: true, reason: 'not checked: it needs the app and a cache folder', fix_hint: 'Fix the checks above and run this again' })
  } else {
    try {
      checks.push({ check: 'renderer', status: 'pass', required: true, path: prepareBundleFn({ ...desktop, cache }).found.engineFile })
    } catch (e) {
      checks.push({
        check: 'renderer', status: 'error', required: true,
        reason: e instanceof Error ? e.message : String(e),
        fix_hint: 'Update Mod Kit; if it is the newest version already, report this build with the line above',
      })
    }
  }
  try {
    const browserPath = findBrowserFn()
    if (!browserPath || !existsFn(browserPath)) throw new Error(`browser not found at ${browserPath ?? '(unset)'}`)
    checks.push({ check: 'browser', status: 'pass', required: true, path: browserPath })
  } catch (e) {
    checks.push({
      check: 'browser', status: 'error', required: true,
      reason: e instanceof Error ? e.message : String(e),
      fix_hint: 'Install Microsoft Edge, Chrome or Chromium, or set PREVIEW_BROWSER to a valid executable path',
    })
  }
  try {
    const [cmd, ...pre] = resolveCommandFn(command)
    const version = probeVersionFn(cmd, pre)
    checks.push({ check: 'claude', status: 'pass', required: needsClaude, version, command: [cmd, ...pre] })
  } catch (e) {
    checks.push({
      check: 'claude', status: needsClaude ? 'error' : 'warn', required: needsClaude,
      ...(fault(e, 'claude --version') ?? {
        reason: e instanceof Error ? e.message : String(e),
        fix_hint: 'Install Claude Code and ensure `claude` is on PATH (needed for --plugin, --shader, and --test)',
      }),
    })
  }
  let ffmpeg = null, broken = null
  try { ffmpeg = probeFfmpegFn() } catch (e) { broken = fault(e, 'ffmpeg -version') }
  checks.push(ffmpeg
    ? { check: 'ffmpeg', status: 'pass', required: needsVideo }
    : { check: 'ffmpeg', status: needsVideo ? 'error' : 'skipped', required: needsVideo, ...(broken ?? { reason: 'ffmpeg is not on PATH', fix_hint: 'Install ffmpeg to enable --video MP4 export' }) })
  const passed = checks.filter((c) => c.status === 'pass').length
  const failed = checks.filter((c) => c.status === 'error').length
  const skipped = checks.filter((c) => c.status === 'skipped' || c.status === 'warn').length
  return {
    ok: failed === 0,
    preflight: true,
    checks,
    meter: { elapsed_ms: Math.round(performance.now() - t0), passed, failed, skipped },
  }
}

export function formatPreflightText(res) {
  const lines = [`preflight\t${res.ok ? 'ok' : 'FAIL'}\t${res.meter.elapsed_ms} ms`]
  for (const c of res.checks) {
    const detail = c.version ? `${c.version}${c.path ? `\t${c.path}` : ''}` : c.path ?? ''
    lines.push(`  ${c.check}\t${c.status}${detail ? `\t${detail}` : ''}${c.reason ? `\t${c.reason}` : ''}${c.fix_hint ? `\tfix: ${c.fix_hint}` : ''}`)
  }
  return lines.join('\n')
}

function parseJsonOrFile(raw) {
  if (!raw) return null
  try {
    if (fs.existsSync(raw)) return JSON.parse(fs.readFileSync(raw, 'utf8'))
    return JSON.parse(raw)
  } catch (e) {
    throw new UsageError(`--props: invalid JSON or unreadable file: ${e.message}`)
  }
}

/** What a run saw of a mod, for --json: no trees, as the reports hold what was drawn. */
const lookJson = ({ places, failures, unseen, next, log }) => ({ places: places.map(({ tree, openers, ...p }) => ({ ...p, ...(openers?.length && { buttons_drawn: openers }) })), not_looked_at: unseen, next, failures, mod_log: log })

async function main(argv) {
  const t0 = performance.now()
  const parsed = parseCliArgs(argv)
  if (parsed.help) {
    console.log('usage: node preview.mjs [--plugin <mod dir> [--cwd <dir>] [--pane <id>] [--props <json|file>] [--press|--input|--submit|--select|--pointer ...] [--step-frames] [--no-shader] [--settle <ms>]] [--tree <file>] [--site pane|rail|band|footer|beside|message|tool|theme|transcript] [--rows <file> | --from-jsonl <file> [--last <n>]] [--theme <file>] [--settings user] [--timeline <file> | --times <ms,...>] [--reduced-motion] [--video] [--hover <target>] [--crop [padPx]] [--shots <dir>] [--modes light,dark] [--size 1628x1348] [--asar <file>] [--cache <dir>] [--port <n>] [--shader <mod dir> [--frames <n,...> | --click <spec> | --measure <ms>]] [--test <test file> [--pair] --shots <dir>] [--preflight] [--json]')
    return
  }
  const arg = (k, d) => (parsed.values.has(k) ? parsed.values.get(k) : d)
  const has = (k) => parsed.flags.has(k)
  const json = has('json')
  const say = (...a) => { if (!json) console.log(...a) }
  const warnings = []
  const warn = (msg) => { warnings.push(msg); if (!json) console.warn(msg) }
  const [w, h] = parseSize(arg('size', '1628x1348'))
  const explicitModes = has('modes') ? parseModes(arg('modes')) : null
  const port = parsePort(arg('port', arg('shots') ? 0 : 4173))
  const explicitSite = arg('site')
  if (explicitSite !== undefined && !SITES.includes(explicitSite)) throw new UsageError(`--site must be one of ${SITES.join(', ')}, not ${explicitSite}`)
  if (has('settings') && arg('settings') !== 'user') throw new UsageError(`--settings takes "user", not ${arg('settings')}`)
  if (has('times')) parseTimes(arg('times'))
  if (has('preflight')) {
    const pre = runPreflight({
      asar: arg('asar'),
      cache: arg('cache'),
      needsClaude: !(has('tree') && !has('plugin') && !has('shader') && !has('test')),
      needsVideo: has('video'),
    })
    if (json) console.log(JSON.stringify(pre, null, 1))
    else console.log(formatPreflightText(pre))
    if (!pre.ok) process.exitCode = 1
    return
  }
  const testFile = arg('test')
  if (has('test')) {
    if (!testFile) throw new UsageError('--test needs a *.test.ts or *.test.tsx file')
    if (!arg('shots')) throw new UsageError('--test needs --shots <dir>: it saves a PNG and a report per tree, and a contact sheet')
    const no = ['plugin', 'cwd', 'pane', 'props', 'press', 'input', 'submit', 'select', 'pointer', 'step-frames', 'no-shader', 'settle', 'tree', 'site', 'timeline', 'times', 'video', 'shader', 'frames', 'click', 'measure', 'rows', 'from-jsonl', 'last'].find(has)
    if (no) throw new UsageError(`--test takes no --${no}: the test decides each tree and its site`)
  }
  if (has('video') && !['timeline', 'times', 'step-frames'].some(has)) throw new UsageError('--video needs --timeline, --times or --step-frames: it joins the frames they draw')
  if (has('video') && !arg('shots')) throw new UsageError('--video needs --shots <dir>: it saves the video there, beside its frames')
  if (has('pair') && !has('test')) throw new UsageError('--pair needs --test: single-shot --shots runs already save preview.png in multi-mode')
  if (has('pair') && explicitModes && explicitModes.length < 2) throw new UsageError('--pair needs at least two --modes, such as light,dark')
  const settleMs = has('settle') ? (arg('plugin') ? parseSettle(arg('settle')) : (() => { throw new UsageError('--settle takes whole milliseconds (0 turns it off) and needs --plugin') })()) : undefined
  // --site transcript: its flags and its rows are checked before any Desktop lookup.
  let rows = null
  if (explicitSite === 'transcript') {
    const feeders = ['rows', 'from-jsonl'].filter(has)
    if (feeders.length !== 1) throw new UsageError('--site transcript needs one of --rows <file> or --from-jsonl <session.jsonl>')
    if (!arg('plugin')) throw new UsageError('--site transcript needs --plugin <mod dir>: each row is asked of its hooks')
    const no = ['tree', 'timeline', 'times', 'shader', 'frames', 'click', 'measure', 'step-frames', 'video', 'press', 'input', 'submit', 'select', 'pointer', 'pane', 'props', 'hover', 'crop'].find(has)
    if (no) throw new UsageError(`--site transcript takes no --${no}: it draws each row once, as answered`)
    if (has('last') && !has('from-jsonl')) throw new UsageError('--last needs --from-jsonl: it keeps the last rows of the session')
    const file = arg(feeders[0])
    if (!file) throw new UsageError(`--${feeders[0]} needs a file`)
    let text
    try { text = fs.readFileSync(file, 'utf8') } catch (e) { throw new UsageError(`--${feeders[0]}: cannot read ${file}: ${e.code ?? e.message}`) }
    try {
      rows = feeders[0] === 'rows' ? readRows(text) : rowsFromJsonl(text, { last: has('last') ? parseLast(arg('last')) : 30 })
    } catch (e) {
      throw new UsageError(e.message)
    }
    if (!rows.length) throw new UsageError(`--from-jsonl: ${file} holds no row the preview draws`)
  } else {
    const no = ['rows', 'from-jsonl', 'last'].find(has)
    if (no) throw new UsageError(`--${no} needs --site transcript`)
  }
  if (explicitSite === 'beside' && !arg('plugin')) throw new UsageError('--site beside needs --plugin <mod dir>: the preview names the cell a mod draws beside the prompt, and draws none')
  const shaderDir = arg('shader'), pluginDir = arg('plugin')
  if (has('frames') && !shaderDir && !pluginDir) throw new UsageError('--frames needs --shader or --plugin')
  if (has('click') && !shaderDir && !pluginDir) throw new UsageError('--click needs --shader or --plugin')
  if (has('click') && has('frames')) throw new UsageError('--click takes no --frames: the page clock runs free')
  if (has('measure') && !shaderDir && !pluginDir) throw new UsageError('--measure needs --shader or --plugin')
  const playFlag = ['frames', 'click', 'measure'].find(has)
  if (playFlag && has('no-shader')) throw new UsageError(`--${playFlag} plays the Shader, and --no-shader leaves it out`)
  if (playFlag && ['timeline', 'times', 'step-frames'].some(has)) throw new UsageError(`--${playFlag} takes no --timeline, --times or --step-frames: those draw the still picture, not the Shader`)
  if (has('measure') && (has('frames') || has('click'))) throw new UsageError('--measure takes no --frames or --click: it watches the player on the real clock, unpressed')
  if (has('frames')) parseFrames(arg('frames'))
  if (has('click')) parseClick(arg('click'))
  if (has('measure')) parseMeasure(arg('measure'))
  if (shaderDir && (has('timeline') || has('times'))) throw new UsageError('--shader takes no --timeline or --times')
  const actions = parseActions(argv)
  if (actions.length && !pluginDir) throw new UsageError(`--${actions[0].kind} needs --plugin`)
  if (has('video') && !has('timeline') && !has('times') && !actions.length) throw new UsageError('--video with --step-frames needs a step: --press, --input, --submit, --select or --pointer. Each one gives a frame to join')
  // A plain --plugin run looks at every place the mod draws; a flag that names one place or one thing in it keeps to that.
  const everywhere = Boolean(pluginDir) && !['site', 'pane', 'props', 'tree', 'hover', 'step-frames', 'timeline', 'times', 'frames', 'click', 'measure'].some(has)
  if (arg('shots') && !testFile) clearPreviewShots(path.resolve(arg('shots')))
  const { asar, version } = findAsar(arg('asar'))
  const { cache, bundle, found } = prepareBundle({ asar, version, cache: arg('cache') })
  const desktopInfo = { version, cache, engine: found.engineFile, sites: found.sitesFile, theme: found.themeFile, wire: Boolean(found.wire), shader: Boolean(found.shader) }
  say(`Claude Desktop ${version}: engine ${found.engineFile}, sites ${found.sitesFile}, theme ${found.themeFile}`)
  say(`cache ${cache}`)
  if (!found.wire) warn(`wire validation unavailable: ${found.wireMissing}; the preview checks only the tree's size limits, not Desktop's ui_render schema, so a tree Desktop refuses can still draw here`)
  const input = readInput({ tree: arg('tree'), site: explicitSite, theme: arg('theme'), settings: arg('settings'), timeline: arg('timeline'), times: arg('times') })
  if (has('video') && input.frames && input.frames.at(-1).t - input.frames[0].t > MAX_VIDEO_MS) throw new UsageError(`--video joins frames of at most ${MAX_VIDEO_MS / 60000} minutes, and these span ${Math.round((input.frames.at(-1).t - input.frames[0].t) / 60000)}`)
  let run = null, look = null, failed = false
  if (testFile) {
    run = await runTestTrees({ testFile })
    for (const wMsg of run.warnings) warn(`warning: ${wMsg}`)
    for (const it of run.items) say(`tree ${it.n} ${it.site} (${it.component}): ${it.test}${it.early ? ' (read before its time limit)' : ''}`)
    for (const s of run.skipped) say(`not drawn: ${s.component} on ${s.surface} in ${s.test}: ${s.reason}`)
    for (const s of run.steps) say(stepLine(s))
    input.items = testItems(run)
    input.site = input.items[0]?.site ?? 'pane'
    const blank = input.items.filter((it) => it.site !== 'theme' && it.site !== 'transcript' && isBlank(it.tree))
    for (const it of blank) say(`nothing to see in tree ${it.n}: the mod drew nothing there, or its hook failed`)
    if (blank.length && blank.length === input.items.length) { failed = true; say('NOTHING TO LOOK AT: every tree of this test is empty') }
  }

  if (pluginDir) {
    const stepFrames = has('step-frames')
    const live = await fetchPlugin({
      pluginDir: path.resolve(pluginDir),
      cwd: arg('cwd'),
      site: explicitSite ?? (arg('timeline') ? JSON.parse(fs.readFileSync(arg('timeline'), 'utf8')).site : null) ?? null,
      paneId: arg('pane'),
      customProps: parseJsonOrFile(arg('props')),
      themeOverride: input.theme,
      actions,
      stepFrames,
      stageSize: { width: w, height: h },
      rows,
      everywhere,
      declared: everywhere || (['pane', 'rail'].includes(explicitSite) && !arg('pane')) ? readDeclared(path.resolve(pluginDir)) : null,
      ...(settleMs !== undefined && { settleMs }),
    })
    input.site = live.site
    if (rows) {
      input.rows = live.rows
      for (const r of live.live.rows) say(`row ${r.n} ${r.component ?? r.native} ${r.requestId}: ${r.state}${r.rewritten ? ' (rewritten)' : ''}${r.unanswered ? ` (unanswered: ${r.unanswered})` : ''}`)
    }
    input.tree = input.tree ?? live.tree
    input.theme = live.theme ?? input.theme
    input.live = live.live
    input.wireSource = 'cli'
    if (live.frames) input.frames = live.frames
    // Resolved again now that the mod has drawn: before, a frame that names no tree had none to carry over.
    else if (input.frames) input.frames = readInput({ tree: arg('tree'), site: live.site, timeline: arg('timeline'), times: arg('times'), from: input }).frames
    say(`plugin ${live.plugin} (${live.cli})${live.live.panes.length ? `, panes ${live.live.panes.map((p) => p.id).join(',')}` : ''}${live.live.settle?.redraws ? `, settled after ${live.live.settle.waitedMs} ms (${live.live.settle.redraws} redraw${live.live.settle.redraws > 1 ? 's' : ''})` : ''}`)
    look = live.look
    // A module that did not load hooks nothing, so its places say nothing more than that.
    const isLoaded = !look.failures?.some((f) => f.event === 'load')
    if (!isLoaded) { look.places = look.places.filter((p) => p.state !== 'not hooked'); look.unseen = [] }
    const lineOf = (p) => (p.site === 'beside' && p.state === 'drawn' ? besideNote(p.tree) : placeLine(p))
    for (const p of look.places) say(p.note = lineOf(p))
    for (const u of look.unseen) say(`not looked at: ${placeName({ site: u.component ?? 'other places', id: u.id })}: ${u.reason}`)
    look.next = nextSteps(look.places, look.unseen, { test: firstTest(pluginDir), cwd: Boolean(arg('cwd')), settleMs: look.settleMs, waitedMs: look.waitedMs, running: live.live.settle?.running })
    for (const step of look.next) say(`next: ${step}`)
    if (!look.failures) warn('the engine wrote no log, so a hook that failed would not be named here')
    if (everywhere && isLoaded && look.declared === null) warn('claude plugin validate gave no list of what this mod hooks, so a place it draws in only at times may be missing here')
    // A failed hook is named with its place; any other failure, a module that did not load among them, on a line of its own.
    const told = new Set(look.places.filter((p) => p.failure).map((p) => p.failure.reason))
    for (const f of look.failures ?? []) if (!told.has(f.reason)) say(f.event === 'load' ? `FAILED the mod did not load: ${f.reason}` : `FAILED ${f.event}: its hook ${f.reason}`)
    // A status line and a toast are plain text the app draws: the run reads them, and no picture shows them.
    for (const [who, text] of Object.entries(live.live.statuses)) if (who === live.plugin && text) say(`status line, read as text: "${text}"`)
    for (const t of live.live.toasts) if (!t.plugin || t.plugin === live.plugin) say(`toast, read as text: "${t.text}"`)
    for (const text of look.log.slice(0, 5)) say(`the mod logged: ${text.replace(/\s+/g, ' ').slice(0, 300)}`)
    if (look.log.length > 5) say(`the mod logged ${look.log.length - 5} more: --json has them all`)
    const shown = look.places.filter((p) => p.state === 'drawn' && p.site !== 'beside')
    const hasFrame = input.site !== 'beside' && (input.frames ?? []).some((f) => !isBlank(f.tree) || (input.site === 'theme' && f.theme))
    // A row the mod rewrote draws natively with its new words, and a theme shows on every row.
    const hasRow = (input.rows ?? []).some((r) => r.state === 'drawn' || r.rewritten) || Boolean(rows && live.theme)
    const end = outcome(look, { plugin: live.plugin, hasPicture: shown.length > 0 || has('tree') || hasFrame || hasRow, hasText: Object.values(live.live.statuses).some(Boolean) || live.live.toasts.length > 0, isRows: Boolean(rows) })
    failed = end.failed
    if (end.isBlank) {
      // The page would draw its own sample mod here, so no page is opened.
      if (end.line) say(end.line)
      if (json) console.log(JSON.stringify({ ok: !failed, desktop: desktopInfo, site: live.site, plugin: live.plugin, shots: [], ...lookJson(look), ...(live.site === 'beside' && { note: besideNote(live.tree) }), live: live.live, warnings, meter: { elapsed_ms: Math.round(performance.now() - t0), shots: 0 } }, null, 1))
      if (failed) process.exitCode = 1
      return
    }
    if (everywhere) input.places = shown
    if (live.shader && !has('no-shader') && !input.frames && found.shader) {
      const measure = arg('measure') ? parseMeasure(arg('measure')) : null
      if (measure && !found.shader.metrics) throw new Error(found.shader.metricsMissing)
      input.shader = { ...live.shader, worker: measure ? found.shader.metrics : found.shader.worker, desktop: version, frames: arg('frames') ? parseFrames(arg('frames')) : null, click: arg('click') ? parseClick(arg('click')) : null, measure, control: measure ? validateCost(path.resolve(pluginDir)) : null }
      say(`shader worker ${found.shader.worker} (started by ${found.shader.backdropFile}), ${live.cli}`)
    }
    const whyStill = !live.shader ? `${live.plugin} draws no Shader behind the chat in this session` : !found.shader ? 'this Desktop build gave no shader worker' : has('no-shader') ? '--no-shader was given' : 'frames at set times draw the still picture'
    if (playFlag && !input.shader) { failed = true; warn(`FAILED --${playFlag}: ${whyStill}, so there is nothing to play`) }
    else if (live.shader && !input.shader) warn(`the Shader was not played, so its still picture shows: ${whyStill}`)
  }
  if (shaderDir) {
    if (input.frames) throw new UsageError('--shader takes no --timeline or --times')
    if (!found.shader) throw new Error('anchor "shader-worker" not found: no PointerBackdrop chunk names an existing /assets/shader-worker-*.js in this Desktop build')
    const measure = arg('measure') ? parseMeasure(arg('measure')) : null
    if (measure && !found.shader.metrics) throw new Error(found.shader.metricsMissing)
    const s = await fetchShader({ pluginDir: path.resolve(shaderDir), theme: input.theme })
    input.shader = { ...s, worker: measure ? found.shader.metrics : found.shader.worker, desktop: version, frames: arg('frames') ? parseFrames(arg('frames')) : null, click: arg('click') ? parseClick(arg('click')) : null, measure, control: measure ? validateCost(path.resolve(shaderDir)) : null }
    say(`shader worker ${found.shader.worker} (started by ${found.shader.backdropFile}), ${s.cli}`)
  }
  if (!pluginDir && !testFile && !shaderDir && input.site !== 'theme' && (input.frames ?? [input]).some((f) => !f.tree && !f.blank)) warn("the picture shows the preview's own sample, not a mod: no --plugin, --test or --tree gave one")
  const shots = arg('shots')
  const defaultModes = input.settings ? input.settings.mode : (input.theme?.overrideColorScheme === 'light' || input.theme?.overrideColorScheme === 'dark' ? input.theme.overrideColorScheme : 'light,dark')
  const modes = explicitModes ?? parseModes(defaultModes)
  if (has('pair') && modes.length < 2) throw new UsageError('--pair needs at least two --modes, such as light,dark')
  const pages = new Map()
  const server = await startServer({ bundle, input, saveDir: shots ? path.resolve(shots) : path.join(cache, 'out'), port, pages })
  const base = `http://127.0.0.1:${server.address().port}`
  if (!shots) {
    if (json) console.log(JSON.stringify({ ok: !failed, mode: 'serve', base, ...(look && lookJson(look)), urls: { light: `${base}/preview.html?mode=light`, dark: `${base}/preview.html?mode=dark` }, desktop: desktopInfo, site: input.site, warnings, meter: { elapsed_ms: Math.round(performance.now() - t0) } }, null, 1))
    else console.log(`${base}/preview.html?mode=light  ${base}/preview.html?mode=dark`)
    return
  }
  const reducedMotion = has('reduced-motion')
  const hover = arg('hover', null)
  const crop = parsed.crop
  const out = path.resolve(shots)
  if (input.items) clearTestShots(out)
  const treeName = (n, m) => `tree-${String(n).padStart(4, '0')}-${m}`
  const list = input.frames
    ? modes.flatMap((m) => input.frames.map((f, i) => ({ url: `${base}/preview.html?mode=${m}&frame=${i}`, name: `frame-${String(i).padStart(4, '0')}-${m}`, mode: m, t: f.t, svgTime: f.svgTime })))
    : input.items
      // A step's transcript takes the whole document, uncropped, as --site transcript does.
      ? modes.flatMap((m) => input.items.map((it) => ({ url: `${base}/preview.html?mode=${m}&item=${it.n}`, name: treeName(it.n, m), mode: m, ...(it.rows && { full: true, crop: false }) })))
      : input.places
        // A backdrop fills the window, so a crop would leave it out.
        ? modes.flatMap((m) => input.places.map((p, n) => ({ url: `${base}/preview.html?mode=${m}${n ? `&place=${n}&as=${placeFile(input.places, n)}` : ''}`, name: `${placeFile(input.places, n)}-${m}`, mode: m, ...(p.site === 'theme' && input.theme?.backdrop && { crop: false }) })))
        // A transcript takes the whole document, in bands of at most 4,096 px, so every row is in a PNG.
        : modes.map((m) => ({ url: `${base}/preview.html?mode=${m}`, name: `preview-${m}`, mode: m, ...(input.rows && { full: true }) }))
  const allDiagnostics = []
  const shotEntries = []
  const shaderReports = []
  const videoFiles = []
  const sheets = []
  let pairInfo = null
  let testSummary = null
  // Light and dark side by side in one preview.png, a row for each place, so one picture shows the whole mod; a place that
  // would take it past SHEET_PX starts preview-2.png. Drawn by the browser that took the PNGs, once they are saved.
  const sheetShots = (results) => {
    if (input.frames || input.items || input.rows || modes.length < 2 || results.some((r) => r?.status !== 'ok')) return []
    const count = input.places?.length ?? 1
    const rows = Array.from({ length: count }, (_, n) => ({ label: input.places ? placeName(input.places[n]) : '', files: modes.map((m, k) => path.basename(results[k * count + n].file)) }))
    const wide = joinedWidth(out, rows.map((r) => r.files), w), width = (wide - 16 * (modes.length - 1)) / modes.length
    const heights = rows.map((r) => LABEL_PX + Math.max(...r.files.map((f) => { const s = pngSize(path.join(out, f)); return s.height * Math.min(1, width / s.width) })))
    return groupRows(heights, SHEET_PX).map((group, k) => {
      const name = k ? `preview-${k + 1}` : 'preview'
      pages.set(`${name}.html`, count === 1 ? pairPage(rows[0].files) : sheetPage(group.map((i) => rows[i])))
      sheets.push({ name, places: input.places ? group.map((i) => placeName(input.places[i])) : null })
      return { url: `${base}/__out/${name}.html`, name, mode: 'light', crop: 0, width: wide }
    })
  }
  try {
    const every = await capture(list, out, w, h, { reducedMotion, serial: Boolean(input.shader?.measure), hover, crop, next: sheetShots })
    const results = every.slice(0, list.length)
    for (let i = 0; i < results.length; i++) {
      const r = results[i]
      const of = input.places?.length > 1 ? `\t(${placeName(input.places[i % input.places.length])})` : ''
      for (const s of r.slices ?? [r]) say(`${s.file}\t${r.status}\t${s.sha256}${of}`)
      if (r.status === 'timeout') warn(`FAILED ${list[i].name}: the page had not started to draw after 30 s, twice, so this picture may be empty; run it again when this computer is less busy`)
      shotEntries.push({ name: list[i].name, mode: r.mode, file: r.file, status: r.status, sha256: r.sha256, ...(r.slices && { slices: r.slices }) })
      failed ||= r.status !== 'ok'
    }
    if (run) {
      const shot = new Map(results.map((r, i) => [list[i].name, r]))
      const items = input.items.map(({ tree, rows, theme, ...it }) => {
        const files = {}, st = {}, diagnostics = {}
        for (const m of modes) {
          const name = treeName(it.n, m), repFile = path.join(out, `${name}.json`)
          // A whole-document shot taller than one band is saved as <name>-1.png and on; the sheet shows the first band.
          files[m] = shot.get(name)?.file ? path.basename(shot.get(name).file) : `${name}.png`
          st[m] = shot.get(name)?.status
          const read = readPreviewReport(repFile)
          const rep = read.ok ? read.data : null
          // Without its report nothing judged this picture, so the run cannot pass.
          if (!read.ok) { failed = true; warn(`FAILED ${name}: ${read.error}`) }
          diagnostics[m] = (rep?.diagnostics ?? []).map((d) => d.code)
          for (const d of rep?.diagnostics ?? []) allDiagnostics.push({ mode: m, item: it.n, ...d })
          if (rep?.diagnostics?.length) say(`diagnostics ${name}: ${rep.diagnostics.map((d) => `${d.code} (${d.message})`).join('; ')}`)
        }
        return { ...it, files, status: st, diagnostics }
      })
      const manifest = { test: path.basename(testFile), cli: run.cli, desktop: version, exit: run.exit, modes, items, skipped: run.skipped, steps: run.steps }
      fs.writeFileSync(path.join(out, 'contact-sheet.html'), contactSheet(manifest))
      const pairJobs = has('pair') ? testPairJobs(items, modes, shot, base) : []
      for (const job of pairJobs) pages.set(job.htmlFile, pairPage(job.files))
      const drawn = items.map((it) => modes.map((m) => it.files[m])).filter((files) => files.every((f) => fs.existsSync(path.join(out, f))))
      const sheetWide = joinedWidth(out, drawn, w, { gap: 12, extra: 32 + 2 * modes.length }) // its padding and the borders
      const [sheet, ...pairResults] = await capture([{ url: `${base}/__out/contact-sheet.html`, name: 'contact-sheet', mode: 'light', full: true, width: sheetWide }, ...pairJobs.map((j) => ({ ...j.shot, width: joinedWidth(out, [j.files], w) }))], out, w, h)
      for (const s of sheet.slices ?? [sheet]) say(`${s.file}\t${sheet.status}\t${s.sha256}`)
      failed ||= sheet.status !== 'ok'
      for (let i = 0; i < pairJobs.length; i++) {
        const job = pairJobs[i], pr = pairResults[i]
        if (pr?.status === 'ok') {
          job.item.pair = path.basename(pr.file)
          say(`${pr.file}\tok\t${pr.sha256}\t(${modes.join(' | ')})`)
        } else {
          failed = true
          say(`${job.name}.png not saved (${pr?.status ?? 'missing'})`)
        }
      }
      fs.writeFileSync(path.join(out, 'trees.json'), JSON.stringify(manifest, null, 1))
      testSummary = { file: path.basename(testFile), exit: run.exit, items: items.length, skipped: run.skipped.length, steps: run.steps.length }
      if (run.exit !== 0) { failed = true; say(`the test run exited ${run.exit}; its trees were still drawn:\n${run.output}`) }
    }
    if (!input.frames && !input.items) for (const m of modes) for (let n = 0; n < (input.places?.length ?? 1); n++) {
      const base = input.places ? placeFile(input.places, n) : 'preview'
      const where = input.places?.length > 1 ? placeName(input.places[n]) : null
      const read = readPreviewReport(path.join(out, `${base}-${m}.json`))
      if (!read.ok) {
        failed = true
        warn(`FAILED ${base}-${m}: ${read.error}`)
        continue
      }
      const rep = read.data
      // The page settles the rows again after its wire check, so a row it changed is printed with the state it drew.
      for (const e of rep.rows ?? []) {
        const before = input.live?.rows?.find((r) => r.n === e.n)
        if (before && (before.state !== e.state || before.unanswered !== e.unanswered)) say(`row ${e.n} ${e.component ?? e.native} ${e.requestId}: ${e.state} in ${m} after the page's wire check${e.unanswered ? ` (unanswered: ${e.unanswered})` : ''}`)
      }
      for (const d of rep.diagnostics ?? []) allDiagnostics.push({ mode: m, ...(where && { place: where }), ...d })
      say(diagnosticsLine(where ? `${m} ${where}` : m, rep.diagnostics))
    }
    // A frame is a drawing like any other: what Desktop refuses in one is missing there in the app too.
    if (input.frames) for (const m of modes) {
      const names = list.filter((s) => s.mode === m).map((s) => s.name), at = new Map()
      for (const name of names) {
        const read = readPreviewReport(path.join(out, `${name}.json`))
        if (!read.ok) { failed = true; warn(`FAILED ${name}: ${read.error}`); continue }
        for (const d of read.data.diagnostics ?? []) {
          allDiagnostics.push({ mode: m, frame: name, ...d })
          const what = `${d.code} (${d.message})`
          at.set(what, [...(at.get(what) ?? []), name])
        }
      }
      const lines = [...at].map(([what, frames]) => `${what} in ${frames.length} of ${names.length} frames, first ${frames[0]}`)
      say(`diagnostics ${m}: ${lines.length ? `${lines.slice(0, 5).join('; ')}${lines.length > 5 ? `; and ${lines.length - 5} more in the frame reports` : ''}` : `none in ${names.length} frames`}`)
    }
    // A diagnostic of severity error means Desktop refused what the mod gave it, so the app shows nothing there.
    if (allDiagnostics.some((d) => d.severity === 'error')) failed = true
    // The joined pictures are a convenience: a failure is printed, and the run's result stays that of the mode PNGs.
    every.slice(list.length).forEach((both, k) => {
      sheets[k] = { file: both.file, status: both.status, sha256: both.sha256, ...(sheets[k].places && { places: sheets[k].places }) }
      pairInfo ??= sheets[k]
      say(both.status === 'ok' ? `${both.file}\tok\t${both.sha256}\t(${modes.join(' | ')}${sheets[k].places?.length > 1 || sheets.length > 1 ? `: ${sheets[k].places.join(', ')}` : ''})` : `${path.basename(both.file)} not saved (${both.status}); the mode PNGs above stand`)
    })
    if (input.shader) for (const m of modes) {
      const summary = processShaderModeReport({ out, mode: m, shaderSpec: input.shader })
      for (const line of summary.lines) say(line)
      shaderReports.push({ mode: m, ok: summary.ok, ...(summary.error && { error: summary.error }), ...(summary.shader && { status: summary.shader.status, size: summary.shader.size, sharpness: summary.shader.sharpness, frost: summary.shader.frost, frames: summary.shader.frames, click: summary.shader.click, runtime: summary.shader.runtime }) })
      if (summary.failed) failed = true
    }
    if (input.frames) {
      fs.writeFileSync(path.join(out, 'frames.json'), JSON.stringify({ reducedMotion, frames: results }, null, 1))
      if (has('video')) for (const m of modes) {
        const mine = results.filter((r) => r.mode === m)
        const video = makeVideo(mine.map((r) => r.file), mine.map((r) => r.t), path.join(out, `video-${m}.mp4`))
        if (video) videoFiles.push({ mode: m, file: video })
        else failed = true
        if (video) say(video)
        else warn('FAILED --video: ffmpeg is not on the PATH, so there is no video; the PNG frames stay')
      }
    }
  } finally {
    server.close()
  }
  if (json) {
    console.log(JSON.stringify({
      ok: !failed,
      desktop: desktopInfo,
      site: input.site,
      modes,
      shots: shotEntries,
      diagnostics: allDiagnostics,
      warnings,
      ...(look && lookJson(look)),
      ...(pairInfo && { pair: pairInfo }),
      ...(sheets.length > 1 && { sheets }),
      ...(input.live && { live: input.live }),
      ...(testSummary && { test: testSummary }),
      ...(shaderReports.length && { shader: shaderReports }),
      ...(videoFiles.length && { videos: videoFiles }),
      meter: { elapsed_ms: Math.round(performance.now() - t0), shots: shotEntries.length, diagnostics: allDiagnostics.length },
    }, null, 1))
  }
  if (failed) process.exitCode = 1
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const jsonWanted = process.argv.slice(2).includes('--json')
  main(process.argv.slice(2)).catch((e) => {
    const code = e instanceof UsageError ? 'USAGE_ERROR' : (typeof e?.code === 'string' ? e.code : 'RUNTIME_ERROR')
    const fix_hint = e?.fix_hint ?? (e instanceof UsageError
      ? 'Run `node scripts/desktop-preview/preview.mjs --help` for valid flags and arguments'
      : 'Run `node scripts/desktop-preview/preview.mjs --preflight --json` to inspect Desktop, browser, cache, and CLI readiness')
    console.error(e.message)
    if (jsonWanted) console.log(JSON.stringify({ ok: false, error: { code, message: e.message, fix_hint } }, null, 1))
    process.exit(e instanceof UsageError ? 2 : 1)
  })
}
