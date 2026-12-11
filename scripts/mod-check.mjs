#!/usr/bin/env node
// mod-check: every source check of a Claude Code mod in one call, with one exit code and one report.
//
//   node scripts/mod-check.mjs [--json] [--only a,b] [--skip a,b] [--timeout <s>]
//                              [--types <claude-code.d.ts>] [--exceptions <colors.json>] [--allow <look.json>] <mod dir>...
//
// Checks, in order: validate (`claude plugin validate`), test (`claude plugin test`, when hooks/hooks.json exists),
// colors (scripts/check-mod-colors.js, with the mod's engine-laid types, --types, or else the bundled plugin-authoring
// skill's types, named in `types_from`), look (the shape rules a regex can see), types (`tsc` with skipLibCheck off,
// through the mod's tsconfig.json, or else the engine-laid or bundled types). Each reports pass, fail, skipped (with the reason) or error (with a fix_hint).
// --json prints { ok, mods: [{ mod, ok, checks: [{ check, status, ms, findings, reason, fix_hint, output }] }] }.
// Every finding is { file, line, check, rule, value, message, fix }; `rule` is the number of a rule in
// skills/mod-native-guide/references/builds-and-rules.md ("Rules that decide most reviews"), `sites` for its site table,
// a TS code for types, or `validate` for an error `claude plugin validate` printed, whose `file` is the file or
// plugin.json field the CLI named.
// Exit 0: nothing failed. 1: a check failed. 2: bad arguments, or a check could not run (see its fix_hint).
// Source checks never prove a look: Desktop light, Desktop dark and terminal screenshots do.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CHECKS = ['validate', 'test', 'colors', 'look', 'types']

// ---- look: the rules a regex can see -------------------------------------------------------------------------
// Words written in capitals wherever they appear: code markers and acronyms, not a label set in capitals.
const ACRONYMS = new Set('TODO FIXME HACK XXX API CLI CSS CSV DNS GPU CPU HTML HTTP HTTPS JSON JWT MCP PDF RAM SDK SQL SSH SVG TLS URL UTC UUID XML YAML'.split(' '))
const NATIVE_TITLES = 'Contexto Context Cambios Changes Archivos Files Resultados Results Entorno Environment Uso Usage Memoria Memory Diff Terminal'.split(' ')
const LOOK = {
  glyph: ['6', 'A block glyph draws a meter Desktop never does', 'Draw the meter as a thin round Box track with a fill child (recipes.md, meters)'],
  size: ['2', 'A fractional size is half a line on Desktop and a whole row in the terminal', 'Use a step (xs-xl) on the parent gap, or branch on e.surface'],
  next: ['sites', 'A hook on a shared site that never calls next(e) hides every other plugin there', 'Return next(e) when quiet, and compose your row with it'],
  caps: ['9', 'A label in capitals; the host writes sentence case', 'Write it in sentence case'],
  title: ['14', 'Desktop already has a surface with this title', 'Name the pane after what only your mod shows'],
  alt: ['17', 'An Svg with an empty alt says nothing where Svg cannot draw', 'Give every Svg a non-empty alt'],
  fragment: ['17', 'A fragment stacks or is refused; siblings belong in a Box', 'Wrap the siblings in a Box'],
  child: ['4', 'A Button holds strings and Text only; Desktop ignores the rest', 'Put state in the Button text and dimColor'],
  gap: ['3', 'Buttons side by side with no gap touch on Desktop', 'Give the row Box columnGap="xs"'],
  wrap: ['3', 'A wrapping row with no rowGap puts the next line flush under the first', 'Add rowGap="xs" to the Box'],
  locale: ['15', 'A locale-aware call with no locale formats in en-US whatever the interface language', 'Pass the interface language as the locale'],
}
const sourceFiles = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name)
  return e.isDirectory() ? (['node_modules', 'tests'].includes(e.name) ? [] : sourceFiles(p)) : /\.(tsx?|jsx?|mjs)$/.test(e.name) && !/\.test\.|\.d\.ts$/.test(e.name) ? [p] : []
})
const objectSpan = (src, from) => { let depth = 0; for (let i = from; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) return src.slice(from, i + 1) } return src.slice(from) }
// The drawn text of a UI string: each ${...} keeps only the string literals inside it.
const drawn = (raw) => {
  let out = '', i = 0
  while (i < raw.length) {
    if (raw[i] === '\\') { out += raw.slice(i, i + 2); i += 2 }
    else if (raw.startsWith('${', i)) {
      let depth = 1
      i += 2
      out += ' '
      while (i < raw.length && depth) {
        const c = raw[i]
        if (c === "'" || c === '"') { let j = i + 1; while (j < raw.length && raw[j] !== c) j += raw[j] === '\\' ? 2 : 1; out += raw.slice(i + 1, j) + ' '; i = j + 1 }
        else { if (c === '{') depth++; else if (c === '}') depth--; i++ }
      }
    } else out += raw[i++]
  }
  return out
}
// The opening tag at `at`; a `>` inside {...} or quotes does not end it.
const openTag = (src, at) => {
  let depth = 0, quote = ''
  for (let i = at + 1; i < src.length; i++) {
    const c = src[i]
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = '' }
    else if (c === '"' || c === "'" || c === '`') quote = c
    else if (c === '{') depth++
    else if (c === '}') depth--
    else if (c === '>' && depth === 0) return { text: src.slice(at, i + 1), end: i + 1, isClosed: src[i - 1] === '/' }
  }
  return { text: src.slice(at), end: src.length, isClosed: true }
}
// Buttons the Box whose body starts at `from` draws side by side: a {...} holding Buttons counts once (a ternary
// draws one), twice when it maps a list; Buttons inside a Box of their own do not count.
const rowButtons = (src, from) => {
  let boxes = 0, braces = 0, count = 0, held = 0, start = 0
  const re = /<\/?Box\b|<Button\b|[{}]/g
  re.lastIndex = from
  for (let m; (m = re.exec(src));) {
    const t = m[0]
    if (t === '{') { if (braces++ === 0) { held = 0; start = m.index } }
    else if (t === '}') { if (--braces === 0 && held) count += /\.map\(/.test(src.slice(start, m.index)) ? 2 : 1 }
    else if (t === '</Box') { if (boxes-- === 0) return count }
    else {
      const tag = openTag(src, m.index)
      re.lastIndex = tag.end
      if (t === '<Box') { if (!tag.isClosed) boxes++ }
      else if (boxes === 0) { if (braces) held++; else count++ }
    }
  }
  return count
}
// Strings a person reads: catalog members (EN, ES, *STRINGS, *LABELS, *TEXT), JSX text, label/title, toast/status text.
const uiStrings = (src) => {
  const out = []
  const str = /(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g
  for (const m of src.matchAll(/const\s+(?:EN|ES|\w*(?:STRINGS|LABELS|TEXT))\b[^=]*=\s*\{/g)) {
    const at = m.index + m[0].length - 1
    for (const s of objectSpan(src, at).matchAll(str)) out.push({ index: at + s.index + 1, text: s[2] })
  }
  for (const m of src.matchAll(/>([^<>{}\n]*[\p{L}][^<>{}\n]*)</gu)) out.push({ index: m.index + 1, text: m[1] })
  for (const m of src.matchAll(/\b(?:label|title)\s*[=:]\s*\{?\s*(['"])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) out.push({ index: m.index, text: m[2] })
  for (const m of src.matchAll(/\$\.ui\.(?:toast|status)\(\s*(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) out.push({ index: m.index, text: m[2] })
  return out
}

function lookFindings(mod, allow = []) {
  const hooks = path.join(mod, 'hooks')
  if (!fs.existsSync(hooks)) return []
  const rows = []
  for (const f of sourceFiles(hooks)) {
    const file = path.relative(mod, f).split(path.sep).join('/')
    const jsx = /\.(tsx|jsx)$/.test(f)
    const src = fs.readFileSync(f, 'utf8').split('\n').map((l) => l.replace(/(^|[^:'"`])\/\/.*$/, '$1')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
    const lineOf = (i) => src.slice(0, i).split('\n').length
    const flag = (i, check, value) => {
      if (allow.some((a) => file.endsWith(a.file) && a.value === value)) return
      const [rule, message, fix] = LOOK[check]
      rows.push({ file, line: lineOf(i), check: 'look', rule, value, message: `${check}: ${message}`, fix })
    }
    for (const { index, text: raw } of uiStrings(src)) {
      const text = drawn(raw)
      if (/[▰▱█▓░]/.test(text)) flag(index, 'glyph', text)
      const caps = [...text.matchAll(/(?<![\p{L}\d_])\p{Lu}{3,}(?![\p{L}\d_])/gu)].find((m) => !ACRONYMS.has(m[0]))
      if (caps && !/\d/.test(text)) flag(index, 'caps', caps[0])
    }
    for (const m of src.matchAll(/\$\.ui\.open\(\{[^}]*title:\s*['"]([^'"]+)['"]/g)) if (NATIVE_TITLES.includes(m[1])) flag(m.index, 'title', m[1])
    for (const m of src.matchAll(/\balt=(?:""|''|\{\s*(?:""|'')\s*\})/g)) flag(m.index, 'alt', 'alt=""')
    if (jsx) {
      for (const m of src.matchAll(/<>(?=\s*[<{\n])/g)) flag(m.index, 'fragment', '<>')
      for (const m of src.matchAll(/<Button\b(?:[^>/]|\/(?!>)|(?<==)>)*(?<![/=])>([\s\S]*?)<\/Button>/g)) { const bad = /<(?!\/)(?:ui\.)?(?!Text\b)([A-Z]\w*)/.exec(m[1]); if (bad) flag(m.index, 'child', `<${bad[1]}>`) }
      for (const m of src.matchAll(/<Box\b/g)) {
        const tag = openTag(src, m.index)
        if (tag.isClosed) continue
        const has = (name) => new RegExp(`\\b${name}\\s*=`).test(tag.text)
        const key = /\bkey\s*=\s*\{?\s*(['"])([^'"]*)\1/.exec(tag.text)
        const named = (what) => (key ? `${what} key="${key[2]}"` : what)
        const direction = /\bflexDirection\s*=\s*(\{[^}]*\}|"[^"]*"|'[^']*')/.exec(tag.text)?.[1]
        if ((!direction || /row/.test(direction)) && !has('gap') && !has('columnGap') && rowButtons(src, tag.end) > 1) flag(m.index, 'gap', named('gap'))
        if (/\bflexWrap\s*=\s*\{?\s*['"]wrap/.test(tag.text) && !has('gap') && !has('rowGap')) flag(m.index, 'wrap', named('rowGap'))
      }
      if (!/\be\.surface\b|surface\s*[:=]/.test(src)) for (const m of src.matchAll(/\b(height|marginTop|marginBottom|marginX|marginY)\s*[=:]\s*\{?\s*(0?\.\d+)/g)) flag(m.index, 'size', `${m[1]}=${m[2]}`)
    }
    for (const m of src.matchAll(/\bnew\s+Intl\.\w+\(\s*\)|\.toLocale\w*\(\s*\)/g)) flag(m.index, 'locale', m[0])
    for (const m of src.matchAll(/on\(\s*['"]ui\.render['"]\s*,\s*\{[^}]*component:\s*['"](AbovePrompt|SessionMode)['"]/g)) {
      const end = src.indexOf('\n  on(', m.index + 1)
      if (!/\bnext\s*\(/.test(src.slice(m.index, end < 0 ? undefined : end))) flag(m.index, 'next', m[1])
    }
  }
  return rows.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}

// ---- runners --------------------------------------------------------------------------------------------------
const run = (cmd, args, { shell = process.platform === 'win32', ...opts } = {}) => {
  if (shell) args = args.map((a) => (/\s/.test(a) ? `"${a}"` : a))
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell, stdio: ['ignore', 'pipe', 'pipe'], ...opts })
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, error: r.error }
}
const tail = (s, n = 20) => s.trim().split(/\r?\n/).slice(-n).join('\n')
const missing = (r) => r.error?.code === 'ENOENT' || r.status === 127 || (process.platform === 'win32' && r.status === 1 && /is not recognized as an internal or external command/.test(r.out))
// A run cut off by --timeout left partial output: report the timeout, never what the partial output seems to say.
const timedOut = (r, timeout) => r.error?.code === 'ETIMEDOUT' && { status: 'error', reason: `timed out after ${timeout / 1000} s`, fix_hint: 'Raise --timeout' }

function claudeCheck(sub, mod, timeout) {
  const r = run('claude', ['plugin', sub, mod], { timeout })
  if (missing(r)) return { status: 'error', reason: '`claude` is not on PATH', fix_hint: 'Install Claude Code, or pass --skip validate,test' }
  if (timedOut(r, timeout)) return timedOut(r, timeout)
  if (r.error) return { status: 'error', reason: String(r.error.message), fix_hint: 'Raise --timeout' }
  if (r.status === 0) return { status: 'pass' }
  const findings = sub === 'validate' ? validateFindings(r.out, mod) : []
  return { status: 'fail', ...(findings.length && { findings }), output: tail(r.out) }
}

// `validate` prints its errors first ("✘ Found N error(s):", then "  ❯ <file or field>: [line N: ]<message>", each
// optionally followed by a deeper "Fix:" line) and its warnings and plugin-directory checks after, so the tail hides them.
function validateFindings(out, mod) {
  const rows = []
  let inBlock = false
  for (const l of out.split(/\r?\n/)) {
    if (/Found \d+ errors?:\s*$/.test(l)) { inBlock = true; continue }
    if (!inBlock || !l.trim()) continue
    if (!/^\s/.test(l)) { inBlock = false; continue }
    const fix = l.match(/^\s+Fix:\s*(.*)$/)
    if (fix && rows.length) { rows.at(-1).fix = fix[1]; continue }
    const m = l.match(/^\s+❯\s*(?:(.*?):\s+)?(?:line (\d+):\s*)?(.*)$/)
    if (m) rows.push({ file: m[1] ?? '', line: Number(m[2] ?? 0), check: 'validate', rule: 'validate', value: m[1] ?? '', message: m[3], fix: `Run \`claude plugin validate ${mod}\` for the full output` })
  }
  return rows
}

// A mod in a folder no session has loaded has no engine-laid types. The CLI unpacks its bundled plugin-authoring
// skill, engine types included, under <temp>/claude/bundled-skills/<version>/<hash>/; take the copy unpacked last,
// which is the running CLI's, and name it in the report. MOD_KIT_BUNDLED_SKILLS names another root.
function bundledTypes() {
  const root = process.env.MOD_KIT_BUNDLED_SKILLS ?? path.join(os.tmpdir(), 'claude', 'bundled-skills')
  const ls = (d) => { try { return fs.readdirSync(d).map((e) => path.join(d, e)) } catch { return [] } }
  return ls(root).flatMap(ls).map((h) => path.join(h, 'plugin-authoring', 'types', 'claude-code.d.ts'))
    .filter((p) => fs.existsSync(p)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]
}

function colorsCheck(mod, opts) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-check-'))
  try {
    const out = path.join(tmp, 'colors.json')
    const args = [path.join(HERE, 'check-mod-colors.js'), ...(opts.types ? ['--types', opts.types] : []), ...(opts.exceptions ? ['--exceptions', opts.exceptions] : []), '--json', out, mod]
    const r = run(process.execPath, args, { shell: false, timeout: opts.timeout })
    if (timedOut(r, opts.timeout)) return timedOut(r, opts.timeout)
    if (r.status === 2) return { status: 'error', reason: tail(r.out, 3), fix_hint: 'Pass --types with the claude-code.d.ts in the types/ folder of the bundled plugin-authoring skill, or open a Claude Code session with the mod loaded once so the engine lays .claude-plugin/types/' }
    const { findings, summary } = JSON.parse(fs.readFileSync(out, 'utf8'))
    const rows = findings.filter((f) => f.status !== 'theme-input').map((f) => ({ file: f.file, line: f.line, check: 'colors', rule: '1', value: f.value, message: `${f.rule}${f.status === 'violation' ? '' : ` (${f.status})`}`, fix: f.rule === 'stale-exception' ? 'Remove the exception the source no longer needs' : 'Paint with a ThemeKey; a raw value needs an approved entry in --exceptions' }))
    return { status: rows.length ? 'fail' : 'pass', findings: rows, ...(summary.themeInputs && { theme_inputs: summary.themeInputs }), ...(opts.bundledTypes && { types_from: opts.bundledTypes }) }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

// With no tsconfig.json of its own, a mod is checked through a temporary one: the engine-laid config when the mod has
// one, or else the bundled plugin-authoring types over hooks/, types/ and tests/, named in `types_from`.
function typesCheck(mod, opts) {
  if (fs.existsSync(path.join(mod, 'tsconfig.json'))) return tscCheck(mod, mod, opts.timeout)
  const laid = path.join(mod, '.claude-plugin', 'types', 'tsconfig.json')
  const bundled = fs.existsSync(laid) ? undefined : (opts.bundledTypes ?? bundledTypes())
  if (!fs.existsSync(laid) && !bundled) return { status: 'skipped', reason: 'no tsconfig.json and no engine types', fix_hint: 'Add tsconfig.json: { "extends": "./.claude-plugin/types/tsconfig.json", "compilerOptions": { "noEmit": true } }, and open a Claude Code session with the mod loaded once so the engine lays its types' }
  const slash = (p) => path.resolve(p).split(path.sep).join('/')
  const config = bundled
    ? { compilerOptions: { target: 'es2023', lib: ['es2023'], module: 'esnext', moduleResolution: 'bundler', strict: true, noUncheckedIndexedAccess: true, jsx: 'react', jsxFactory: 'h', jsxFragmentFactory: 'Fragment', types: [] }, files: [slash(bundled)], include: ['hooks', 'types', 'tests'].map((d) => `${slash(mod)}/${d}`) }
    : { extends: slash(laid) }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-check-types-'))
  try {
    fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify(config))
    return { ...tscCheck(tmp, mod, opts.timeout), ...(bundled && { types_from: bundled }) }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

function tscCheck(project, mod, timeout) {
  const r = run('tsc', ['-p', project, '--skipLibCheck', 'false', '--noEmit', '--pretty', 'false'], { timeout, shell: true })
  if (missing(r)) return { status: 'error', reason: '`tsc` is not on PATH', fix_hint: 'npm install -g typescript, or pass --skip types' }
  if (timedOut(r, timeout)) return timedOut(r, timeout)
  const global = r.out.match(/^error TS\d+: .*$/gm)
  if (global) return { status: 'error', reason: global.join('\n'), fix_hint: 'Open a Claude Code session with the mod loaded once so the engine lays .claude-plugin/types/' }
  const errors = [...r.out.matchAll(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/gm)]
  // Errors in the engine-laid .claude-plugin/types/ are not the mod's to fix.
  const own = errors.map(([, f, line, code, msg]) => ({ file: path.relative(mod, path.resolve(f)).split(path.sep).join('/'), line: Number(line), check: 'types', rule: code, value: code, message: msg, fix: 'Fix the type error' }))
    .filter((f) => !f.file.includes('.claude-plugin/types/') && !f.file.startsWith('../'))
  if (r.status !== 0 && own.length === 0) {
    const syntax = errors.some((e) => /^TS1\d{3}$/.test(e[3]))
    return { status: 'error', reason: syntax ? 'a syntax error in the engine types stopped tsc, so the mod was not checked' : 'the mod was checked and is clean, but the engine types are broken', fix_hint: 'Update Claude Code and reopen a session with the mod so it lays its types again', output: tail(r.out) }
  }
  return { status: own.length ? 'fail' : 'pass', findings: own }
}

// ---- main -----------------------------------------------------------------------------------------------------
function main(argv) {
  const opts = { json: false, only: CHECKS, skip: [], timeout: 300_000, mods: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i] }
    if (a === '--json') opts.json = true
    else if (a === '--only') opts.only = v().split(',')
    else if (a === '--skip') opts.skip = v().split(',')
    else if (a === '--timeout') opts.timeout = Number(v()) * 1000
    else if (a === '--types') opts.types = v()
    else if (a === '--exceptions') opts.exceptions = v()
    else if (a === '--allow') opts.allowFile = v()
    else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].replace(/^#!.*\n/, '').replace(/^\/\/ ?/gm, '')); return 0 }
    else if (a.startsWith('--')) return usage(`unknown flag ${a}`)
    else opts.mods.push(a)
  }
  const bad = [...opts.only, ...opts.skip].filter((c) => !CHECKS.includes(c))
  if (bad.length) return usage(`unknown check ${bad.join(', ')}; checks are ${CHECKS.join(', ')}`)
  if (!opts.mods.length) return usage('name at least one mod folder')
  if (!(opts.timeout > 0)) return usage('--timeout takes seconds > 0')
  for (const m of opts.mods) if (!fs.existsSync(path.join(m, '.claude-plugin', 'plugin.json'))) return usage(`${m} has no .claude-plugin/plugin.json`)
  let allow = []
  if (opts.allowFile) {
    allow = JSON.parse(fs.readFileSync(opts.allowFile, 'utf8'))
    if (!Array.isArray(allow)) return usage(`--allow takes a JSON array of { file, value, reason, by, approved }, not ${typeof allow}`)
    const wrong = allow.find((a) => !a.file || !a.value || !a.reason || !a.by || !/^\d{4}-\d{2}-\d{2}$/.test(a.approved ?? ''))
    if (wrong) return usage(`allow entry needs file, value, reason, by, approved (YYYY-MM-DD): ${JSON.stringify(wrong)}`)
  }
  // One mod's engine-laid types serve every mod named, since ThemeKey is the engine's, not the mod's.
  opts.types ??= opts.mods.map((m) => path.join(m, '.claude-plugin', 'types', 'claude-code', 'index.d.ts')).find((p) => fs.existsSync(p))
  const wanted = CHECKS.filter((c) => opts.only.includes(c) && !opts.skip.includes(c))
  if (!opts.types && wanted.includes('colors')) opts.types = opts.bundledTypes = bundledTypes()
  const report = { ok: true, mods: [] }
  for (const mod of opts.mods) {
    const checks = []
    for (const check of wanted) {
      const t0 = performance.now()
      const res =
        check === 'validate' ? claudeCheck('validate', mod, opts.timeout)
        : check === 'test' ? (fs.existsSync(path.join(mod, 'hooks', 'hooks.json')) ? claudeCheck('test', mod, opts.timeout) : { status: 'skipped', reason: 'no hooks/hooks.json' })
        : check === 'colors' ? colorsCheck(mod, opts)
        : check === 'look' ? ((f) => ({ status: f.length ? 'fail' : 'pass', findings: f }))(lookFindings(mod, allow))
        : typesCheck(mod, opts)
      checks.push({ check, ...res, ms: Math.round(performance.now() - t0) })
    }
    const ok = checks.every((c) => c.status === 'pass' || c.status === 'skipped')
    report.ok &&= ok
    report.mods.push({ mod, ok, checks })
  }
  if (opts.json) console.log(JSON.stringify(report, null, 1))
  else for (const m of report.mods) {
    console.log(`${m.mod}\t${m.ok ? 'ok' : 'FAIL'}`)
    for (const c of m.checks) {
      console.log(`  ${c.check}\t${c.status}${c.findings?.length ? ` (${c.findings.length})` : ''}${c.reason ? `\t${c.reason}` : ''}${c.fix_hint ? `\tfix: ${c.fix_hint}` : ''}\t${c.ms} ms`)
      for (const f of c.findings ?? []) console.log(`    ${f.file}:${f.line}\trule ${f.rule}\t${f.value}\t${f.message}\tfix: ${f.fix}`)
      if (c.output) console.log(c.output.replace(/^/gm, '    | '))
    }
  }
  return report.mods.some((m) => m.checks.some((c) => c.status === 'error')) ? 2 : report.ok ? 0 : 1
}
function usage(msg) { console.error(`mod-check: ${msg}\nusage: mod-check.mjs [--json] [--only a,b] [--skip a,b] [--timeout s] [--types d.ts] [--exceptions json] [--allow json] <mod dir>...`); return 2 }

// A flag with no value, or an --allow file that cannot be read, is a usage error (2), never a finding (1).
try { process.exitCode = main(process.argv.slice(2)) } catch (err) { process.exitCode = usage(err.message) }
