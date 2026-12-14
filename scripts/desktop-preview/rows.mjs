// The rows of --site transcript, in order: a rows file, or rows built from a session JSONL with the rules of
// ../transcript-rows.mjs. An `ask` row is sent to the mod's ui.render hooks; a `native` row is a kind Desktop never asks
// a mod for (CODE 18.19841, skills/mod-native-guide/references/mounts-and-transcript.md section 2a), so it always draws
// natively. No browser, no DOM.
import { NON_MESSAGE, isQueuedPrompt } from '../transcript-rows.mjs'

/** The transcript components the preview asks, one ui.render each. */
export const ROW_COMPONENTS = ['UserMessage', 'AssistantMessage', 'ToolUse', 'ToolResult', 'ToolGroup']
/** The row kinds Desktop 18.19841 draws without asking a mod: a narration, a hook notice, a compaction line, a send still queued. */
export const NATIVE_ONLY = ['narration', 'hookNotice', 'compaction', 'queued']

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * --rows: `[...]` or `{ "rows": [...] }`. Each row is `{ component, requestId?, props }` with a component of
 * ROW_COMPONENTS, or `{ native, text? }` with a kind of NATIVE_ONLY. A row without a requestId takes `row-<index>`;
 * one requestId serves one row per component, as a ToolUse and its ToolResult share the call's id.
 */
export function readRows(text) {
  let data
  try { data = JSON.parse(text) } catch (e) { throw new Error(`--rows: the file is not JSON: ${e.message}`) }
  const list = Array.isArray(data) ? data : data?.rows
  if (!Array.isArray(list) || !list.length) throw new Error('--rows takes a non-empty list of rows, or { "rows": [...] }')
  const seen = new Set()
  return list.map((r, n) => {
    const at = `--rows: row ${n}`
    if (!isObject(r)) throw new Error(`${at} is not an object`)
    const requestId = r.requestId ?? `row-${n}`
    if (typeof requestId !== 'string' || !requestId) throw new Error(`${at}: requestId must be a non-empty string`)
    if ('native' in r && 'component' in r) throw new Error(`${at}: a row names a component or a native kind, not both`)
    const own = `${r.component ?? r.native}\n${requestId}`
    if (seen.has(own)) throw new Error(`${at}: requestId ${requestId} is used twice for ${r.component ?? r.native}`)
    seen.add(own)
    if ('native' in r) {
      if (!NATIVE_ONLY.includes(r.native)) throw new Error(`${at}: native must be one of ${NATIVE_ONLY.join(', ')}, not ${r.native}`)
      return { n, kind: 'native', native: r.native, requestId, text: typeof r.text === 'string' ? r.text : '' }
    }
    if (!ROW_COMPONENTS.includes(r.component)) throw new Error(`${at}: component must be one of ${ROW_COMPONENTS.join(', ')}, or the row must name a native kind, not ${r.component}`)
    if (!isObject(r.props)) throw new Error(`${at}: props must be an object`)
    if (r.component === 'ToolGroup' && !(Array.isArray(r.props.calls) && r.props.calls.every(isObject))) throw new Error(`${at}: a ToolGroup's props.calls must be a list of objects, one per call`)
    return { n, kind: 'ask', component: r.component, requestId, props: r.props }
  })
}

/** --last: a whole number of rows from 1 to 500. */
export function parseLast(text) {
  const n = /^\d+$/.test(String(text ?? '').trim()) ? Number(text) : NaN
  if (!(n >= 1 && n <= 500)) throw new Error(`--last takes a whole number of rows from 1 to 500, such as 30; not ${text}`)
  return n
}

const blockText = (content) => typeof content === 'string' ? content : Array.isArray(content) ? content.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('') : ''

/** Last length-delimited protobuf field `field`; throws on malformed varint/length (matches transcript-rows.mjs). */
const protoField = (buf, field) => {
  let at = 0, found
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
    const key = varint(), wire = key & 7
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

/** Whether a thinking block is a narration: signature protobuf field 2.1.8 === "narration" (CODE 18.19841 c7beb2bf5). */
const isNarration = (b) => {
  if (typeof b.signature !== 'string' || !b.signature) return false
  try {
    const outer = protoField(Buffer.from(atob(b.signature), 'latin1'), 2)
    const inner = outer && protoField(outer, 1)
    const kind = inner && protoField(inner, 8)
    return kind !== undefined && kind.toString('utf8') === 'narration'
  } catch { return false }
}

/**
 * --from-jsonl: the rows of a session transcript, in order, the last `last` of them. Each record is classified by
 * transcript-rows.mjs's inventory(), so a prompt, an engine-written user record, a narration and a tool run follow the
 * same rules as its counts. A prompt asks UserMessage; text asks AssistantMessage, with isFirstOfReply on the first
 * after each prompt; each tool call asks ToolUse, with its output and error from its tool_result (the record's
 * toolUseResult when it holds one result); a lone finished call also asks ToolResult; a run of two or more calls asks
 * one ToolGroup after the run. A queued command in a saved transcript was delivered, so it asks UserMessage like a prompt
 * when its text is one, as mounts-and-transcript.md section 2a gives a delivered queued send; whether Desktop rebuilds a
 * user item from that attachment, and with which origin, is UNVERIFIED. Narrations, hook rows, compactions and queued
 * commands whose text is no prompt are native rows. A hook row after one tool call or more, with nothing between that
 * ends the run, is no row and does not count toward `last`, though transcript-rows.mjs's inventory counts it as
 * `hookRow`: Desktop's roll-up table rolls a `hook_notice` item without a warning or recap into the `tools` item before
 * it, which holds one call or more (CODE 18.19841 chunk c5da7eb42). That a saved hook record becomes such an item is
 * UNVERIFIED, as that chunk builds them from other records, and a notice with a warning or a recap stands alone there,
 * which a saved record does not tell apart (UNVERIFIED). Text and prompt rows take `<record uuid>-<block index>` as
 * requestId, tool rows the tool_use id, a group `group:<first id>`; Desktop's own item ids differ (UNVERIFIED).
 */
export function rowsFromJsonl(text, { last = Infinity } = {}) {
  const rows = []
  const calls = new Map() // tool_use id -> its ToolUse row
  const groups = [] // runs of two or more ToolUse rows, each with the row index its ToolGroup follows
  const ids = new Set()
  const uniq = (id) => { let out = id, k = 1; while (ids.has(out)) out = `${id}#${++k}`; ids.add(out); return out }
  let run = [], firstOfReply = true
  const closeRun = () => {
    if (run.length >= 2) groups.push({ calls: run, after: rows.length })
    run = []
  }
  const native = (kind, id, body = '') => rows.push({ kind: 'native', native: kind, requestId: uniq(id), text: body })
  const prompt = (id, content) => {
    closeRun()
    firstOfReply = true
    rows.push({ kind: 'ask', component: 'UserMessage', requestId: uniq(id), props: { text: blockText(content), origin: { kind: 'composer' }, isExpanded: true } })
  }
  const lines = text.replace(/^﻿/, '').split('\n')
  for (let line = 0; line < lines.length; line++) {
    if (!lines[line].trim()) continue
    let r
    try { r = JSON.parse(lines[line]) } catch { continue }
    if (!r || typeof r !== 'object' || typeof r.type !== 'string' || NON_MESSAGE.has(r.type)) continue
    const key = typeof r.uuid === 'string' && r.uuid ? r.uuid : `line${line + 1}`
    if (r.type === 'attachment') {
      const kind = String(r.attachment?.type ?? '')
      if (kind === 'queued_command') {
        const queued = r.attachment?.prompt
        if (isQueuedPrompt(queued)) prompt(`${key}-0`, queued)
        else native('queued', `${key}-queued`, blockText(queued))
      } else if (kind.startsWith('hook_')) {
        if (run.length) continue
        native('hookNotice', `${key}-hook`, String(r.attachment?.hookName ?? r.attachment?.type ?? ''))
      }
    } else if (r.type === 'system') {
      const sub = String(r.subtype ?? '')
      if (sub === 'compact_boundary') native('compaction', `${key}-compaction`)
      else if (/hook/.test(sub)) {
        if (run.length) continue
        native('hookNotice', `${key}-hook`, String(r.attachment?.hookName ?? r.attachment?.type ?? r.subtype ?? ''))
      }
    } else if (r.type === 'user') {
      const content = r.message?.content
      const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
      const results = blocks.filter((b) => b?.type === 'tool_result')
      for (const b of results) {
        const call = calls.get(b.tool_use_id)
        if (!call) continue
        call.props.output = results.length === 1 && r.toolUseResult !== undefined ? r.toolUseResult : b.content
        call.props.isErrored = b.is_error === true
      }
      if (r.isCompactSummary === true || r.isMeta === true || !blocks.some((b) => b?.type !== 'tool_result')) continue
      if (results.length > 0) closeRun()
      else if (isQueuedPrompt(content)) prompt(`${key}-0`, content)
      else closeRun()
    } else if (r.type === 'assistant') {
      const blocks = Array.isArray(r.message?.content) ? r.message.content : []
      blocks.forEach((b, i) => {
        if (b?.type === 'tool_use') {
          const row = { kind: 'ask', component: 'ToolUse', requestId: uniq(typeof b.id === 'string' && b.id ? b.id : `${key}-${i}`), props: { tool_use_id: b.id ?? '', tool: String(b.name ?? ''), input: b.input ?? {}, isRunning: false, isErrored: false, isInterrupted: false } }
          rows.push(row)
          calls.set(b.id, row)
          run.push(row)
          return
        }
        if (b?.type === 'text') {
          if (!String(b.text ?? '').trim()) return
          closeRun()
          rows.push({ kind: 'ask', component: 'AssistantMessage', requestId: uniq(`${key}-${i}`), props: { text: String(b.text), isFirstOfReply: firstOfReply } })
          firstOfReply = false
          return
        }
        if (b?.type === 'thinking') {
          if (String(b.thinking ?? '').trim() && isNarration(b)) {
            closeRun()
            native('narration', `${key}-${i}`, String(b.thinking))
          }
          return
        }
        const server = b?.type === 'server_tool_use' || /_tool_result$/.test(String(b?.type ?? ''))
        if (!(server || b?.type === 'redacted_thinking')) closeRun()
      })
    }
  }
  closeRun()
  // Each lone finished call is followed by its ToolResult; each run by its ToolGroup, in the order the run ended.
  const grouped = new Set(groups.flatMap((g) => g.calls))
  const out = []
  let g = 0
  rows.forEach((row, i) => {
    for (; g < groups.length && groups[g].after === i; g++) out.push(groupRow(groups[g].calls, uniq))
    out.push(row)
    if (row.component === 'ToolUse' && !grouped.has(row) && row.props.output !== undefined) {
      const { tool_use_id, tool, output, isErrored } = row.props
      out.push({ kind: 'ask', component: 'ToolResult', requestId: row.requestId, props: { tool_use_id, tool, output, isErrored } })
    }
  })
  for (; g < groups.length; g++) out.push(groupRow(groups[g].calls, uniq))
  return out.slice(Math.max(0, out.length - last)).map((row, n) => ({ n, ...row }))
}

/** The ToolGroup ask after a run, with the 2.1.332 type's props; Desktop builds its own with isExpanded false (CODE 18.19841). */
const groupRow = (run, uniq) => ({
  kind: 'ask', component: 'ToolGroup', requestId: uniq(`group:${run[0].requestId}`),
  props: { calls: run.map(({ props: { tool_use_id, tool, input, isRunning, isErrored, isInterrupted, output } }) => ({ tool_use_id, tool, input, isRunning, isErrored, isInterrupted, ...(output !== undefined && { output }) })), isActive: false, isExpanded: false },
})
