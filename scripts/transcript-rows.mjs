#!/usr/bin/env node
// Counts the row kinds in a session JSONL, in total and per turn. It applies no mod rules.
//   node transcript-rows.mjs <session.jsonl> [--json]
// A turn starts at a user prompt; rows before the first prompt fall in turn 0.
// Read-only: it writes nothing and prints counts, never transcript text.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Engine records that carry no message: they are skipped, never counted as turns or rows. */
export const NON_MESSAGE = new Set(['api-request', 'api-request-blob', 'api-request-shape', 'data-flow-records'])

/** The row kinds this script counts. `thinking:<value>` keys add one count per `thinkingDisplay` value. */
export const KINDS = [
  'userPrompt', 'text', 'toolUse', 'toolGroup', 'toolResult', 'serverToolUse',
  'hookRow', 'queuedCommand', 'compaction',
]

const bump = (table, key) => { table[key] = (table[key] || 0) + 1 }

/** The thinking key of a record: the value of its top-level `thinkingDisplay`, or "unset" when absent. */
const thinkingKey = r => `thinking:${typeof r.thinkingDisplay === 'string' ? r.thinkingDisplay : 'unset'}`

/** Counts the rows of a transcript given as JSONL text. */
export function inventory(text) {
  const totals = {}
  const skipped = {}
  const turns = []
  let bad = 0
  let lines = 0
  let turn = null
  let run = 0 // consecutive tool calls with no text, thinking or prompt between them
  const open = () => { turn = { turn: turns.length, counts: {} }; turns.push(turn); run = 0 }
  const count = key => { if (!turn) open(); bump(turn.counts, key); bump(totals, key) }

  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue
    lines++
    let r
    try { r = JSON.parse(raw) } catch { bad++; continue }
    if (!r || typeof r !== 'object' || typeof r.type !== 'string') { bad++; continue }
    if (NON_MESSAGE.has(r.type)) { bump(skipped, r.type); continue }

    if (r.type === 'attachment') {
      const kind = String(r.attachment?.type ?? '')
      if (kind === 'queued_command') count('queuedCommand')
      else if (kind.startsWith('hook_')) count('hookRow')
      else bump(skipped, `attachment:${kind || 'unknown'}`)
    } else if (r.type === 'system') {
      const sub = String(r.subtype ?? '')
      if (sub === 'compact_boundary') count('compaction')
      else if (/hook/.test(sub)) count('hookRow')
      else bump(skipped, `system:${sub || 'unknown'}`)
    } else if (r.type === 'user') {
      const content = r.message?.content
      if (r.isCompactSummary === true) { count('compaction'); continue }
      const blocks = typeof content === 'string' ? [{ type: 'text' }] : Array.isArray(content) ? content : []
      const results = blocks.filter(b => b?.type === 'tool_result')
      for (let i = 0; i < results.length; i++) count('toolResult')
      if (r.isMeta !== true && blocks.some(b => b?.type !== 'tool_result')) {
        open()
        count('userPrompt')
      }
    } else if (r.type === 'assistant') {
      const blocks = Array.isArray(r.message?.content) ? r.message.content : []
      for (const b of blocks) {
        if (b?.type === 'tool_use') {
          count('toolUse')
          if (++run === 2) count('toolGroup')
          continue
        }
        run = 0
        if (b?.type === 'text') count('text')
        else if (b?.type === 'thinking') count(thinkingKey(r))
        else if (b?.type === 'server_tool_use') count('serverToolUse')
        else count(`other:${b?.type ?? 'unknown'}`)
      }
    } else {
      bump(skipped, r.type)
    }
  }
  return { lines, bad, skipped, totals, turns }
}

const table = counts => Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${String(n).padStart(6)}  ${k}`)

/** The inventory as text for a terminal. */
export function render(result) {
  const out = [
    `${result.lines} lines, ${result.bad} unreadable, ${result.turns.length} turns`,
    '', 'Rows', ...table(result.totals),
    '', 'Skipped records (no row)', ...(Object.keys(result.skipped).length ? table(result.skipped) : ['  none']),
    '', 'Per turn',
    ...result.turns.map(t => `  turn ${t.turn}: ` + Object.entries(t.counts).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${k} ${n}`).join(', ')),
  ]
  return out.join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const json = args.includes('--json')
  const file = args.find(a => !a.startsWith('--'))
  if (!file) {
    console.error('usage: node transcript-rows.mjs <session.jsonl> [--json]')
    process.exit(2)
  }
  let text
  try { text = fs.readFileSync(file, 'utf8') } catch (e) {
    console.error(`cannot read ${file}: ${e.code || e.message}`)
    process.exit(2)
  }
  const result = inventory(text)
  console.log(json ? JSON.stringify(result, null, 2) : render(result))
}
