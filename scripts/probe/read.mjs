#!/usr/bin/env node
// Reads what the probe mod recorded, and any mod's JSON store file.
//   node read.mjs summary <file>          events and drawings the probe saw, with their shapes
//   node read.mjs dump <file> [--shapes]  the whole file as JSON; --shapes prints each top-level value's shape instead
//   node read.mjs find <dir>              the .json files under a folder (3 levels, 200 files), marking those that hold a
//                                         probe record, and saying so when it stopped at 200
// A bare <file> means summary; any flag but --shapes is refused with exit 2. Read-only: it writes nothing.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { FORMAT, shapeOf } from './hooks/recorder.mjs'

/** The probe's record inside parsed JSON: the engine's layout for a store file is not fixed here, so look 3 levels down. */
export function findRecord(value, depth = 3) {
  if (!value || typeof value !== 'object') return undefined
  if (value.format === FORMAT && value.events && value.renders) return value
  if (depth === 0) return undefined
  for (const inner of Object.values(value)) {
    const hit = findRecord(inner, depth - 1)
    if (hit) return hit
  }
  return undefined
}

const byCount = table => Object.entries(table).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))

function shapeLines(counts, other) {
  const lines = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([shape, n]) => `    ${n}x ${shape}`)
  if (other) lines.push(`    ${other}x (shapes past the bound)`)
  return lines
}

/** The summary of a probe record as text. */
export function summarize(record) {
  const events = byCount(record.events)
  const renders = byCount(record.renders)
  const out = [
    `probe record ${record.format}: ${events.length} events, ${renders.length} drawings, ${record.bytes} bytes kept, ${record.dropped} entries dropped by the bounds`,
    '',
    'Events',
  ]
  if (!events.length) out.push('  (none)')
  for (const [name, entry] of events) {
    out.push(`  ${name}  x${entry.n}  ${Object.keys(entry.shapes).length} shapes`, ...shapeLines(entry.shapes, entry.other))
  }
  out.push('', 'ui.render drawings')
  if (!renders.length) out.push('  (none)')
  for (const [component, entry] of renders) {
    const surfaces = Object.entries(entry.surfaces).map(([name, n]) => `${name} ${n}`).join(', ')
    out.push(
      `  ${component}  x${entry.n}  surfaces: ${surfaces || 'none'}`,
      `    requestId: ${entry.ids.join(', ') || 'none'}`,
      '    props keys and types:',
      ...shapeLines(entry.props, entry.other).map(line => `  ${line}`),
    )
  }
  return out.join('\n')
}

/** The shape of every top-level value of a parsed store file, never a value. */
export function shapesOf(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { '(file)': shapeOf(parsed) }
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, shapeOf(value)]))
}

const FIND_LIMIT = 200

/**
 * The .json files under `dir`, 3 levels down at most and `limit` at most, each marked when it holds a probe record.
 * When a .json file past the limit was met, the list's `isCut` is true.
 */
export function findFiles(dir, depth = 3, found = [], limit = FIND_LIMIT) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    if (found.isCut) break
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (depth > 0 && entry.name !== 'node_modules' && entry.name !== '.git') findFiles(full, depth - 1, found, limit)
    } else if (entry.name.endsWith('.json')) {
      if (found.length >= limit) {
        found.isCut = true
        break
      }
      let isProbe = false
      try {
        const stat = fs.statSync(full)
        if (stat.size <= 8 * 1024 * 1024) isProbe = Boolean(findRecord(JSON.parse(fs.readFileSync(full, 'utf8'))))
        found.push({ file: full, bytes: stat.size, isProbe })
      } catch {
        found.push({ file: full, bytes: 0, isProbe: false })
      }
    }
  }
  return found
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`cannot read ${file} as JSON: ${error.message}`)
  }
}

/** Runs one command line; returns { code, text }. */
export function run(argv) {
  const words = argv.filter(arg => !arg.startsWith('--'))
  const flags = argv.filter(arg => arg.startsWith('--'))
  const commands = ['summary', 'dump', 'find']
  const usage = 'usage: read.mjs summary <file> | dump <file> [--shapes] | find <dir>'
  const unknown = flags.find(flag => flag !== '--shapes')
  if (unknown) return { code: 2, text: `unknown flag ${unknown}; ${usage}` }
  const [command, target] = commands.includes(words[0]) ? words : ['summary', words[0]]
  if (!target) return { code: 2, text: usage }
  try {
    if (command === 'find') {
      const files = findFiles(target)
      const lines = files.map(f => `${f.isProbe ? 'probe' : '     '}  ${String(f.bytes).padStart(9)}  ${f.file}`)
      if (files.isCut) lines.push(`stopped after ${FIND_LIMIT} .json files under ${target}; run find on a deeper folder to see the rest`)
      return { code: 0, text: lines.join('\n') || `no .json files under ${target}` }
    }
    const parsed = readJson(target)
    if (command === 'dump') return { code: 0, text: JSON.stringify(flags.includes('--shapes') ? shapesOf(parsed) : parsed, null, 2) }
    const record = findRecord(parsed)
    if (!record) {
      return { code: 1, text: `no probe record in ${target}; its top-level values have these shapes:\n${JSON.stringify(shapesOf(parsed), null, 2)}` }
    }
    return { code: 0, text: summarize(record) }
  } catch (error) {
    return { code: 1, text: error.message }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, text } = run(process.argv.slice(2))
  console.log(text)
  process.exitCode = code
}
