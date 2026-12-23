#!/usr/bin/env node
"use strict";

// Theme-color check for Claude Code mods (JSX hooks modules). Enforces rule 1 of
// skills/mod-native-guide/references/builds-and-rules.md:
// a painting prop takes a ThemeKey, which follows the person's theme. A raw color
// (hex, rgb(), hsl() or a CSS color name) in a mod's source is a violation unless the
// exceptions file lists that file and value with the approval and its date.
// Constants and object bindings passed to painting props (including ternary/logical
// expressions and local relative imports) are resolved to their string values.
// A theme's colors are raw by nature (makeColors inputs, glass.tint, message colors): in a mod whose source calls
// theme.set(, a raw literal outside a painting prop is a 'theme-input' finding, listed but not a violation, unless its
// file also paints a prop by name (color={x}), and a raw value given to a painting prop stays a violation. The
// generated make-colors.js helper is not read.
// ThemeKey is read from the engine's own types file, never from a copy kept here: --types, or else the
// .claude-plugin/types/claude-code/index.d.ts the engine lays in the first mod named that has one. Four keys that paint
// though the types leave them out pass too (UNTYPED_KEYS).
// Usage: node scripts/check-mod-colors.js [--types <claude-code.d.ts>] [--exceptions <json>] [--json <out>] <mod dir>...
// Exit 0: no violations. 1: violations, unapproved or stale exceptions. 2: bad arguments, unreadable files or no types file.
const fs = require('node:fs')
const path = require('node:path')
const { parseArgs } = require('node:util')

class UsageError extends Error {}

const failUsage = (msg) => { console.error(`check-mod-colors: ${msg}`); process.exit(2) }
const printHelp = () => {
  const head = fs.readFileSync(__filename, 'utf8').split('\nconst fs =')[0].replace(/^#!.*\r?\n/, '').replace(/^"use strict";\r?\n\r?\n?/, '').replace(/^\/\/ ?/gm, '')
  console.log(head.trimEnd())
}

const normalizeRelPath = (p) => String(p ?? '').trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/+/g, '/').replace(/\/$/, '')

// Keys the types leave out and still say work: "Another key the theme holds resolves too". They do not name them, so each
// one here was seen to paint in the terminal's themes and in Claude Desktop. Any other name paints plain ink, silently.
const UNTYPED_KEYS = ['userMessageBackground', 'composerSidebarBackground', 'rate_limit_fill', 'rate_limit_empty']

const CSS_NAMES = new Set('black white red green blue yellow cyan magenta gray grey orange purple pink brown silver gold navy teal maroon olive lime aqua fuchsia transparent'.split(' '))

/** Every file of a mod whose code can draw: not its tests, its types, its packages or a hidden folder. */
function sourceFiles(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) { if (!/^(\.|node_modules$|types$|tests$)/.test(e.name)) sourceFiles(p, out) }
    else if (/\.(tsx?|jsx?|mjs)$/.test(e.name) && !/\.test\.|\.d\.ts$/.test(e.name)) out.push(p)
  }
  return out
}

// What comes before a `/` that starts a regex. After anything else, such as a value or a `<`, it is a division or a tag.
const REGEX_AFTER = /(?:^|[(,=:[!&|?{;]|=>|\b(?:return|typeof|case|in|of|void|throw|else|do|await|yield))\s*$/

// The length of the regex that starts at `i`, or 0 when no `/` closes it on its line or the one that would is a JSX tag's.
function regexLength(src, i) {
  let inClass = false
  for (let k = i + 1; k < src.length && src[k] !== '\n'; k++) {
    if (src[k] === '\\') k++
    else if (src[k] === '[') inClass = true
    else if (src[k] === ']') inClass = false
    else if (src[k] === '/' && !inClass) return src[k + 1] === '>' || (src[k - 1] === '<' && /^[A-Za-z][\w.]*\s*>/.test(src.slice(k + 1, k + 60))) ? 0 : k + 1 - i
  }
  return 0
}

// Blanks // and /* */ comments and the inside of every regex, whose quotes and brackets would mislead the readers below.
// Strings and templates stay whole, and every offset and line stays as it was.
function stripComments(src) {
  let out = ''
  let i = 0
  const tplDepth = []
  const template = () => {
    while (i < src.length) {
      if (src[i] === '\\' && i + 1 < src.length) { out += src[i] + src[i + 1]; i += 2 }
      else if (src[i] === '$' && src[i + 1] === '{') { out += '${'; i += 2; tplDepth.push(1); return }
      else { out += src[i]; const done = src[i] === '`'; i++; if (done) return }
    }
  }
  while (i < src.length) {
    const c = src[i], n = src[i + 1]
    const regex = c === '/' && n !== '/' && n !== '*' && REGEX_AFTER.test(out.slice(-40)) ? regexLength(src, i) : 0
    if (regex) {
      out += `/${' '.repeat(regex - 2)}/`; i += regex
    } else if (c === '/' && n === '/' && /\b(?:https?|wss?|file):$/.test(out.slice(-6))) {
      out += '//'; i += 2 // a URL in JSX text
    } else if (c === '/' && n === '/') {
      out += '  '; i += 2
      while (i < src.length && src[i] !== '\n') { out += src[i] === '\r' ? '\r' : ' '; i++ }
    } else if (c === '/' && n === '*') {
      out += '  '; i += 2
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' || src[i] === '\r' ? src[i] : ' '; i++
      }
      if (i < src.length) { out += '  '; i += 2 }
    } else if (c === '"' || c === "'") {
      // No string holds a line break, so an apostrophe in JSX text ends with its line.
      const q = c; out += c; i++
      while (i < src.length && src[i] !== '\n') {
        if (src[i] === '\\' && i + 1 < src.length) { out += src[i] + src[i + 1]; i += 2 }
        else { out += src[i]; const done = src[i] === q; i++; if (done) break }
      }
    } else if (c === '`') {
      out += c; i++
      template()
    } else if (c === '{' && tplDepth.length) {
      tplDepth[tplDepth.length - 1]++; out += c; i++
    } else if (c === '}' && tplDepth.length) {
      tplDepth[tplDepth.length - 1]--; out += c; i++
      if (tplDepth[tplDepth.length - 1] === 0) { tplDepth.pop(); template() }
    } else {
      out += c; i++
    }
  }
  return out
}

function readBalanced(src, openAt, openCh, closeCh) {
  let depth = 0, q = ''
  for (let i = openAt; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === openCh) depth++
    else if (c === closeCh && --depth === 0) return { text: src.slice(openAt, i + 1), end: i + 1 }
  }
  return { text: src.slice(openAt), end: src.length }
}

function readStringLiteral(src, at) {
  const q = src[at]
  let i = at + 1
  while (i < src.length) {
    if (src[i] === '\\') { i += 2; continue }
    if (src[i] === q) return { text: src.slice(at + 1, i), end: i + 1, hasInterp: q === '`' && src.slice(at + 1, i).includes('${') }
    i++
  }
  return null
}

function splitTopLevel(expr, sep) {
  const parts = []
  let depthP = 0, depthB = 0, depthC = 0, q = '', start = 0
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '(') depthP++
    else if (c === ')') depthP--
    else if (c === '[') depthB++
    else if (c === ']') depthB--
    else if (c === '{') depthC++
    else if (c === '}') depthC--
    else if (depthP === 0 && depthB === 0 && depthC === 0 && expr.startsWith(sep, i)) {
      parts.push(expr.slice(start, i))
      start = i + sep.length
      i += sep.length - 1
    }
  }
  parts.push(expr.slice(start))
  return parts
}

function splitTernary(expr) {
  let depthP = 0, depthB = 0, depthC = 0, q = '', qPos = -1, ternDepth = 0
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '(') depthP++
    else if (c === ')') depthP--
    else if (c === '[') depthB++
    else if (c === ']') depthB--
    else if (c === '{') depthC++
    else if (c === '}') depthC--
    else if (depthP === 0 && depthB === 0 && depthC === 0) {
      if (c === '?' && expr[i + 1] !== '?' && expr[i + 1] !== '.' && expr[i - 1] !== '?') {
        if (qPos < 0) qPos = i
        ternDepth++
      } else if (c === ':' && qPos >= 0) {
        if (--ternDepth === 0) return [expr.slice(qPos + 1, i), expr.slice(i + 1)]
      }
    }
  }
  return null
}

function unwrapExpr(raw) {
  let s = raw.trim()
  while (s.length) {
    if (s.startsWith('(') && s.endsWith(')') && readBalanced(s, 0, '(', ')').end === s.length) {
      s = s.slice(1, -1).trim(); continue
    }
    // In `ok ? 'success' as const : 'red'` the type belongs to one branch: each branch loses its own once it is split off.
    if (splitTernary(s) || ['??', '||', '&&'].some((op) => splitTopLevel(s, op).length > 1)) break
    const stripped = s.replace(/\s+(?:as|satisfies)\s+[A-Za-z_$][\w$.<>,\s[\]|&'"()?:-]*$/, '').replace(/!+$/, '').trim()
    if (stripped !== s) { s = stripped; continue }
    break
  }
  return s
}

function parseObjectLiteral(body, file) {
  const inner = body.slice(1, -1)
  const props = new Map()
  for (const entry of splitTopLevel(inner, ',')) {
    const t = entry.trim()
    if (!t || t.startsWith('...')) continue
    let key = null, valExpr = null
    let i = 0
    if (t[0] === '"' || t[0] === "'") {
      const lit = readStringLiteral(t, 0)
      if (!lit) continue
      key = lit.text; i = lit.end
    } else {
      const id = /^[A-Za-z_$][\w$]*/.exec(t)
      if (!id) continue
      key = id[0]; i = id[0].length
    }
    while (i < t.length && /\s/.test(t[i])) i++
    if (t[i] === ':') {
      valExpr = t.slice(i + 1).trim()
    } else if (i === t.length) {
      valExpr = key // shorthand { accent }
    } else {
      continue
    }
    const cleanVal = unwrapExpr(valExpr)
    if (cleanVal.startsWith('{') && readBalanced(cleanVal, 0, '{', '}').end === cleanVal.length) {
      props.set(key, { kind: 'object', props: parseObjectLiteral(cleanVal, file), file })
    } else {
      props.set(key, { kind: 'expr', expr: cleanVal, file })
    }
  }
  return props
}

function readRhs(src, from) {
  let i = from
  while (i < src.length && /\s/.test(src[i])) i++
  if (src[i] === '{') {
    const b = readBalanced(src, i, '{', '}')
    return { kind: 'object', raw: b.text, end: b.end }
  }
  let depthP = 0, depthB = 0, depthC = 0, q = ''
  const start = i
  for (; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '\\') i++; else if (c === q) q = '' }
    else if (c === '"' || c === "'" || c === '`') q = c
    else if (c === '(') depthP++
    else if (c === ')') depthP--
    else if (c === '[') depthB++
    else if (c === ']') depthB--
    else if (c === '{') depthC++
    else if (c === '}') { if (depthC === 0) break; depthC-- }
    else if (depthP === 0 && depthB === 0 && depthC === 0) {
      if (c === ';') break
      if (c === '\n') {
        const before = src.slice(start, i).trimEnd()
        const after = src.slice(i + 1).trimStart()
        if (before && !/[?:|&=,(\[+]$/.test(before) && !/^[?:|&.]/.test(after)) break
      }
    }
  }
  return { kind: 'expr', raw: src.slice(start, i).trim(), end: i }
}

function collectBindings(cleanSrc, file) {
  const bindings = new Map()
  const addBinding = (name, entry) => {
    const list = bindings.get(name) ?? []
    list.push(entry)
    bindings.set(name, list)
  }
  const declRe = /(?:^|[;\n])\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)/g
  for (let m; (m = declRe.exec(cleanSrc));) {
    const name = m[1]
    let i = m.index + m[0].length
    // Skip optional TypeScript type annotation `: ...` before `=`, respecting nested `<>`, `{}`, `()`, `[]`
    let depth = 0, q = ''
    while (i < cleanSrc.length) {
      const c = cleanSrc[i]
      if (q) { if (c === '\\') i++; else if (c === q) q = '' }
      else if (c === '"' || c === "'" || c === '`') q = c
      else if (c === '(' || c === '[' || c === '{' || c === '<') depth++
      else if (c === ')' || c === ']' || c === '}' || (c === '>' && cleanSrc[i - 1] !== '=')) { if (depth > 0) depth-- }
      else if (depth === 0 && c === '=' && cleanSrc[i + 1] !== '>' && cleanSrc[i + 1] !== '=') { i++; break }
      else if (depth === 0 && (c === ';' || c === '\n')) { i = -1; break }
      i++
    }
    if (i < 0 || i >= cleanSrc.length) continue
    const rhs = readRhs(cleanSrc, i)
    if (rhs.kind === 'object') {
      addBinding(name, { kind: 'object', props: parseObjectLiteral(rhs.raw, file), file, at: m.index })
    } else if (rhs.raw) {
      const clean = unwrapExpr(rhs.raw)
      if (clean.startsWith('{') && readBalanced(clean, 0, '{', '}').end === clean.length) {
        addBinding(name, { kind: 'object', props: parseObjectLiteral(clean, file), file, at: m.index })
      } else {
        addBinding(name, { kind: 'expr', expr: clean, file, at: m.index })
      }
    }
  }
  return bindings
}

function lookupBinding(env, name, atIndex, currentFile) {
  const list = env.get(name)
  if (!list || !list.length) return null
  if (list.length === 1) return list[0]
  // Prefer nearest preceding declaration in the current file; otherwise fall back to last matching declaration.
  let best = null
  for (const b of list) {
    if (b.file === currentFile && b.at <= atIndex) best = b
  }
  return best ?? list.at(-1)
}

function resolveImportFile(fromFile, spec, byFile) {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(fromFile), spec)
  const stripped = base.replace(/\.(?:[cm]?js|jsx|tsx?)$/, '')
  for (const cand of [
    base,
    `${stripped}.ts`, `${stripped}.tsx`, `${stripped}.js`, `${stripped}.jsx`, `${stripped}.mjs`,
    path.join(base, 'index.ts'), path.join(base, 'index.tsx'), path.join(base, 'index.js'), path.join(base, 'index.jsx'), path.join(base, 'index.mjs'),
  ]) {
    if (byFile.has(cand)) return cand
  }
  return null
}

function mergeImports(cleanSrc, file, baseBindings, byFile) {
  const env = new Map(baseBindings)
  const impRe = /(?:^|[;\n])\s*import\s+(?!type\b)\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/g
  for (const m of cleanSrc.matchAll(impRe)) {
    const target = resolveImportFile(file, m[2], byFile)
    if (!target) continue
    const targetBindings = byFile.get(target).bindings
    for (const part of m[1].split(',')) {
      const t = part.trim().replace(/^type\s+/, '')
      if (!t) continue
      const asM = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(t)
      const orig = asM ? asM[1] : t
      const local = asM ? asM[2] : t
      if (targetBindings.has(orig) && !env.has(local)) env.set(local, targetBindings.get(orig))
    }
  }
  return env
}

function collectObjectStrings(obj, env, currentFile, atIndex, seen, out, envByFile) {
  for (const entry of obj.props.values()) {
    const entryEnv = (entry.file && envByFile?.get(entry.file)) ?? env
    if (entry.kind === 'object') collectObjectStrings(entry, entryEnv, currentFile, atIndex, seen, out, envByFile)
    else resolveExpr(entry.expr, entryEnv, currentFile, atIndex, false, entry.file === currentFile, seen, out, envByFile)
  }
}

function derefObjectNode(node, env, currentFile, atIndex, envByFile, seen = new Set()) {
  let cur = node
  while (cur && cur.kind === 'expr' && /^[A-Za-z_$][\w$]*$/.test(cur.expr)) {
    const file = cur.file ?? currentFile
    const k = `${file}:${cur.expr}`
    if (seen.has(k)) break
    seen.add(k)
    const lookupEnv = (envByFile?.get(file)) ?? env
    const next = lookupBinding(lookupEnv, cur.expr, file === currentFile ? atIndex : Number.MAX_SAFE_INTEGER, file)
    if (!next) break
    cur = next
  }
  return cur
}

function resolveMemberChain(expr, env, currentFile, atIndex, envByFile) {
  // Matches OBJ.a.b, OBJ['a'].b, OBJ[dyn], OBJ[dyn].prop, OBJ[a][b].prop, OBJ?.[dyn]?.prop
  const head = /^([A-Za-z_$][\w$]*)/.exec(expr)
  if (!head) return null
  const root = lookupBinding(env, head[1], atIndex, currentFile)
  if (!root) return null
  let nodes = [root]
  let i = head[0].length
  while (i < expr.length) {
    let step = null
    if (expr.startsWith('?.', i)) {
      if (expr[i + 2] === '[') {
        i += 2
        continue
      }
      const p = /^\?\.([A-Za-z_$][\w$]*)/.exec(expr.slice(i))
      if (!p) return null
      i += p[0].length
      step = { kind: 'prop', key: p[1] }
    } else if (expr[i] === '.') {
      const p = /^\.([A-Za-z_$][\w$]*)/.exec(expr.slice(i))
      if (!p) return null
      i += p[0].length
      step = { kind: 'prop', key: p[1] }
    } else if (expr[i] === '[') {
      const b = readBalanced(expr, i, '[', ']')
      if (b.end === i || !b.text.endsWith(']')) return null
      i = b.end
      const inner = unwrapExpr(b.text.slice(1, -1))
      if (inner.startsWith("'") || inner.startsWith('"') || inner.startsWith('`')) {
        const lit = readStringLiteral(inner, 0)
        step = lit && lit.end === inner.length && !lit.hasInterp ? { kind: 'prop', key: lit.text } : { kind: 'dynamic' }
      } else {
        step = { kind: 'dynamic' }
      }
    } else {
      return null
    }
    const nextNodes = []
    for (const rawNode of nodes) {
      const node = derefObjectNode(rawNode, env, currentFile, atIndex, envByFile)
      if (node?.kind !== 'object') continue
      if (step.kind === 'prop') {
        if (node.props.has(step.key)) nextNodes.push(node.props.get(step.key))
      } else {
        for (const val of node.props.values()) nextNodes.push(val)
      }
    }
    if (!nextNodes.length) return null
    nodes = nextNodes
  }
  return { kind: 'nodes', nodes }
}

function resolveExpr(raw, env, currentFile, atIndex, inline, sameFile, seen = new Set(), out = [], envByFile = null) {
  const expr = unwrapExpr(raw)
  if (!expr || /^(?:undefined|null|true|false|-?\d+(?:\.\d+)?)$/.test(expr)) return out
  // Direct string literal
  if ((expr[0] === '"' || expr[0] === "'" || expr[0] === '`')) {
    const lit = readStringLiteral(expr, 0)
    if (lit && lit.end === expr.length) {
      if (!lit.hasInterp) out.push({ value: lit.text, inline, sameFile })
      // A color put together from pieces is as raw as one written whole.
      else if (/^(?:#|rgba?\(|hsla?\()/i.test(lit.text)) out.push({ value: lit.text, inline, sameFile, isBuilt: true })
      return out
    }
  }
  const sum = splitTopLevel(expr, '+')
  if (sum.length > 1 && /^["'`](?:#|rgba?\(|hsla?\()/i.test(sum[0].trim())) {
    out.push({ value: expr.replace(/\s+/g, ' '), inline, sameFile, isBuilt: true })
    return out
  }
  // Ternary: evaluate consequent and alternate only (never the condition)
  const tern = splitTernary(expr)
  if (tern) {
    resolveExpr(tern[0], env, currentFile, atIndex, inline, sameFile, seen, out, envByFile)
    resolveExpr(tern[1], env, currentFile, atIndex, inline, sameFile, seen, out, envByFile)
    return out
  }
  // Nullish coalescing and logical OR: evaluate all branches
  for (const op of ['??', '||']) {
    const parts = splitTopLevel(expr, op)
    if (parts.length > 1) {
      for (const p of parts) resolveExpr(p, env, currentFile, atIndex, inline, sameFile, seen, out, envByFile)
      return out
    }
  }
  // Logical AND: evaluate only the value branch (right-hand side)
  const andParts = splitTopLevel(expr, '&&')
  if (andParts.length > 1) {
    resolveExpr(andParts.at(-1), env, currentFile, atIndex, inline, sameFile, seen, out, envByFile)
    return out
  }
  // Plain identifier or object member access
  if (/^[A-Za-z_$][\w$]*$/.test(expr)) {
    const key = `id:${expr}`
    const b = lookupBinding(env, expr, atIndex, currentFile)
    if (!seen.has(key) && b) {
      const nextSeen = new Set(seen); nextSeen.add(key)
      const nextEnv = (b.file && envByFile?.get(b.file)) ?? env
      if (b.kind === 'expr') resolveExpr(b.expr, nextEnv, currentFile, b.at, false, b.file === currentFile, nextSeen, out, envByFile)
    }
    return out
  }
  const member = resolveMemberChain(expr, env, currentFile, atIndex, envByFile)
  if (member) {
    const key = `mem:${expr}`
    if (!seen.has(key)) {
      const nextSeen = new Set(seen); nextSeen.add(key)
      for (const node of member.nodes) {
        const nextEnv = (node.file && envByFile?.get(node.file)) ?? env
        if (node.kind === 'object') collectObjectStrings(node, nextEnv, currentFile, atIndex, nextSeen, out, envByFile)
        else if (node.kind === 'expr') resolveExpr(node.expr, nextEnv, currentFile, atIndex, false, node.file === currentFile, nextSeen, out, envByFile)
      }
    }
  }
  return out
}

const GENERATED = /^\/\/ make-colors\.js: [^\n]*\n\/\/ Generated from the design system's theme code/
const PAINT_BY_NAME = /(?<![-\w])(color|backgroundColor|borderColor|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor)\s*=\s*\{\s*(?!["'`])/
const PROP_RE = /(?<![-\w])(color|backgroundColor|borderColor|borderTopColor|borderBottomColor|borderLeftColor|borderRightColor)\s*=\s*/g

function loadRawExceptions(exceptionsFile) {
  if (exceptionsFile === null || exceptionsFile === undefined) return {}
  let text
  try { text = fs.readFileSync(exceptionsFile, 'utf8') } catch (err) { throw new UsageError(`cannot read --exceptions ${exceptionsFile}: ${err.message}`) }
  let rawExceptions
  try { rawExceptions = JSON.parse(text) } catch (err) { throw new UsageError(`invalid JSON in --exceptions ${exceptionsFile}: ${err.message}`) }
  if (!Array.isArray(rawExceptions) && (!rawExceptions || typeof rawExceptions !== 'object' || (rawExceptions.exceptions !== undefined && !Array.isArray(rawExceptions.exceptions)))) {
    throw new UsageError(`--exceptions takes a JSON array or { exceptions: [...] }, not ${typeof rawExceptions}`)
  }
  return rawExceptions
}

// A flat list ({file, value, reason, by, approved}, file from any folder above the mod) is the format --allow takes in mod-check.
function normalizeExceptions(rawExceptions, names) {
  if (!Array.isArray(rawExceptions)) {
    return (rawExceptions.exceptions ?? []).map(e => ({ ...e, file: normalizeRelPath(e.file) }))
  }
  return rawExceptions.map(e => {
    const norm = normalizeRelPath(e.file)
    const parts = norm.split('/')
    const at = parts.findIndex((p, idx) => names.includes(p) && idx < parts.length - 1)
    let mod = null, file = norm
    if (at >= 0) {
      mod = parts[at]
      file = parts.slice(at + 1).join('/')
    } else if (names.length === 1 && ['hooks', 'src'].includes(parts[0])) {
      mod = names[0]
      file = norm
    }
    return { mod, file, values: [String(e.value).replace(/\(\)$/, '')], reason: e.reason, approvedBy: e.by, approvedOn: e.approved }
  })
}

function checkModColors({ mods, types = null, exceptionsFile = null, rawExceptions = undefined, jsonOut = null }) {
  if (!mods || !mods.length) throw new UsageError('usage: [--types <d.ts>] [--exceptions <json>] [--json <out>] <mod dir>...')
  for (const m of mods) {
    let st
    try { st = fs.statSync(m) } catch { throw new UsageError(`${m}: mod folder not found`) }
    if (!st.isDirectory()) throw new UsageError(`${m}: not a directory`)
  }

  let typesPath = types ?? null
  if (typesPath !== null) {
    if (!fs.existsSync(typesPath)) throw new UsageError(`--types file not found: ${typesPath}`)
  } else {
    typesPath = mods.map(m => path.join(m, '.claude-plugin', 'types', 'claude-code', 'index.d.ts')).find(p => fs.existsSync(p)) ?? null
  }
  if (!typesPath) throw new UsageError('no engine types: open a Claude Code session with the mod loaded once so it lays .claude-plugin/types/, or pass --types <claude-code.d.ts>')

  let typesText
  try { typesText = fs.readFileSync(typesPath, 'utf8') } catch (err) { throw new UsageError(`cannot read --types ${typesPath}: ${err.message}`) }
  const union = typesText.match(/export type ThemeKey\s*=\s*([^;]+);/)
  if (!union) throw new UsageError(`no ThemeKey union in ${typesPath}`)
  const THEME = new Set([...union[1].matchAll(/'([^']+)'/g)].map(m => m[1]))

  const loadedRaw = rawExceptions !== undefined ? rawExceptions : loadRawExceptions(exceptionsFile)
  const names = mods.map(m => path.basename(path.resolve(m)))
  const exceptions = normalizeExceptions(loadedRaw, names)

  const findings = []
  const used = new Set()
  const seenFinding = new Set()
  const pushFinding = (f) => {
    const k = `${f.mod}\0${f.file}\0${f.line}\0${f.rule}\0${f.value}\0${f.status}`
    if (seenFinding.has(k)) return
    seenFinding.add(k)
    findings.push(f)
  }

  for (const mod of mods) {
    const root = path.resolve(mod)
    const modName = path.basename(root)
    const sources = sourceFiles(root).map(f => {
      const raw = fs.readFileSync(f, 'utf8')
      return { f, raw, clean: stripComments(raw) }
    }).filter(({ raw }) => !GENERATED.test(raw))
    const isTheme = sources.some(({ clean }) => /\btheme\.set\s*\(/.test(clean))

    const byFile = new Map()
    for (const s of sources) {
      byFile.set(s.f, { ...s, bindings: collectBindings(s.clean, s.f) })
    }
    const envByFile = new Map()
    for (const s of sources) {
      envByFile.set(s.f, mergeImports(s.clean, s.f, byFile.get(s.f).bindings, byFile))
    }

    for (const { f, clean } of sources) {
      const relf = path.relative(root, f).split(path.sep).join('/')
      const env = envByFile.get(f)
      // A file that paints a prop by name (color={x}) may paint with any literal it holds, so its literals stay violations.
      const isInput = isTheme && !PAINT_BY_NAME.test(clean)
      const lineOf = (idx) => clean.slice(0, idx).split('\n').length
      const inPropSpans = []

      // Painting props: direct literals, expressions, constants, and object lookups.
      for (const m of clean.matchAll(PROP_RE)) {
        const valStart = m.index + m[0].length
        const ch = clean[valStart]
        let resolved = []
        let propEnd = valStart
        if (ch === '"' || ch === "'" || ch === '`') {
          const lit = readStringLiteral(clean, valStart)
          if (!lit || lit.hasInterp) continue
          propEnd = lit.end
          resolved = [{ value: lit.text, inline: true, sameFile: true }]
        } else if (ch === '{') {
          const b = readBalanced(clean, valStart, '{', '}')
          propEnd = b.end
          resolved = resolveExpr(b.text.slice(1, -1), env, f, m.index, true, true, new Set(), [], envByFile)
        } else {
          continue
        }
        const at = { mod: modName, file: relf, line: lineOf(m.index) }
        for (const { value: v, inline, sameFile, isBuilt } of resolved) {
          if (!v || THEME.has(v) || UNTYPED_KEYS.includes(v)) continue
          const raw = isBuilt || /^#|^rgba?\(|^hsla?\(/i.test(v)
          const norm = isBuilt ? v : raw ? v.replace(/\(.*$/, '') : v
          // The literal rule below reads a color written whole and any rgb( or hsl(, never a # and its pieces.
          if (raw && !(isBuilt && /^["'`]?#/.test(v))) {
            if (inline && !isTheme) continue // the literal rule below reports it once
            if (!inline && sameFile) continue // already reported once by the literal rule at its declaration
          }
          const ex = exceptions.find(e => e.mod === modName && e.file === relf && (e.values ?? []).includes(norm))
          if (raw && inline) inPropSpans.push([m.index, propEnd])
          if (ex) {
            used.add(ex)
            if (ex.approvedBy && ex.approvedOn) continue
            const rule = raw || CSS_NAMES.has(v.toLowerCase()) ? 'raw-color-prop' : 'unknown-theme-key'
            pushFinding({ ...at, rule, value: norm, status: 'exception-pending-approval', reason: ex.reason })
            continue
          }
          if (raw || CSS_NAMES.has(v.toLowerCase())) pushFinding({ ...at, rule: 'raw-color-prop', value: norm, status: 'violation' })
          else pushFinding({ ...at, rule: 'unknown-theme-key', value: v, status: 'violation' })
        }
      }

      // Raw color literals anywhere in source.
      let offset = 0
      for (const [i, line] of clean.split('\n').entries()) {
        const lineStart = offset
        offset += line.length + 1
        const at = { mod: modName, file: relf, line: i + 1 }
        for (const m of line.matchAll(/["'`](#[0-9a-fA-F]{3,8})["'`]|\b(rgba?|hsla?)\(/g)) {
          const abs = lineStart + m.index
          if (inPropSpans.some(([a, b]) => abs >= a && abs < b)) continue
          const v = m[1] ?? m[2]
          const ex = exceptions.find(e => e.mod === modName && e.file === relf && (e.values ?? []).includes(v))
          if (ex) {
            used.add(ex)
            if (ex.approvedBy && ex.approvedOn) continue
            pushFinding({ ...at, rule: 'raw-color-literal', value: v, status: 'exception-pending-approval', reason: ex.reason })
            continue
          }
          pushFinding({ ...at, rule: 'raw-color-literal', value: v, status: isInput ? 'theme-input' : 'violation' })
        }
      }
    }
  }

  // Stale: no finding used it and its file no longer holds the value.
  const dirOf = Object.fromEntries(mods.map(m => [path.basename(path.resolve(m)), path.resolve(m)]))
  const holds = e => { try { const s = fs.readFileSync(path.join(dirOf[e.mod], e.file), 'utf8'); return (e.values ?? []).some(v => s.includes(v)) } catch { return false } }
  const stale = exceptions.filter(e => !used.has(e) && e.mod in dirOf && !holds(e))
  for (const e of stale) pushFinding({ mod: e.mod, file: e.file, line: 0, rule: 'stale-exception', value: (e.values ?? []).join(','), status: 'violation' })

  const count = s => findings.filter(f => f.status === s).length
  const summary = { mods: mods.length, themeKeys: THEME.size, violations: count('violation'), pending: count('exception-pending-approval'), themeInputs: count('theme-input') }
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ summary, findings }, null, 2))
  return { summary, findings, exitCode: summary.violations || summary.pending ? 1 : 0 }
}

function main(argv) {
  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        types: { type: 'string' },
        exceptions: { type: 'string' },
        json: { type: 'string' },
        help: { type: 'boolean', short: 'h', default: false },
      },
      allowPositionals: true,
      strict: true,
    })
  } catch (err) {
    failUsage(err.message)
  }

  if (parsed.values.help) { printHelp(); return 0 }

  try {
    const { summary, findings, exitCode } = checkModColors({
      mods: parsed.positionals,
      types: parsed.values.types ?? null,
      exceptionsFile: parsed.values.exceptions ?? null,
      jsonOut: parsed.values.json ?? null,
    })
    console.log(JSON.stringify(summary))
    const groups = {}
    for (const f of findings) { const k = `${f.status} ${f.rule} ${f.mod}/${f.file}`; (groups[k] ??= []).push(`${f.line}:${f.value}`) }
    for (const [k, v] of Object.entries(groups)) console.log(`${k} (${v.length}): ${v.slice(0, 6).join(' ')}${v.length > 6 ? ' ...' : ''}`)
    return exitCode
  } catch (err) {
    if (err instanceof UsageError) failUsage(err.message)
    throw err
  }
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)))
}

module.exports = { checkModColors, UsageError, normalizeRelPath, resolveMemberChain, sourceFiles, stripComments }
