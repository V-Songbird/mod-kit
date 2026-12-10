#!/usr/bin/env node
"use strict";

// Theme-color check for Claude Code mods (JSX hooks modules). Enforces rule 1 of
// skills/mod-native-guide/references/builds-and-rules.md:
// a painting prop takes a ThemeKey, which follows the person's theme. A raw color
// (hex, rgb(), hsl() or a CSS color name) in a mod's source is a violation unless the
// exceptions file lists that file and value with the owner's approval and its date.
// A value passed by name (a constant holding a key or color) is not followed, so it is never a finding, and its
// exception is stale only once the file no longer holds the value at all.
// A theme's colors are raw by nature (makeColors inputs, glass.tint, message colors): in a mod whose source calls
// theme.set(, a raw literal outside a painting prop is a 'theme-input' finding, listed but not a violation, unless its
// file also paints a prop by name (color={x}), and a raw value given to a painting prop stays a violation. The
// generated make-colors.js helper is not read.
// ThemeKey is read from the engine's own types file, never from a copy kept here: --types, or else the
// .claude-plugin/types/claude-code/index.d.ts the engine lays in the first mod named that has one.
// Usage: node scripts/check-mod-colors.js [--types <claude-code.d.ts>] [--exceptions <json>] [--json <out>] <mod dir>...
// Exit 0: no violations. 1: violations, unapproved or stale exceptions. 2: bad arguments or no types file.
const fs = require('node:fs')
const path = require('node:path')

const args = process.argv.slice(2)
let types = null, exceptionsFile = null, jsonOut = null
const mods = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--types') types = args[++i]
  else if (args[i] === '--exceptions') exceptionsFile = args[++i]
  else if (args[i] === '--json') jsonOut = args[++i]
  else mods.push(args[i])
}
if (!mods.length) { console.error('usage: [--types <d.ts>] [--exceptions <json>] [--json <out>] <mod dir>...'); process.exit(2) }
types ??= mods.map(m => path.join(m, '.claude-plugin', 'types', 'claude-code', 'index.d.ts')).find(p => fs.existsSync(p))
if (!types) { console.error('no engine types: open a Claude Code session with the mod loaded once so it lays .claude-plugin/types/, or pass --types <claude-code.d.ts>'); process.exit(2) }
const union = fs.readFileSync(types, 'utf8').match(/export type ThemeKey\s*=\s*([^;]+);/)
if (!union) { console.error(`no ThemeKey union in ${types}`); process.exit(2) }
const THEME = new Set([...union[1].matchAll(/'([^']+)'/g)].map(m => m[1]))
const rawExceptions = exceptionsFile ? JSON.parse(fs.readFileSync(exceptionsFile, 'utf8')) : {}
// A flat list ({file, value, reason, by, approved}, file from any folder above the mod) is the format --allow takes in mod-check.
const names = mods.map(m => path.basename(path.resolve(m)))
const exceptions = !Array.isArray(rawExceptions) ? rawExceptions.exceptions ?? [] : rawExceptions.map(e => {
  const parts = String(e.file ?? '').split('/'), at = parts.findIndex(p => names.includes(p))
  return { mod: parts[at] ?? null, file: parts.slice(at + 1).join('/'), values: [String(e.value).replace(/\(\)$/, '')], reason: e.reason, approvedBy: e.by, approvedOn: e.approved }
})
const CSS_NAMES = new Set('black white red green blue yellow cyan magenta gray grey orange purple pink brown silver gold navy teal maroon olive lime aqua fuchsia transparent'.split(' '))

function files(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) { if (!/^(node_modules|types|\.claude-plugin)$/.test(e.name)) files(p, out) }
    else if (/\.(tsx?|jsx?)$/.test(e.name) && !/\.test\.|\.d\.ts$/.test(e.name)) out.push(p)
  }
  return out
}

const findings = []
const used = new Set()
const GENERATED = /^\/\/ make-colors\.js: [^\n]*\n\/\/ Generated from the design system's theme code/
const PAINT_BY_NAME = /(?<![-\w])(color|backgroundColor|borderColor|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor)\s*=\s*\{\s*(?!["'`])/
for (const mod of mods) {
  const root = path.resolve(mod)
  const sources = files(root).map(f => [f, fs.readFileSync(f, 'utf8')]).filter(([, s]) => !GENERATED.test(s))
  const isTheme = sources.some(([, s]) => /\btheme\.set\s*\(/.test(s))
  for (const [f, src] of sources) {
    const relf = path.relative(root, f).split(path.sep).join('/')
    const modName = path.basename(root)
    // A file that paints a prop by name (color={x}) may paint with any literal it holds, so its literals stay violations.
    const isInput = isTheme && !PAINT_BY_NAME.test(src)
    src.split(/\r?\n/).forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return
      const at = { mod: modName, file: relf, line: i + 1 }
      const inProp = []
      // A painting prop given a literal string.
      for (const m of line.matchAll(/(?<![-\w])(color|backgroundColor|borderColor|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor)\s*=\s*\{?\s*["'`]([^"'`]+)["'`]/g)) {
        const v = m[2]
        if (THEME.has(v)) continue
        const raw = /^#|^rgb|^hsl/.test(v)
        if (raw && !isTheme) continue // the literal rule below reports it once
        const ex = exceptions.find(e => e.mod === modName && e.file === relf && (e.values ?? []).includes(raw ? v.replace(/\(.*$/, '') : v) && e.approvedBy && e.approvedOn)
        if (raw) inProp.push([m.index, m.index + m[0].length])
        if (ex) { used.add(ex); continue }
        if (raw || CSS_NAMES.has(v.toLowerCase())) findings.push({ ...at, rule: 'raw-color-prop', value: raw ? v.replace(/\(.*$/, '') : v, status: 'violation' })
        else findings.push({ ...at, rule: 'unknown-theme-key', value: v, status: 'violation' })
      }
      // Raw color literals anywhere in source.
      for (const m of line.matchAll(/["'`](#[0-9a-fA-F]{3,8})["'`]|\b(rgba?|hsla?)\(/g)) {
        if (inProp.some(([a, b]) => m.index >= a && m.index < b)) continue
        const v = m[1] ?? m[2]
        const ex = exceptions.find(e => e.mod === modName && e.file === relf && (e.values ?? []).includes(v))
        if (ex) { used.add(ex); if (ex.approvedBy && ex.approvedOn) continue; findings.push({ ...at, rule: 'raw-color-literal', value: v, status: 'exception-pending-approval', reason: ex.reason }); continue }
        findings.push({ ...at, rule: 'raw-color-literal', value: v, status: isInput ? 'theme-input' : 'violation' })
      }
    })
  }
}
// Stale: no finding used it and its file no longer holds the value (a value passed by name is never a finding).
const dirOf = Object.fromEntries(mods.map(m => [path.basename(path.resolve(m)), path.resolve(m)]))
const holds = e => { try { const s = fs.readFileSync(path.join(dirOf[e.mod], e.file), 'utf8'); return (e.values ?? []).some(v => s.includes(v)) } catch { return false } }
const stale = exceptions.filter(e => !used.has(e) && e.mod in dirOf && !holds(e))
for (const e of stale) findings.push({ mod: e.mod, file: e.file, line: 0, rule: 'stale-exception', value: (e.values ?? []).join(','), status: 'violation' })
const count = s => findings.filter(f => f.status === s).length
const summary = { mods: mods.length, themeKeys: THEME.size, violations: count('violation'), pending: count('exception-pending-approval'), themeInputs: count('theme-input') }
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary, findings }, null, 2))
console.log(JSON.stringify(summary))
const groups = {}
for (const f of findings) { const k = `${f.status} ${f.rule} ${f.mod}/${f.file}`; (groups[k] ??= []).push(`${f.line}:${f.value}`) }
for (const [k, v] of Object.entries(groups)) console.log(`${k} (${v.length}): ${v.slice(0, 6).join(' ')}${v.length > 6 ? ' ...' : ''}`)
process.exit(summary.violations || summary.pending ? 1 : 0)
