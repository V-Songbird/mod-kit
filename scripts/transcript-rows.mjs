#!/usr/bin/env node
// Counts the row kinds in a session JSONL, in total and per turn. It applies no mod rules.
//   node transcript-rows.mjs <session.jsonl> [--json]
// A turn starts at a user prompt; the first prompt opens turn 1, and turn 0 holds only rows before it. A queued command
// in a saved transcript was delivered, and Desktop asks a delivered queued send as a user prompt (CODE 18.19841,
// skills/mod-native-guide/references/mounts-and-transcript.md section 2a), so one whose text is a prompt opens a turn and
// ends a tool run too; it still counts as `queuedCommand`. One whose text is no prompt, or that has none, does neither.
// Engine-written user records are no prompt and open no turn: a compaction summary (the boundary draws the one
// compacted row, CODE Desktop 18.19841 chunk c5da7eb42), an interrupt notice, command output, and text sent beside a
// tool_result. They are listed under skipped records; whether Desktop draws any row for them is UNVERIFIED.
// A tool group is two or more tool calls in a run. Text, a prompt and those engine-written user records end the run;
// a compaction summary does not. Text that is empty or whitespace only is no row: it is not counted and keeps the run,
// as the row builder skips it (CODE 18.19841 chunk c5da7eb42). Thinking keeps the run unless it is a narration with
// text: the row builder drops thinking with no text, joins other thinking text to the next tool, and draws a narration
// with text as its own row (CODE 18.19841 chunk c5da7eb42, UNVERIFIED on screen). A narration is a thinking block whose
// signature decodes to "narration" (CODE chunk c7beb2bf5); with text it counts as `narration`, without text under its
// `thinking:<value>` key like other thinking.
// Hook rows, compactions and server-tool blocks (server_tool_use, *_tool_result) keep the run: the row builder draws
// no row for server-tool blocks, and its roll-up table rolls a `hook_notice` item without a warning or recap, and a
// compaction, into the run (CODE 18.19841 chunk c5da7eb42). That a saved hook_* attachment or hook system record
// becomes such an item is UNVERIFIED: that chunk builds `hook_notice` items from other records, such as a stopped hook
// or a plugin's log line. A hook row is counted as `hookRow` wherever it sits, so a hook row that the preview's
// `--from-jsonl` rows roll into a tool run, even a run of one call, still counts here.
// Read-only: it writes nothing and prints counts, never transcript text.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Engine records that are no conversation turn (`api-request-blob` lines do carry a message): skipped, never counted as turns or rows. */
export const NON_MESSAGE = new Set(['api-request', 'api-request-blob', 'api-request-shape', 'data-flow-records'])

/** The row kinds this script counts. `thinking:<value>` keys add one count per `thinkingDisplay` value. */
export const KINDS = [
  'userPrompt', 'text', 'toolUse', 'toolGroup', 'toolResult', 'serverToolUse', 'serverToolResult',
  'hookRow', 'queuedCommand', 'compaction', 'narration',
]

const bump = (table, key) => { table[key] = (table[key] || 0) + 1 }

/** The thinking key of a record: the value of its top-level `thinkingDisplay`, or "unset" when absent. */
const thinkingKey = r => `thinking:${typeof r.thinkingDisplay === 'string' ? r.thinkingDisplay : 'unset'}`

const INTERRUPT = /^\s*\[Request interrupted by user/
const OUTPUT_TAG = /\s*<(local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)>/y
const BASH_OUTPUT = /^\s*<bash-std(?:out|err)>/

/**
 * Whether the text is command output. Text that starts with a bash output tag is output whatever follows, as Desktop's
 * bash check only tests that start (CODE 18.19841 chunk c5da7eb42). Other text must be local-command output tag pairs
 * and whitespace only, each body ending at its first close tag. Desktop's local-command-stdout check accepts one
 * local-command-stdout pair whose body holds no close tag (same chunk); taking several pairs and local-command-stderr
 * is this script's own rule, UNVERIFIED against Desktop.
 */
const isOutput = text => {
  if (BASH_OUTPUT.test(text)) return true
  let at = 0
  for (let pairs = 0; ; pairs++) {
    OUTPUT_TAG.lastIndex = at
    const open = OUTPUT_TAG.exec(text)
    if (!open) return pairs > 0 && !text.slice(at).trim()
    const close = text.indexOf(`</${open[1]}>`, OUTPUT_TAG.lastIndex)
    if (close < 0) return false
    at = close + open[1].length + 3
  }
}

/** Why a user record with this text is engine-written, or undefined for a prompt. */
const engineText = text => INTERRUPT.test(text) ? 'user:interrupt' : isOutput(text) ? 'user:commandOutput' : undefined

/**
 * Whether a queued command's `prompt` (a string or content blocks) is a prompt by the rule for a user record: it holds
 * no tool_result block (text beside one is engine-written, and tool results alone are no prompt), at least one block,
 * and text-only content that is not engine-written. A missing prompt is none.
 */
export const isQueuedPrompt = prompt => {
  const blocks = typeof prompt === 'string' ? [{ type: 'text', text: prompt }] : Array.isArray(prompt) ? prompt : []
  if (!blocks.length || blocks.some(b => b?.type === 'tool_result')) return false
  return !(blocks.every(b => b?.type === 'text') && engineText(blocks.map(b => String(b.text ?? '')).join('')))
}

/** The bytes of the last length-delimited protobuf field `field`; throws on a malformed message. */
const protoField = (buf, field) => {
  let at = 0
  let found
  const varint = () => {
    let value = 0
    for (let i = 0, scale = 1; i < 10 && at < buf.length; i++, scale *= 128) {
      const byte = buf[at++]
      value += (byte & 127) * scale
      if (!(byte & 128)) return value
    }
    throw new Error('bad varint')
  }
  while (at < buf.length) {
    const key = varint()
    const wire = key & 7
    if (wire === 0) varint()
    else if (wire === 1 || wire === 5) at += wire === 1 ? 8 : 4
    else if (wire === 2) {
      const len = varint()
      if (len > buf.length - at) throw new Error('bad length')
      if (Math.floor(key / 8) === field) found = buf.subarray(at, at + len)
      at += len
    } else throw new Error('bad wire type')
    if (at > buf.length) throw new Error('truncated')
  }
  return found
}

/**
 * Whether a thinking block is a narration: its signature's field 2.1.8 reads "narration" (CODE 18.19841 c7beb2bf5).
 * The signature is decoded with atob, as Desktop does, so text atob refuses is no narration.
 */
const isNarration = b => {
  if (typeof b.signature !== 'string' || !b.signature) return false
  try {
    const outer = protoField(Buffer.from(atob(b.signature), 'latin1'), 2)
    const inner = outer && protoField(outer, 1)
    const kind = inner && protoField(inner, 8)
    return kind !== undefined && kind.toString('utf8') === 'narration'
  } catch { return false }
}

/** Counts the rows of a transcript given as JSONL text. */
export function inventory(text) {
  const totals = {}
  const skipped = {}
  const turns = []
  let bad = 0
  let lines = 0
  let turn = null
  let prompts = 0
  let run = 0 // consecutive tool calls with nothing between them that ends a run (see the header)
  const open = n => { turn = { turn: n, counts: {} }; turns.push(turn); run = 0 }
  const count = key => { if (!turn) open(0); bump(turn.counts, key); bump(totals, key) }

  for (const raw of text.replace(/^﻿/, '').split('\n')) {
    if (!raw.trim()) continue
    lines++
    let r
    try { r = JSON.parse(raw) } catch { bad++; continue }
    if (!r || typeof r !== 'object' || typeof r.type !== 'string') { bad++; continue }
    if (NON_MESSAGE.has(r.type)) { bump(skipped, r.type); continue }

    if (r.type === 'attachment') {
      const kind = String(r.attachment?.type ?? '')
      if (kind === 'queued_command') {
        if (isQueuedPrompt(r.attachment.prompt)) open(++prompts)
        count('queuedCommand')
      }
      else if (kind.startsWith('hook_')) count('hookRow')
      else bump(skipped, `attachment:${kind || 'unknown'}`)
    } else if (r.type === 'system') {
      const sub = String(r.subtype ?? '')
      if (sub === 'compact_boundary') count('compaction')
      else if (/hook/.test(sub)) count('hookRow')
      else bump(skipped, `system:${sub || 'unknown'}`)
    } else if (r.type === 'user') {
      const content = r.message?.content
      if (r.isCompactSummary === true) { bump(skipped, 'user:compactSummary'); continue }
      const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
      const results = blocks.filter(b => b?.type === 'tool_result')
      for (let i = 0; i < results.length; i++) count('toolResult')
      if (r.isMeta === true || !blocks.some(b => b?.type !== 'tool_result')) continue
      const text = blocks.filter(b => b?.type === 'text').map(b => String(b.text ?? '')).join('')
      const engine = results.length ? 'user:textBesideToolResult' : blocks.every(b => b?.type === 'text') ? engineText(text) : undefined
      if (engine) { bump(skipped, engine); run = 0; continue }
      open(++prompts)
      count('userPrompt')
    } else if (r.type === 'assistant') {
      const blocks = Array.isArray(r.message?.content) ? r.message.content : []
      for (const b of blocks) {
        if (b?.type === 'tool_use') {
          count('toolUse')
          if (++run === 2) count('toolGroup')
          continue
        }
        if (b?.type === 'text' && !String(b.text ?? '').trim()) continue
        const server = b?.type === 'server_tool_use' || /_tool_result$/.test(String(b?.type ?? ''))
        const narration = b?.type === 'thinking' && !!String(b.thinking ?? '').trim() && isNarration(b)
        const keeps = server || b?.type === 'redacted_thinking' || (b?.type === 'thinking' && !narration)
        if (!keeps) run = 0
        if (b?.type === 'text') count('text')
        else if (narration) count('narration')
        else if (b?.type === 'thinking') count(thinkingKey(r))
        else if (b?.type === 'server_tool_use') count('serverToolUse')
        else if (server) count('serverToolResult')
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
  const prompted = result.turns.filter(t => t.turn > 0).length
  const out = [
    `${result.lines} lines, ${result.bad} unreadable, ${prompted} turns${prompted < result.turns.length ? ' plus turn 0' : ''}`,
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
  const unknown = args.find(a => a.startsWith('--') && a !== '--json')
  if (unknown) console.error(`unknown flag ${unknown}`)
  if (!file || unknown) {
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
