#!/usr/bin/env node
// mod-check: every source check of a Claude Code mod in one call, with one exit code and one report.
//
//   node scripts/mod-check.mjs [--json] [--only a,b] [--skip a,b] [--timeout <s>]
//                              [--types <claude-code.d.ts>] [--exceptions <colors.json>] [--allow <look.json>] <mod dir>...
//
// Checks, in order: validate (`claude plugin validate`, shell-free on Windows), test (`claude plugin test`, when
// hooks/hooks.json and a *.test.ts or *.test.tsx exist), colors (in-process check-mod-colors.js, with the mod's engine-laid types, --types, or else
// the bundled plugin-authoring skill's types, named in `types_from`), look (shape, JSX-text-aware brand, deterministic
// theme lints, and normalized --allow stale-entry checks), types (`tsc` with skipLibCheck off, shell-free on Windows,
// through the mod's tsconfig.json, engine-laid types, --types, or bundled types; fails closed when TypeScript sources
// exist without types). Each reports pass, fail, skipped (with the reason) or error (with a fix_hint; timeouts and
// signal kills are errors, exit 2). Filters (--only/--skip) that leave zero checks fail closed with exit 2 (USAGE_ERROR).
// --json prints { ok, mods: [{ mod, ok, checks: [{ check, status, ms, findings, reason, fix_hint, output }] }] },
// or { ok: false, error: { code, message, fix_hint } } on usage errors. Text output orders mods and checks by severity
// (error, fail, pass, skipped) while keeping canonical order within each tier.
// Every finding is { file, line, check, rule, value, message, fix }; `rule` is the number of a rule in
// skills/mod-native-guide/references/builds-and-rules.md ("Rules that decide most reviews"), `sites` for its site table,
// `themes` for deterministic theme lints, a TS code for types, or `validate` for an error `claude plugin validate` printed,
// whose `file` is the file or plugin.json field the CLI named.
// Exit 0: nothing failed. 1: a check failed. 2: bad arguments, or a check could not run (see its fix_hint).
// Source checks never prove a look: Desktop light, Desktop dark and terminal screenshots do.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import colorChecker from './check-mod-colors.js'

const { checkModColors, normalizeRelPath, sourceFiles, stripComments } = colorChecker
const CHECKS = ['validate', 'test', 'colors', 'look', 'types']

// ---- look: shape, brand and deterministic theme checks --------------------------------------------------------
// Words written in capitals wherever they appear: code markers and acronyms, not a label set in capitals.
const ACRONYMS = new Set('TODO FIXME HACK XXX API CLI CSS CSV DNS GPU CPU HTML HTTP HTTPS JSON JWT MCP PDF RAM SDK SQL SSH SVG TLS URL UTC UUID XML YAML'.split(' '))
const NATIVE_TITLES = 'Contexto Context Cambios Changes Archivos Files Resultados Results Entorno Environment Uso Usage Memoria Memory Diff Terminal'.split(' ')
const LOOK = {
  glyph: ['6', 'A block glyph draws a meter Desktop never does', 'Draw the meter as a thin round Box track with a fill child (recipes.md, meters)'],
  size: ['2', 'A fractional size is half a line on Desktop and a whole row in the terminal', 'Use a step (xs-xl) on the parent gap, or branch on e.surface'],
  next: ['sites', 'A band hook that never calls next(e) keeps its row while a survey holds the band', 'Return next(e) while e.props.hasSurvey is true, and when there is nothing to show'],
  'next-footer': ['sites', "A footer hook that never calls next(e) hides the app's own words and every other mod's chip", 'Return the tree of await next(e) with your Button after it'],
  caps: ['9', 'A label in capitals; the host writes sentence case', 'Write it in sentence case'],
  title: ['14', 'Desktop already has a surface with this title', 'Name the pane after what only your mod shows'],
  alt: ['17', 'An Svg with an empty alt says nothing where Svg cannot draw', 'Give every Svg a non-empty alt'],
  fragment: ['17', 'A fragment stacks or is refused; siblings belong in a Box', 'Wrap the siblings in a Box'],
  child: ['4', 'A Button holds strings and Text only; Desktop ignores the rest', 'Put state in the Button text and dimColor'],
  gap: ['3', 'Buttons side by side with no gap touch in the terminal, and on Desktop when they are plain', 'Give the Box that holds them columnGap={1}'],
  wrap: ['3', 'A wrapping row with no rowGap puts the next line flush under the first', 'Add rowGap="xs" to the Box'],
  locale: ['15', 'A locale-aware call with no locale formats in en-US whatever the interface language', 'Pass the interface language as the locale'],
  brand: ['16', 'Mod UI text names Claude/Anthropic, uses the first-party brand mark, or repeats the plugin name the host adds', 'Write plain feature copy without Claude, brand marks, or the plugin name'],
  'theme-line-height': ['themes', 'ThemeStyle lineHeight must be in points (12 to 48 and >= fontSize), never a unitless multiplier', 'Set lineHeight in points between 12 and 48 (at least fontSize)'],
  'theme-tint': ['themes', 'glass.tint must be a raw color whose relative luminance fits the mode (light >= 0.179, dark <= 0.179)', 'Use a pale raw tint (>= 0.179) for light, a dark raw tint (<= 0.179) for dark, or omit tint'],
  'theme-image': ['themes', 'backdrop.image (ThemeImage) was removed in Claude Code 2.1.330', 'Use a color, gradient, or SVG scene backdrop instead of { image }'],
  'theme-command': ['themes', 'A command named "theme" collides with Claude Code\'s built-in terminal theme command', 'Rename the command to your mod\'s own name'],
  'theme-svg-id': ['themes', 'An SVG id without a hyphen can collide with built-in DOM names and be stripped by Desktop', 'Give every SVG id a hyphenated name (for example id="mist-grad-a")'],
  'theme-svg-href': ['themes', 'An SVG href that is not a local #id reference freezes the theme scene', 'Use only local fragment references like href="#shape-id"'],
  'theme-reduced-motion': ['themes', 'An animated theme SVG without prefers-reduced-motion keeps moving for reduced-motion users', 'Add @media (prefers-reduced-motion: reduce) stopping every animation on a finished picture'],
  'theme-shader-anim': ['themes', 'An SVG under <Shader> with CSS/SMIL animation re-uploads to the GPU every other frame', 'Keep the still SVG under <Shader> static and drive motion in the shader'],
  'theme-shader-module': ['themes', '<Shader module> must be a static string literal or the loader leaves the SVG alone', 'Write <Shader module="./scenes/name/scene.ts"> as a literal string'],
  'theme-shader-values': ['themes', '<Shader> accepts at most 8 values', 'Keep values to 8 entries or fewer'],
  'theme-backdrop-guard': ['themes', 'A Backdrop hook must check e.props.plugin and pass unhandled asks with next(e)', 'Guard with if (e.props.plugin !== PLUGIN) return next(e)'],
  'theme-tool-await': ['themes', 'An await inside a theme mod\'s tool.call hook slows every tool in the session', 'Keep tool.call synchronous and read state in the Backdrop hook'],
  'theme-heading': ['themes', 'ThemeStyle with AssistantMessage and no Heading rule drops reply headings to body weight', 'Add Heading: { fontWeight: "semibold" } to ThemeStyle'],
  'stale-allow': ['allow', 'An --allow entry no longer matches any look finding', 'Remove the unused entry from --allow'],
}

/** The TypeScript modules hooks/hooks.json names, which are the files the engine loads. */
function hookModules(mod) {
  let modules
  try { ({ modules } = JSON.parse(fs.readFileSync(path.join(mod, 'hooks', 'hooks.json'), 'utf8'))) } catch { return [] }
  return (Array.isArray(modules) ? modules : []).filter((m) => typeof m === 'string' && /\.tsx?$/.test(m)).map((m) => path.resolve(mod, 'hooks', m)).filter((f) => fs.existsSync(f))
}

const hasTypeScriptSources = (mod) => {
  const walk = (d) => {
    if (!fs.existsSync(d)) return false
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) {
        if (!['node_modules', '.claude-plugin'].includes(e.name) && walk(p)) return true
      } else if (/\.tsx?$/.test(e.name)) {
        return true
      }
    }
    return false
  }
  return hookModules(mod).length > 0 || ['hooks', 'types', 'tests'].some((d) => walk(path.join(mod, d)))
}

const objectSpan = (src, from) => {
  let depth = 0, q = ''
  for (let i = from; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return src.slice(from, i + 1)
  }
  return src.slice(from)
}

const callSpan = (src, openParen) => {
  let depth = 0, q = ''
  for (let i = openParen; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '(') depth++
    else if (c === ')' && --depth === 0) return src.slice(openParen, i + 1)
  }
  return src.slice(openParen)
}

// The drawn text of a UI string: each ${...} keeps only the string literals inside value positions (skipping ternary conditions).
const drawn = (raw) => {
  let out = '', i = 0
  while (i < raw.length) {
    if (raw[i] === '\\') { out += raw.slice(i, i + 2); i += 2 }
    else if (raw.startsWith('${', i)) {
      let depth = 1
      i += 2
      const start = i
      let q = ''
      while (i < raw.length && depth) {
        const c = raw[i]
        if (q) { if (c === '\\') i++; else if (c === q) q = '' }
        else if (c === "'" || c === '"') q = c
        else if (c === '{') depth++
        else if (c === '}') depth--
        i++
      }
      const expr = raw.slice(start, i - 1)
      out += ' ' + exprLiterals(expr).map((l) => l.text).join(' ') + ' '
    } else out += raw[i++]
  }
  return out
}

function exprLiterals(expr, baseIndex = 0) {
  const out = []
  const s = expr.trim()
  const lead = expr.indexOf(s)
  if (!s) return out
  // Skip ternary condition: only inspect consequent and alternate branches
  let depthP = 0, depthB = 0, depthC = 0, q = '', qPos = -1, tern = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '(') depthP++
    else if (c === ')') depthP--
    else if (c === '[') depthB++
    else if (c === ']') depthB--
    else if (c === '{') depthC++
    else if (c === '}') depthC--
    else if (depthP === 0 && depthB === 0 && depthC === 0) {
      if (c === '?' && s[i + 1] !== '?' && s[i + 1] !== '.' && s[i - 1] !== '?') {
        if (qPos < 0) qPos = i
        tern++
      } else if (c === ':' && qPos >= 0 && --tern === 0) {
        out.push(...exprLiterals(s.slice(qPos + 1, i), baseIndex + lead + qPos + 1))
        out.push(...exprLiterals(s.slice(i + 1), baseIndex + lead + i + 1))
        return out
      }
    }
  }
  // Skip comparisons like `mode === 'Claude'` inside && guards
  let andAt = -1
  depthP = depthB = depthC = 0; q = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '(') depthP++
    else if (c === ')') depthP--
    else if (c === '[') depthB++
    else if (c === ']') depthB--
    else if (c === '{') depthC++
    else if (c === '}') depthC--
    else if (depthP === 0 && depthB === 0 && depthC === 0 && s[i] === '&' && s[i + 1] === '&') { andAt = i; break }
  }
  if (andAt >= 0) return exprLiterals(s.slice(andAt + 2), baseIndex + lead + andAt + 2)
  // Collect string literals in the value expression (excluding object keys before `:`)
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (c === "'" || c === '"') {
      let j = i + 1
      while (j < s.length && s[j] !== c) j += s[j] === '\\' ? 2 : 1
      const after = s.slice(j + 1).trimStart()
      if (!after.startsWith(':')) out.push({ index: baseIndex + lead + i + 1, text: s.slice(i + 1, j) })
      i = j + 1
    } else i++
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

// Extracts genuine JSX child text and value-position JSX expression string literals, ignoring TS generics, arrows and comparisons.
function jsxTextEntries(src) {
  const out = []
  const stack = [] // entries: { tag, exprDepth }
  let i = 0
  const isTagBoundary = (idx) => {
    let k = idx - 1
    while (k >= 0 && /[ \t]/.test(src[k])) k--
    if (k < 0) return true
    const ch = src[k]
    if (/[(=?:,&|!{>;\n\r\[]/.test(ch)) return true
    const before = src.slice(Math.max(0, k - 12), k + 1)
    return /\b(?:return|case|yield|await|else|default)$/.test(before)
  }
  while (i < src.length) {
    const top = stack.at(-1)
    const inJsxChildren = top && top.exprDepth === 0
    const c = src[i]
    // Skip quoted strings when outside JSX child text
    if (!inJsxChildren && (c === '"' || c === "'" || c === '`')) {
      const q = c; i++
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue }
        if (src[i] === q) { i++; break }
        i++
      }
      continue
    }
    if (inJsxChildren && c === '{') {
      const block = objectSpan(src, i)
      const inner = block.slice(1, -1)
      // If the expression contains nested JSX tags, scan inside it by tracking exprDepth
      if (/<(?:[A-Z][\w.]*|ui\.[A-Z][\w.]*|\s*>)/.test(inner)) {
        top.exprDepth = 1
        i++
      } else {
        for (const lit of exprLiterals(inner, i + 1)) {
          if (lit.text.trim()) out.push({ index: lit.index, text: lit.text, kind: 'jsx' })
        }
        i += block.length
      }
      continue
    }
    if (top && top.exprDepth > 0) {
      if (c === '{') { top.exprDepth++; i++; continue }
      if (c === '}') { top.exprDepth--; i++; continue }
    }
    if (c === '<') {
      // Closing tag </Tag> or </>
      if (src[i + 1] === '/') {
        const closeM = /^<\/(?:[A-Z][\w.]*|ui\.[A-Z][\w.]*)?\s*>/.exec(src.slice(i))
        if (closeM && stack.length) {
          stack.pop()
          i += closeM[0].length
          continue
        }
      }
      // Opening fragment <> or component tag <Box / <Text / <ui.Text
      const openM = /^<(?:>|(?:ui\.)?[A-Z][\w.]*(?=[\s/>]))/.exec(src.slice(i))
      if (openM && (inJsxChildren || isTagBoundary(i))) {
        const tag = openTag(src, i)
        // Between two tags there are no TypeScript generics: `<Text>(empty)</Text>` is a tag and its words.
        const isTsGeneric = !inJsxChildren && (/^<[A-Z][\w.]*\s+extends\b/.test(tag.text) || (/^<[A-Z][\w.]*>$/.test(tag.text) && src[tag.end] === '('))
        if (!isTsGeneric) {
          if (!tag.isClosed) stack.push({ tag: openM[0].slice(1), exprDepth: 0 })
          i = tag.end
          continue
        }
      }
    }
    if (inJsxChildren) {
      // Whatever stands here was read as no tag, so it is text, and one character at least is taken: the scan always ends.
      const start = i++
      while (i < src.length && src[i] !== '<' && src[i] !== '{') i++
      const raw = src.slice(start, i)
      if (/[\p{L}▰▱█▓░✻]/u.test(raw)) out.push({ index: start, text: raw, kind: 'jsx' })
      continue
    }
    i++
  }
  return out
}

// Strings a person reads: catalog members (EN, ES, *STRINGS, *LABELS, *TEXT), genuine JSX text, label/title, toast/status text.
const uiStrings = (src, jsx) => {
  const out = []
  const str = /(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g
  for (const m of src.matchAll(/const\s+(?:EN|ES|\w*(?:STRINGS|LABELS|TEXT))\b[^=]*=\s*\{/g)) {
    const at = m.index + m[0].length - 1
    for (const s of objectSpan(src, at).matchAll(str)) out.push({ index: at + s.index + 1, text: s[2], kind: 'catalog' })
  }
  if (jsx) out.push(...jsxTextEntries(src))
  for (const m of src.matchAll(/\b(?:label|title)\s*[=:]\s*\{?\s*(['"])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) out.push({ index: m.index, text: m[2], kind: 'prop' })
  for (const m of src.matchAll(/\$\.ui\.(?:toast|status)\(\s*(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) out.push({ index: m.index, text: m[2], kind: 'toast' })
  return out
}

// ---- deterministic theme lints --------------------------------------------------------------------------------
/** The [r, g, b] of a raw CSS color as a tint may write it, or null when it is none of these. */
function parseRgbColor(v) {
  const s = v.trim()
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s)
  if (m) {
    const h = m[1]
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)]
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  m = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)/i.exec(s)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])]
  m = /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[, ]\s*(\d+(?:\.\d+)?)%\s*[, ]\s*(\d+(?:\.\d+)?)%/i.exec(s)
  if (m) {
    const h = ((Number(m[1]) % 360) + 360) % 360, sat = Math.min(100, Number(m[2])) / 100, light = Math.min(100, Number(m[3])) / 100
    const part = (n) => { const k = (n + h / 30) % 12; return 255 * (light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
    return [part(0), part(8), part(4)]
  }
  return null
}

/**
 * The overrideColorScheme that goes with the object at `index`: the one in the smallest object around it that sets any,
 * or null when that object sets both, as a list of two themes does, or when none does.
 */
function schemeAround(src, index) {
  const open = [], around = []
  let q = ''
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') i++; else if (c === q || (c === '\n' && q !== '`')) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '{') open.push(i)
    else if (c === '}') { const start = open.pop(); if (start < index && i > index) around.push(src.slice(start, i + 1)) }
  }
  for (const text of [...around, src]) {
    const schemes = new Set([...text.matchAll(/\boverrideColorScheme\s*:\s*['"](light|dark)['"]/g)].map((m) => m[1]))
    if (schemes.size) return schemes.size === 1 ? [...schemes][0] : null
  }
  return null
}

function relativeLuminance([r, g, b]) {
  const lin = (c) => { const n = c / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function countTopLevelKeys(objText) {
  const inner = objText.slice(1, -1).trim()
  if (!inner) return 0
  let count = 0, depth = 0, q = '', hasToken = false
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') { q = c; hasToken = true }
    else if (c === '(' || c === '[' || c === '{') { depth++; hasToken = true }
    else if (c === ')' || c === ']' || c === '}') depth--
    else if (c === ',' && depth === 0) { if (hasToken) count++; hasToken = false }
    else if (!/\s/.test(c)) hasToken = true
  }
  if (hasToken) count++
  return count
}

function themeFindings(src, flag, isThemeMod) {
  const hasTheme = isThemeMod || /\btheme\.set\s*\(/.test(src) || /\bThemeStyle\b/.test(src)
  const hasShader = /<(?:ui\.)?Shader\b/.test(src)
  const hasBackdrop = /on\(\s*['"]ui\.render['"]\s*,\s*\{[^}]*component:\s*['"]Backdrop['"]/.test(src)

  // Command named "theme" collides with Claude Code's built-in /theme command
  for (const m of src.matchAll(/\bcommand\.register\(\s*(?:\{[^}]*\bname\s*:\s*)?['"]theme['"]/g)) {
    flag(m.index, 'theme-command', 'theme')
  }

  if (hasShader) {
    for (const m of src.matchAll(/<(?:ui\.)?Shader\b/g)) {
      const tag = openTag(src, m.index)
      // module must be a static string literal
      const modAttr = /\bmodule\s*=\s*\{([^}]*)\}/.exec(tag.text)
      if (modAttr && !/^\s*(['"])[^'"]+\1\s*$/.test(modAttr[1])) {
        flag(m.index, 'theme-shader-module', `module={${modAttr[1].trim()}}`)
      }
      // values accepts at most 8 keys
      const valAt = /\bvalues\s*=\s*\{\s*\{/.exec(tag.text)
      if (valAt) {
        const innerStart = tag.text.indexOf('{', valAt.index + valAt[0].length - 1)
        const obj = objectSpan(tag.text, innerStart)
        const n = countTopLevelKeys(obj)
        if (n > 8) flag(m.index, 'theme-shader-values', `${n} values`)
      }
    }
  }

  if (hasBackdrop) {
    for (const m of src.matchAll(/on\(\s*['"]ui\.render['"]\s*,\s*\{[^}]*component:\s*['"]Backdrop['"]/g)) {
      const call = callSpan(src, m.index + 2)
      if (!/\bplugin\b/.test(call) || !/\bnext\s*\(/.test(call)) {
        flag(m.index, 'theme-backdrop-guard', 'Backdrop')
      }
    }
  }

  if (!hasTheme && !hasShader && !hasBackdrop) return

  // Removed { image } still ground
  for (const m of src.matchAll(/\bbackdrop\s*:\s*\{/g)) {
    const span = objectSpan(src, m.index + m[0].length - 1)
    if (/\bimage\s*:/.test(span)) flag(m.index, 'theme-image', 'backdrop.image')
  }

  // ThemeStyle lints: lineHeight bounds & fontSize comparison, AssistantMessage without Heading
  for (const m of src.matchAll(/\blineHeight\s*:\s*(\d+(?:\.\d+)?)/g)) {
    const val = Number(m[1])
    if (val < 12 || val > 48) flag(m.index, 'theme-line-height', `lineHeight:${m[1]}`)
  }
  for (const m of src.matchAll(/\b(?:UserMessage|AssistantMessage|Heading|CodeBlock|ToolUse|Text)\s*:\s*\{/g)) {
    const span = objectSpan(src, m.index + m[0].length - 1)
    const fsM = /\bfontSize\s*:\s*(\d+(?:\.\d+)?)/.exec(span)
    const lhM = /\blineHeight\s*:\s*(\d+(?:\.\d+)?)/.exec(span)
    if (fsM && lhM) {
      const fsVal = Number(fsM[1]), lhVal = Number(lhM[1])
      if (lhVal >= 12 && lhVal <= 48 && lhVal < fsVal) flag(m.index, 'theme-line-height', `lineHeight:${lhM[1]}<fontSize:${fsM[1]}`)
    }
  }
  for (const m of src.matchAll(/(?:\bstyle\s*:\s*|:\s*ThemeStyle\s*=\s*)\{/g)) {
    const span = objectSpan(src, m.index + m[0].length - 1)
    if (/\bAssistantMessage\s*:/.test(span) && !/\bHeading\s*:/.test(span)) {
      flag(m.index, 'theme-heading', 'AssistantMessage')
    }
  }

  // glass.tint raw-color and 0.179 luminance gate against overrideColorScheme
  for (const m of src.matchAll(/\bglass\s*:\s*\{/g)) {
    const span = objectSpan(src, m.index + m[0].length - 1)
    const tintM = /\btint\s*:\s*['"]([^'"]+)['"]/.exec(span)
    if (!tintM) continue
    const tint = tintM[1]
    const rgb = parseRgbColor(tint)
    if (!rgb) {
      flag(m.index + tintM.index, 'theme-tint', tint)
      continue
    }
    const scheme = schemeAround(src, m.index), lum = relativeLuminance(rgb)
    if ((scheme === 'light' && lum < 0.179) || (scheme === 'dark' && lum > 0.179)) flag(m.index + tintM.index, 'theme-tint', `${scheme}:${tint}`)
  }

  // await inside tool.call in a theme mod
  if (hasTheme) {
    for (const m of src.matchAll(/on\(\s*['"]tool\.call['"]/g)) {
      const call = callSpan(src, m.index + 2)
      if (/\bawait\b/.test(call)) flag(m.index, 'theme-tool-await', 'tool.call')
    }
  }

  // SVG markup lints in theme/shader files
  const svgRe = /`([\s\S]*?)`|'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g
  for (const m of src.matchAll(svgRe)) {
    const body = m[1] ?? m[2] ?? m[3] ?? ''
    if (!/<svg\b/i.test(body)) continue
    for (const idM of body.matchAll(/\bid\s*=\s*["']([^"'${}]+)["']/g)) {
      if (!idM[1].includes('-')) flag(m.index + idM.index, 'theme-svg-id', idM[1])
    }
    for (const hrefM of body.matchAll(/\b(?:xlink:)?href\s*=\s*["']([^"'${}]+)["']/g)) {
      if (!hrefM[1].startsWith('#')) flag(m.index + hrefM.index, 'theme-svg-href', hrefM[1])
    }
    const animM = /@keyframes\b|\banimation(?:-name)?\s*:|<animate(?:Transform|Motion)?\b/i.exec(body)
    const transM = /\btransition\s*:/i.exec(body)
    if (hasShader && (animM || transM)) {
      flag(m.index + (animM ?? transM).index, 'theme-shader-anim', (animM ?? transM)[0].trim())
    // Another SVG's rule stops only that one; a piece put in with ${...} may be the one that holds this one's.
    } else if (animM && !/prefers-reduced-motion/.test(body) && !(body.includes('${') && /prefers-reduced-motion/.test(src))) {
      flag(m.index + animM.index, 'theme-reduced-motion', animM[0].trim())
    }
  }
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function readPluginName(mod) {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(mod, '.claude-plugin', 'plugin.json'), 'utf8'))
    return typeof p.name === 'string' && p.name.length >= 3 ? p.name : null
  } catch { return null }
}

// Where an --allow path that names no mod can start; any other path names its mod first.
const CODE_DIRS = ['hooks', 'src']

export function resolveAllowFile(rawFile, modName) {
  const norm = normalizeRelPath(rawFile)
  if (!norm) return null
  const parts = norm.split('/')
  const at = parts.findIndex((p, idx) => p === modName && idx < parts.length - 1 && (!CODE_DIRS.includes(modName) || CODE_DIRS.includes(parts[idx + 1])))
  if (at >= 0) {
    const rel = parts.slice(at + 1).join('/')
    return rel ? { file: rel, scoped: true } : null
  }
  if (CODE_DIRS.includes(parts[0])) return { file: norm, scoped: false }
  return null
}

function staleAllowFinding(file, value) {
  const [rule, message, fix] = LOOK['stale-allow']
  return { file, line: 0, check: 'look', rule, value, message: `stale-allow: ${message}`, fix }
}

export function lookFindings(mod, allow = [], { usedAllow = new Set(), checkUnscopedStale = true } = {}) {
  const modName = path.basename(path.resolve(mod))
  const mappedAllow = allow
    .map((entry) => ({ entry, target: resolveAllowFile(entry.file, modName) }))
    .filter((m) => m.target !== null)
  const found = sourceFiles(mod)
  const rows = []
  const seen = new Set()
  if (found.length) {
    const pluginName = readPluginName(mod)
    const files = found.map((f) => ({
      f,
      file: path.relative(mod, f).split(path.sep).join('/'),
      jsx: /\.(tsx|jsx)$/.test(f),
      src: stripComments(fs.readFileSync(f, 'utf8')),
    }))
    const isThemeMod = files.some((x) => /\btheme\.set\s*\(/.test(x.src))
    for (const { file, jsx, src } of files) {
      const lineOf = (i) => src.slice(0, i).split('\n').length
      const flag = (i, check, value) => {
        const hit = mappedAllow.find((m) => m.target.file === file && m.entry.value === value)
        if (hit) { usedAllow.add(hit.entry); return }
        const line = lineOf(i)
        const dedup = `${file}\0${line}\0${check}\0${value}`
        if (seen.has(dedup)) return
        seen.add(dedup)
        const [rule, message, fix] = LOOK[check === 'next' && value === 'SessionMode' ? 'next-footer' : check]
        rows.push({ file, line, check: 'look', rule, value, message: `${check}: ${message}`, fix })
      }
      const pluginRe = pluginName ? new RegExp(`(?<![\\w-])${escRe(pluginName)}(?![\\w-])`, 'i') : null
      for (const { index, text: raw, kind } of uiStrings(src, jsx)) {
        const text = drawn(raw)
        if (/[▰▱█▓░]/.test(text)) flag(index, 'glyph', text)
        // Beside a number, three or four capitals are more often a name (ISO 8601, WCAG 2.2) than a label.
        const least = /\d/.test(text) ? 5 : 3
        const caps = [...text.matchAll(/(?<![\p{L}\d_])\p{Lu}{3,}(?![\p{L}\d_])/gu)].find((m) => m[0].length >= least && !ACRONYMS.has(m[0]))
        if (caps) flag(index, 'caps', caps[0])
        const brand = /\b(Claude|Anthropic)\b/i.exec(text)
        if (brand) flag(index, 'brand', brand[0])
        if (text.includes('✻')) flag(index, 'brand', '✻')
        if (kind === 'toast' && pluginRe && pluginRe.test(text)) flag(index, 'brand', pluginName)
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
        const call = callSpan(src, m.index + 2)
        if (!/\bnext\s*\(/.test(call)) flag(m.index, 'next', m[1])
      }
      themeFindings(src, flag, isThemeMod)
    }
  }
  for (const m of mappedAllow) {
    if (!usedAllow.has(m.entry) && (m.target.scoped || checkUnscopedStale)) {
      rows.push(staleAllowFinding(m.target.file, m.entry.value))
    }
  }
  return rows.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}

// ---- runners --------------------------------------------------------------------------------------------------
const run = (cmd, args, { shell = false, ...opts } = {}) => {
  if (shell) args = args.map((a) => (/\s/.test(a) ? `"${a}"` : a))
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell, stdio: ['ignore', 'pipe', 'pipe'], ...opts })
  return { status: r.status, signal: r.signal, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, error: r.error }
}
const tail = (s, n = 20) => s.trim().split(/\r?\n/).slice(-n).join('\n')
const missing = (r) => r.error?.code === 'ENOENT' || r.status === 127 || (process.platform === 'win32' && r.status === 1 && /is not recognized as an internal or external command/.test(r.out))
// A run cut off by --timeout left partial output: report the timeout, never what the partial output seems to say.
const timedOut = (r, timeout) => r.error?.code === 'ETIMEDOUT' && { status: 'error', reason: `timed out after ${timeout / 1000} s`, fix_hint: 'Raise --timeout' }
// A subprocess killed by a signal (or exiting without a status code) never proved a finding: report error (exit 2).
export const killed = (r) => {
  if (!r.signal && r.status !== null) return null
  return {
    status: 'error',
    reason: r.signal ? `killed by signal ${r.signal}` : 'process exited without a status code',
    fix_hint: 'Retry the check; if it was terminated for memory or time, raise limits or --timeout',
    ...(r.out?.trim() && { output: tail(r.out) }),
  }
}
const isFile = (p) => { try { return fs.statSync(p).isFile() } catch { return false } }

function unwrapWindowsCmd(cmdPath, name, directRel, execPath) {
  const dir = path.dirname(cmdPath)
  if (directRel) {
    const direct = path.join(dir, ...directRel)
    if (isFile(direct)) return { cmd: execPath, prefix: [direct] }
  }
  const jsRe = new RegExp(`["']?(?:%~dp0|%dp0%)[\\\\/]?([^"'\\r\\n]+?(?:[\\\\/]${escRe(name)}|\\.(?:m?c?js)))["']?`, 'i')
  const exeRe = /["']?(?:%~dp0|%dp0%)[\\/]?([^"'\r\n]+?\.exe)["']?/i
  try {
    const body = fs.readFileSync(cmdPath, 'utf8')
    const mJs = body.match(jsRe)
    if (mJs) {
      const target = path.resolve(dir, mJs[1])
      if (isFile(target)) return { cmd: execPath, prefix: [target] }
    }
    const mExe = body.match(exeRe)
    if (mExe && path.basename(mExe[1]).toLowerCase() !== 'node.exe') {
      const target = path.resolve(dir, mExe[1])
      if (isFile(target)) return { cmd: target, prefix: [] }
    }
  } catch {}
  return null
}

// Resolves a CLI binary without a shell on Windows by locating <name>.exe or unwrapping <name>.cmd to its Node.js entrypoint or target .exe.
export function resolveWindowsBin(name, directRel = null, { env = process.env, platform = process.platform, execPath = process.execPath } = {}) {
  if (platform !== 'win32') return { cmd: name, prefix: [] }
  if (/[\\/]/.test(name) || /\.(?:cmd|exe)$/i.test(name)) {
    if (/\.cmd$/i.test(name)) return isFile(name) ? unwrapWindowsCmd(name, path.basename(name, path.extname(name)), directRel, execPath) : null
    if (isFile(name)) return { cmd: name, prefix: [] }
    if (isFile(`${name}.exe`)) return { cmd: `${name}.exe`, prefix: [] }
    if (isFile(`${name}.cmd`)) return unwrapWindowsCmd(`${name}.cmd`, path.basename(name), directRel, execPath)
    return null
  }
  const pathVal = env.PATH ?? env.Path ?? Object.entries(env).find(([k]) => k.toLowerCase() === 'path')?.[1] ?? ''
  const dirs = pathVal
    .split(path.delimiter)
    .map((d) => d.trim().replace(/^"(.*)"$/, '$1'))
    .filter(Boolean)
  for (const dir of dirs) {
    const exe = path.join(dir, `${name}.exe`)
    if (isFile(exe)) return { cmd: exe, prefix: [] }
    const cmd = path.join(dir, `${name}.cmd`)
    if (isFile(cmd)) {
      const unwrapped = unwrapWindowsCmd(cmd, name, directRel, execPath)
      if (unwrapped) return unwrapped
    }
    const bare = path.join(dir, name)
    if (isFile(bare) && directRel) {
      const direct = path.join(dir, ...directRel)
      if (isFile(direct)) return { cmd: execPath, prefix: [direct] }
    }
  }
  return null
}

const resolveTsc = (opts) => resolveWindowsBin('tsc', ['node_modules', 'typescript', 'bin', 'tsc'], opts)
/**
 * `claude`: the one that runs this session, which it names in CLAUDE_CODE_EXECPATH (OBS, Claude Code 2.1.354), or else the
 * one on PATH. Claude Desktop runs its own copy, outside PATH and of its own version (DOC): a person may have no other, and
 * a mod is drawn with the engine it will load in.
 */
export function resolveClaude(opts) {
  const own = (opts?.env ?? process.env).CLAUDE_CODE_EXECPATH
  if (own && /^claude(\.exe)?$/i.test(path.basename(own)) && isFile(own)) return { cmd: own, prefix: [] }
  return resolveWindowsBin('claude', ['node_modules', '@anthropic-ai', 'claude-code', 'cli.js'], opts)
}

export function claudeCheck(sub, mod, timeout, runner = run, resolver = resolveClaude) {
  const resolved = resolver()
  if (!resolved) return { status: 'error', reason: '`claude` is not on PATH', fix_hint: 'Install Claude Code, or pass --skip validate,test' }
  const r = runner(resolved.cmd, [...resolved.prefix, 'plugin', sub, mod], { timeout, shell: false })
  if (missing(r)) return { status: 'error', reason: '`claude` is not on PATH', fix_hint: 'Install Claude Code, or pass --skip validate,test' }
  if (timedOut(r, timeout)) return timedOut(r, timeout)
  if (r.error) return { status: 'error', reason: String(r.error.message), fix_hint: 'Raise --timeout' }
  const sig = killed(r)
  if (sig) return sig
  // Since 2.1.354 validate prints the module's type errors as warnings and still exits 0.
  const typed = sub === 'validate' ? validateTypeErrors(r.out, mod) : []
  if (r.status === 0) return typed.length ? { status: 'fail', findings: typed } : { status: 'pass' }
  const findings = sub === 'validate' ? [...validateFindings(r.out, mod), ...typed] : []
  return { status: 'fail', ...(findings.length && { findings }), output: tail(r.out) }
}

// The "  ❯ line 3, column 9: error TS2322: <message>" lines, each under the last "Validating hooks: <file>" line.
function validateTypeErrors(out, mod) {
  const rows = []
  let file = ''
  for (const l of out.split(/\r?\n/)) {
    const at = /^Validating [\w ]+: (.+)$/.exec(l)
    if (at) { file = path.relative(mod, path.resolve(at[1])).split(path.sep).join('/'); continue }
    const m = /^\s+[❯>]\s*line (\d+), column \d+: error (TS\d+): (.*)$/.exec(l)
    if (m) rows.push({ file, line: Number(m[1]), check: 'validate', rule: m[2], value: m[2], message: m[3], fix: 'Fix the type error' })
  }
  return rows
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
    const m = l.match(/^\s+[❯>]\s*(?:(.*?):\s+)?(?:line (\d+):\s*)?(.*)$/)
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

export function colorsCheck(mod, opts) {
  try {
    const { findings, summary } = checkModColors({
      mods: [mod],
      types: opts.types ?? null,
      exceptionsFile: opts.rawExceptions === undefined ? (opts.exceptions ?? null) : null,
      rawExceptions: opts.rawExceptions,
    })
    const rows = findings.filter((f) => f.status !== 'theme-input').map((f) => ({
      file: f.file,
      line: f.line,
      check: 'colors',
      rule: '1',
      value: f.value,
      message: `${f.rule}${f.status === 'violation' ? '' : ` (${f.status})`}`,
      fix: f.rule === 'stale-exception' ? 'Remove the exception the source no longer needs' : 'Paint with a ThemeKey; a raw value needs an approved entry in --exceptions',
    }))
    return { status: rows.length ? 'fail' : 'pass', findings: rows, ...(summary.themeInputs && { theme_inputs: summary.themeInputs }), ...(opts.bundledTypes && { types_from: opts.bundledTypes }) }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    const hint = /--exceptions/i.test(reason)
      ? 'Check the --exceptions file path and JSON format'
      : 'Pass --types with the claude-code.d.ts in the types/ folder of the bundled plugin-authoring skill, or open a Claude Code session with the mod loaded once so the engine lays .claude-plugin/types/'
    return { status: 'error', reason, fix_hint: hint }
  }
}

// What the mod's own tsconfig.json covers and asks for, its paths made absolute, for a temporary config in another folder.
// Null when it is not plain JSON or sets a path or package this cannot carry over: tsc then reads it and says what stops it.
function ownConfig(mod, slash) {
  let own
  try { own = JSON.parse(fs.readFileSync(path.join(mod, 'tsconfig.json'), 'utf8')) } catch { return null }
  const { rootDir, outDir, declarationDir, ...compilerOptions } = own.compilerOptions ?? {}
  if (own.references || [own.extends].flat().length > 1 || compilerOptions.types?.length || ['baseUrl', 'paths', 'rootDirs', 'typeRoots', 'plugins'].some((k) => k in compilerOptions)) return null
  const full = (list) => list?.map((f) => (path.isAbsolute(f) ? f : `${slash(mod)}/${f.replace(/^\.\//, '')}`))
  return { compilerOptions, files: full(own.files), include: full(own.include) ?? (own.files ? [] : [slash(mod)]), exclude: full(own.exclude ?? ['node_modules']) }
}

// With no tsconfig.json of its own, a mod is checked through a temporary one: the engine-laid config when the mod has
// one, or else --types / the bundled plugin-authoring types over hooks/, types/ and tests/, named in `types_from`. Either
// one adds the modules hooks.json names, wherever they are.
// So is a mod just written, whose tsconfig.json extends the engine's before any session has laid it.
// Fails closed (status: error, exit 2) when TypeScript sources exist without a tsconfig or engine types.
function typesCheck(mod, opts) {
  const own = path.join(mod, 'tsconfig.json')
  const laid = path.join(mod, '.claude-plugin', 'types', 'tsconfig.json')
  const text = fs.existsSync(own) ? stripComments(fs.readFileSync(own, 'utf8')) : ''
  if (/"noCheck"\s*:\s*true/.test(text)) return { status: 'error', reason: 'tsconfig.json sets "noCheck": true, so tsc would check no types', fix_hint: 'Remove "noCheck" from tsconfig.json' }
  const isWaiting = !fs.existsSync(laid) && /"extends"[^,}]*\.claude-plugin\/types\/tsconfig/.test(text)
  if (fs.existsSync(own) && !isWaiting) return tscCheck(mod, mod, opts.timeout)
  if (!fs.existsSync(laid)) {
    if (!hasTypeScriptSources(mod)) return { status: 'skipped', reason: 'no TypeScript sources' }
    const typesFile = opts.types ?? opts.bundledTypes ?? bundledTypes()
    if (!typesFile) {
      return {
        status: 'error',
        reason: isWaiting ? 'tsconfig.json extends .claude-plugin/types/tsconfig.json, which no session has laid yet, and no engine types' : 'no tsconfig.json and no engine types',
        fix_hint: 'Pass --types <claude-code.d.ts>, add tsconfig.json, or open a Claude Code session with the mod loaded once so the engine lays .claude-plugin/types/',
      }
    }
    const slash = (p) => path.resolve(p).split(path.sep).join('/')
    const mine = isWaiting ? ownConfig(mod, slash) : { files: hookModules(mod).map(slash), include: ['hooks', 'types', 'tests'].filter((d) => fs.existsSync(path.join(mod, d))).map((d) => `${slash(mod)}/${d}`) }
    if (!mine) return tscCheck(mod, mod, opts.timeout)
    const config = {
      compilerOptions: { target: 'es2023', lib: ['es2023'], module: 'esnext', moduleResolution: 'bundler', strict: true, noUncheckedIndexedAccess: true, jsx: 'react', jsxFactory: 'h', jsxFragmentFactory: 'Fragment', types: [], ...mine.compilerOptions },
      files: [slash(typesFile), ...(mine.files ?? [])],
      include: mine.include,
      ...(mine.exclude && { exclude: mine.exclude }),
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-check-types-'))
    try {
      fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify(config))
      return { ...tscCheck(tmp, mod, opts.timeout), types_from: typesFile }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  }
  const slash = (p) => path.resolve(p).split(path.sep).join('/')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mod-check-types-'))
  try {
    fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify({ extends: slash(laid), ...(hookModules(mod).length && { files: hookModules(mod).map(slash) }) }))
    return tscCheck(tmp, mod, opts.timeout)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

// A mod's config can keep build information in a file of any name, so the run writes none; and it can leave files out, so
// tsc names each file it read, and a hooks module it did not read is an error, not a pass.
const TSC_FLAGS = ['--skipLibCheck', 'false', '--noEmit', '--incremental', 'false', '--composite', 'false', '--tsBuildInfoFile', 'null', '--listFiles', '--pretty', 'false']
const READ_LINE = /^(?:[A-Za-z]:)?[\\/].*\.(?:[cm]?tsx?|json)\r?$/

export function tscCheck(project, mod, timeout, runner = run, resolver = resolveTsc) {
  const resolved = resolver()
  if (!resolved) return { status: 'error', reason: '`tsc` is not on PATH', fix_hint: 'npm install -g typescript, or pass --skip types' }
  const ran = runner(resolved.cmd, [...resolved.prefix, '-p', project, ...TSC_FLAGS], { timeout, shell: false })
  const lines = String(ran.out ?? '').split('\n')
  const r = { ...ran, out: lines.filter((l) => !READ_LINE.test(l)).join('\n') }
  if (missing(r)) return { status: 'error', reason: '`tsc` is not on PATH', fix_hint: 'npm install -g typescript, or pass --skip types' }
  if (timedOut(r, timeout)) return timedOut(r, timeout)
  if (r.error) return { status: 'error', reason: String(r.error.message), fix_hint: 'Check your TypeScript installation or pass --skip types' }
  const sig = killed(r)
  if (sig) return sig
  const global = r.out.match(/^error TS\d+: .*$/gm)
  if (global) return { status: 'error', reason: global.join('\n'), fix_hint: 'Open a Claude Code session with the mod loaded once so the engine lays .claude-plugin/types/' }
  const errors = [...r.out.matchAll(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/gm)]
  // Errors in the engine-laid .claude-plugin/types/ are not the mod's to fix.
  const own = errors.map(([, f, line, code, msg]) => ({ file: path.relative(mod, path.resolve(f)).split(path.sep).join('/'), line: Number(line), check: 'types', rule: code, value: code, message: msg, fix: 'Fix the type error' }))
    .filter((f) => !f.file.includes('.claude-plugin/types/') && !f.file.startsWith('../'))
  if (r.status !== 0 && !errors.length) return { status: 'error', reason: `tsc stopped with exit ${r.status} and named no error, so the mod was not checked`, fix_hint: 'Read its output below; reinstall typescript, or pass --skip types', output: tail(r.out) }
  if (r.status !== 0 && own.length === 0) {
    const syntax = errors.some((e) => /^TS1\d{3}$/.test(e[3]))
    return { status: 'error', reason: syntax ? 'a syntax error in the engine types stopped tsc, so the mod was not checked' : 'the mod was checked and is clean, but the engine types are broken', fix_hint: 'Update Claude Code and reopen a session with the mod so it lays its types again', output: tail(r.out) }
  }
  const real = (f) => { let p = path.resolve(f); try { p = fs.realpathSync.native(p) } catch {} return process.platform === 'win32' ? p.toLowerCase() : p }
  const read = new Set(lines.filter((l) => READ_LINE.test(l)).map((l) => real(l.trim())))
  const missed = hookModules(mod).filter((f) => !read.has(real(f))).map((f) => path.relative(mod, f).split(path.sep).join('/'))
  if (missed.length) return { status: 'error', reason: `tsc did not read ${missed.join(', ')}, so its types were not checked`, fix_hint: 'Add it to "include" in tsconfig.json', findings: own }
  return { status: own.length ? 'fail' : 'pass', findings: own }
}

// Whether `claude plugin test` would find a test here. With none it exits 1, which says nothing about the mod.
const hasTests = (dir) => fs.readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? !/^(\.|node_modules$)/.test(e.name) && hasTests(path.join(dir, e.name)) : /\.test\.tsx?$/.test(e.name)))

const CHECK_SEVERITY = { error: 0, fail: 1, pass: 2, skipped: 3 }
const checkRank = (status) => CHECK_SEVERITY[status] ?? 2
const modRank = (m) => m.checks.reduce((best, c) => Math.min(best, checkRank(c.status)), 3)

export function formatTextReport(report) {
  const lines = []
  const mods = [...report.mods].sort((a, b) => modRank(a) - modRank(b))
  for (const m of mods) {
    lines.push(`${m.mod}\t${m.ok ? 'ok' : 'FAIL'}`)
    const checks = [...m.checks].sort((a, b) => checkRank(a.status) - checkRank(b.status))
    for (const c of checks) {
      lines.push(`  ${c.check}\t${c.status}${c.findings?.length ? ` (${c.findings.length})` : ''}${c.reason ? `\t${c.reason}` : ''}${c.fix_hint ? `\tfix: ${c.fix_hint}` : ''}\t${c.ms} ms`)
      for (const f of c.findings ?? []) lines.push(`    ${f.file}:${f.line}\trule ${f.rule}\t${f.value}\t${f.message}\tfix: ${f.fix}`)
      if (c.output) lines.push(c.output.replace(/^/gm, '    | '))
    }
  }
  return lines.join('\n')
}

// ---- main -----------------------------------------------------------------------------------------------------
function main(argv) {
  const jsonWanted = argv.includes('--json')
  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        json: { type: 'boolean', default: false },
        only: { type: 'string' },
        skip: { type: 'string' },
        timeout: { type: 'string' },
        types: { type: 'string' },
        exceptions: { type: 'string' },
        allow: { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
      },
      allowPositionals: true,
      strict: true,
    })
  } catch (err) {
    return usage(err.message, jsonWanted)
  }

  if (parsed.values.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].replace(/^#!.*\r?\n/, '').replace(/^\/\/ ?/gm, ''))
    return 0
  }

  const opts = {
    json: parsed.values.json,
    only: parsed.values.only !== undefined ? parsed.values.only.split(',') : CHECKS,
    skip: parsed.values.skip !== undefined ? parsed.values.skip.split(',') : [],
    timeout: parsed.values.timeout !== undefined ? Number(parsed.values.timeout) * 1000 : 300_000,
    types: parsed.values.types,
    exceptions: parsed.values.exceptions,
    allowFile: parsed.values.allow,
    mods: parsed.positionals,
  }

  const bad = [...opts.only, ...opts.skip].filter((c) => !CHECKS.includes(c))
  if (bad.length) return usage(`unknown check ${bad.join(', ')}; checks are ${CHECKS.join(', ')}`, opts.json)
  const wanted = CHECKS.filter((c) => opts.only.includes(c) && !opts.skip.includes(c))
  if (!wanted.length) {
    return usage(
      `--only/--skip filters leave no checks to run; checks are ${CHECKS.join(', ')}`,
      opts.json,
      `Adjust --only or --skip so at least one of ${CHECKS.join(', ')} runs`
    )
  }
  if (!opts.mods.length) return usage('name at least one mod folder', opts.json)
  if (!Number.isFinite(opts.timeout) || !(opts.timeout > 0)) return usage('--timeout takes seconds > 0', opts.json)
  for (const m of opts.mods) if (!fs.existsSync(path.join(m, '.claude-plugin', 'plugin.json'))) return usage(`${m} has no .claude-plugin/plugin.json`, opts.json)

  if (opts.types !== undefined && !fs.existsSync(opts.types)) {
    return usage(`--types file not found: ${opts.types}`, opts.json, 'Pass a valid claude-code.d.ts path to --types')
  }

  if (opts.exceptions !== undefined) {
    let rawEx
    try { rawEx = JSON.parse(fs.readFileSync(opts.exceptions, 'utf8')) } catch (err) {
      return usage(`cannot read --exceptions ${opts.exceptions}: ${err.message}`, opts.json, 'Pass an existing JSON file to --exceptions')
    }
    if (!Array.isArray(rawEx) && (!rawEx || typeof rawEx !== 'object' || (rawEx.exceptions !== undefined && !Array.isArray(rawEx.exceptions)))) {
      return usage(`--exceptions takes a JSON array or { exceptions: [...] }, not ${typeof rawEx}`, opts.json, 'Fix the --exceptions JSON file shape')
    }
    opts.rawExceptions = rawEx
  }

  let allow = []
  if (opts.allowFile !== undefined) {
    try { allow = JSON.parse(fs.readFileSync(opts.allowFile, 'utf8')) } catch (err) {
      return usage(`cannot read --allow ${opts.allowFile}: ${err.message}`, opts.json, 'Pass an existing JSON array file to --allow')
    }
    if (!Array.isArray(allow)) return usage(`--allow takes a JSON array of { file, value, reason, by, approved }, not ${typeof allow}`, opts.json)
    const wrong = allow.find((a) => !a || typeof a !== 'object' || !normalizeRelPath(a.file) || !a.value || !a.reason || !a.by || !/^\d{4}-\d{2}-\d{2}$/.test(a.approved ?? ''))
    if (wrong) return usage(`allow entry needs file, value, reason, by, approved (YYYY-MM-DD): ${JSON.stringify(wrong)}`, opts.json)
  }

  // One mod's engine-laid types serve every mod named, since ThemeKey is the engine's, not the mod's.
  opts.types ??= opts.mods.map((m) => path.join(m, '.claude-plugin', 'types', 'claude-code', 'index.d.ts')).find((p) => fs.existsSync(p))
  if (!opts.types && (wanted.includes('colors') || wanted.includes('types'))) opts.types = opts.bundledTypes = bundledTypes()
  const report = { ok: true, mods: [] }
  const usedAllow = new Set()
  const multiMod = opts.mods.length > 1
  for (const mod of opts.mods) {
    const checks = []
    for (const check of wanted) {
      const t0 = performance.now()
      const res =
        check === 'validate' ? claudeCheck('validate', mod, opts.timeout)
        : check === 'test' ? (!fs.existsSync(path.join(mod, 'hooks', 'hooks.json')) ? { status: 'skipped', reason: 'no hooks/hooks.json' }
          : !hasTests(mod) ? { status: 'skipped', reason: 'no *.test.ts or *.test.tsx, so nothing replayed its hooks. To write one, start from examples/pane.test.tsx of the plugin-authoring skill' }
          : claudeCheck('test', mod, opts.timeout))
        // A mod with no code passes neither: nothing was read.
        : ['colors', 'look'].includes(check) && !sourceFiles(mod).length ? { status: 'skipped', reason: 'no source files' }
        : check === 'colors' ? colorsCheck(mod, opts)
        : check === 'look' ? ((f) => ({ status: f.length ? 'fail' : 'pass', findings: f }))(lookFindings(mod, allow, { usedAllow, checkUnscopedStale: !multiMod }))
        : typesCheck(mod, opts)
      checks.push({ check, ...res, ms: Math.round(performance.now() - t0) })
    }
    // A type error both validate and tsc name is listed once, under types.
    const typed = new Set((checks.find((c) => c.check === 'types')?.findings ?? []).map((f) => `${f.file}:${f.line}:${f.rule}`))
    const validated = checks.find((c) => c.check === 'validate')
    if (typed.size && validated?.findings && !validated.output) {
      validated.findings = validated.findings.filter((f) => !typed.has(`${f.file}:${f.line}:${f.rule}`))
      if (!validated.findings.length) validated.status = 'pass'
    }
    const ok = checks.every((c) => c.status === 'pass' || c.status === 'skipped')
    report.ok &&= ok
    report.mods.push({ mod, ok, checks })
  }
  if (multiMod && wanted.includes('look') && allow.length) {
    const modNames = new Set(opts.mods.map((m) => path.basename(path.resolve(m))))
    for (const entry of allow) {
      if (usedAllow.has(entry)) continue
      const norm = normalizeRelPath(entry.file)
      const parts = norm.split('/')
      if (CODE_DIRS.includes(parts[0]) && !parts.some((p, idx) => modNames.has(p) && idx < parts.length - 1)) {
        const owner = report.mods.find((m) => fs.existsSync(path.join(m.mod, norm))) ?? report.mods[0]
        const lookCheck = owner.checks.find((c) => c.check === 'look')
        lookCheck.findings.push(staleAllowFinding(norm, entry.value))
        lookCheck.findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
        lookCheck.status = 'fail'
        owner.ok = false
        report.ok = false
      }
    }
  }
  if (opts.json) console.log(JSON.stringify(report, null, 1))
  else console.log(formatTextReport(report))
  return report.mods.some((m) => m.checks.some((c) => c.status === 'error')) ? 2 : report.ok ? 0 : 1
}

function usage(msg, json = false, fix_hint = 'Run `node scripts/mod-check.mjs --help` for valid flags and arguments') {
  console.error(`mod-check: ${msg}\nusage: mod-check.mjs [--json] [--only a,b] [--skip a,b] [--timeout s] [--types d.ts] [--exceptions json] [--allow json] <mod dir>...`)
  if (json) console.log(JSON.stringify({ ok: false, error: { code: 'USAGE_ERROR', message: msg, fix_hint } }, null, 1))
  return 2
}

// A flag with no value, or an --allow/--exceptions file that cannot be read, is a usage error (2), never a finding (1).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)) } catch (err) { process.exitCode = usage(err.message, process.argv.slice(2).includes('--json')) }
}
