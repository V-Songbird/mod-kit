/*@LAYOUT_INDEX
 * What a mod draws, what the preview saw of it and what it did not see, so a run never says "ok" for a place it never
 * looked at. Pure functions: no files, no processes, no browser.
 *   engineFailures   the hooks the engine skipped and the modules it did not load, read from its debug log
 *   modLog           what the mod itself wrote there
 *   modProcesses     the processes the mod started and waits for
 *   declaredPlaces   every place a mod hooks, read from `claude plugin validate --json`
 *   placeState       one ui_render answer: drawn, empty, passed or not hooked
 *   controlKeys      the controls a person can press in a drawn tree
 *   unseenPlaces     the hooked places no picture shows, each with the reason and the next step
 *   placeLine, loadingWords, nextSteps   what is printed of a place, and the exact calls that show the rest
 *   outcome                           whether the run passes, and why there is no picture when there is none
 *   placeName, placeFile, groupRows   how a place is named, saved and put on a picture
 */
import { styleInk } from './page/leaves.mjs'

/** The preview's site for each component it asks a mod for in a plain run. */
export const SITE_OF = { AbovePrompt: 'band', SessionMode: 'footer', Pane: 'pane', AssistantMessage: 'message', ToolUse: 'tool', BesidePrompt: 'beside' }
// The components of the engine's types (DOC 2.1.354) by what this preview can do with them.
const ROW_ONLY = ['UserMessage', 'ToolResult', 'ToolGroup']
const TERMINAL_ONLY = ['CodeBlock', 'ToolProgress', 'TurnDuration', 'InfoNotice', 'Welcome', 'StatusLine', 'Placeholder', 'Underlay']
export const THEME = ['Theme', 'Backdrop']
const OTHER = ['CommandOutput', 'Spinner', 'PromptHint', 'AbovePromptList', 'BesidePromptList', 'ContextMenu', 'Placed']
const KNOWN = [...Object.keys(SITE_OF), ...ROW_ONLY, ...TERMINAL_ONLY, ...THEME, ...OTHER]

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The failures the engine wrote for one plugin, in order, each { event, reason }: `load` for a module it did not load,
 * else the event whose hook it skipped. The engine answers a skipped hook as if the mod had passed the ask on, so this
 * log is the only place that tells the two apart (OBS 2.1.354). `dir` is the plugin folder the session ran, taken out
 * of the reason so a path reads from the mod's own folder.
 */
export function engineFailures(log, plugin, dir = '') {
  const line = new RegExp(`^\\S+ \\[ERROR\\] ${escapeRe(plugin)}: (?:hooks module did not load: (.*)|(\\S+) hook skipped: (.*))$`)
  const own = (reason) => {
    if (!dir) return reason
    const at = reason.split(`${dir}\\`).join('').split(`${dir}/`).join('')
    return at === reason ? reason : at.replace(/^[^\s:]+/, (file) => file.replaceAll('\\', '/'))
  }
  return String(log ?? '').split(/\r?\n/).flatMap((text) => {
    const m = line.exec(text)
    return m ? [m[1] !== undefined ? { event: 'load', reason: own(m[1]) } : { event: m[2], reason: own(m[3]) }] : []
  })
}

/** What the plugin itself wrote with `$.ui.log`, from the same log, each text once: a mod often says there why it drew nothing. */
export function modLog(log, plugin) {
  const line = new RegExp(`^\\S+ \\[\\w+\\] ("?)\\[${escapeRe(plugin)}\\] \\$\\.ui\\.log(?: \\(to debug\\))?: (.*)$`)
  return [...new Set(String(log ?? '').split(/\r?\n/).flatMap((text) => {
    const m = line.exec(text)
    if (!m) return []
    // The engine writes a text that holds a line break as one JSON string (OBS 2.1.354).
    if (m[1]) try { return [JSON.parse(`"${m[2]}`)] } catch {}
    return [m[2]]
  }))]
}

/**
 * The processes the plugin started with `$.process.run`, each { command, pid }, from the same log (OBS 2.1.354). That call
 * answers when its process ends, so while one runs the mod has more to draw. A `$.process.spawn` streams, and stays out.
 */
export function modProcesses(log, plugin) {
  const line = new RegExp(`^\\S+ \\[\\w+\\] \\$\\.process\\.run \\(${escapeRe(plugin)}\\): (.+?) with \\d+ args? in .* \\(pid (\\d+)\\)$`)
  return String(log ?? '').split(/\r?\n/).flatMap((text) => { const m = line.exec(text); return m ? [{ command: m[1], pid: Number(m[2]) }] : [] })
}

/** The same failure once, however many times the session met it. */
export const uniqueFailures = (failures) => [...new Map(failures.map((f) => [`${f.event}\n${f.reason}`, f])).values()]

/**
 * The places a mod hooks with ui.render, from the JSON report of `claude plugin validate`: one { component, id } each,
 * `id` a pane's fixed requestId or null. A matcher over several components gives one entry for each, and one that names
 * none gives { component: null }. Null when the report lists no modules, as for a mod that does not load.
 */
export function declaredPlaces(report) {
  const modules = (report?.contents ?? []).flatMap((c) => c.modules ?? [])
  if (!modules.length) return null
  const names = (m) => {
    if (typeof m?.is === 'string') return [m.is]
    if (Array.isArray(m?.anyOf)) return m.anyOf.flatMap(names)
    if (typeof m?.regex === 'string') { try { const re = new RegExp(m.regex, m.flags ?? ''); return KNOWN.filter((k) => { re.lastIndex = 0; return re.test(k) }) } catch { return [] } }
    return []
  }
  const ids = (m) => (typeof m?.is === 'string' ? [m.is] : Array.isArray(m?.anyOf) ? m.anyOf.flatMap(ids) : [])
  const all = modules.flatMap((m) => m.hooks ?? []).filter((h) => h.pattern === 'ui.render').flatMap((h) => {
    const has = h.matcher?.has ?? {}, fixed = ids(has.requestId)
    const components = names(has.component)
    if (!components.length) return [{ component: null, id: null }]
    return components.flatMap((component) => (component === 'Pane' && fixed.length ? fixed : [null]).map((id) => ({ component, id })))
  })
  return [...new Map(all.map((p) => [`${p.component}\n${p.id}`, p])).values()]
}

const CONTAINERS = new Set(['Box', 'Text', 'fragment'])

/** Whether a tree leaves nothing to look at. A type this function does not know counts as something. */
export function isBlank(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return true
  if (typeof node !== 'object') return String(node).trim() === ''
  if (node.type === 'engine') return true
  if (CONTAINERS.has(node.type)) return !styleInk(node) && (node.children ?? []).every(isBlank)
  return false
}

/**
 * What one ui_render answer holds of this plugin's own: `drawn`; `empty`, a tree with nothing to see; `passed`, the ask
 * handed on to the engine, which a failed hook looks like too; or `not hooked`.
 */
export function placeState(answer, plugin) {
  if (!answer?.hooked || !answer.drawn_by?.includes(plugin)) return 'not hooked'
  if (answer.tree === null || answer.tree === undefined || answer.tree.type === 'engine') return 'passed'
  return isBlank(answer.tree) ? 'empty' : 'drawn'
}

/** The keys of the plugin's own Buttons in a tree, in the order drawn. */
export function controlKeys(tree, plugin) {
  if (!tree || typeof tree !== 'object') return []
  const own = tree.type === 'Button' && tree.press?.plugin === plugin && tree.props?.key ? [tree.props.key] : []
  return [...own, ...(Array.isArray(tree.children) ? tree.children.flatMap((c) => controlKeys(c, plugin)) : [])]
}

/**
 * The hooked places no picture of this run shows, each { component, id, reason }. `declared` comes from declaredPlaces
 * and `looked` holds the places the run asked for. A place it asked for is not listed here: its own line says what it saw.
 */
export function unseenPlaces(declared, looked) {
  const asked = (d) => looked.some((p) => p.component === d.component && (d.component !== 'Pane' || d.id === null || p.id === d.id))
  return (declared ?? []).filter((d) => !asked(d) && !(THEME.includes(d.component) && looked.some((p) => p.site === 'theme'))).map((d) => ({ ...d, reason: whyUnseen(d) }))
}

function whyUnseen({ component }) {
  if (component === null) return 'one of its hooks names no component, so the mod may draw in more places than these'
  if (component === 'Pane') return 'its hook names no fixed id and none was open; open it with --press <key>, or name it with --pane <id>'
  if (ROW_ONLY.includes(component)) return 'it draws on a row of the conversation, and this run has none'
  if (TERMINAL_ONLY.includes(component)) return 'only the terminal shows it, and this preview draws the desktop app; look at it in a terminal'
  if (THEME.includes(component)) return 'the mod set no theme in this session'
  return 'this preview cannot draw it; look at it in the app'
}

/**
 * How a run ends: whether it `failed`, whether there is nothing to put in a picture (`isBlank`), and the `line` that says
 * so. It passes only when no hook failed and it saw something: a picture, or, for a mod that draws nowhere, the plain
 * text of its status line or toast.
 */
export function outcome({ places = [], unseen = [], failures = null, declared = null }, { plugin, hasPicture, hasText = false, isRows = false }) {
  const hasFailure = Boolean(failures?.length)
  if (hasPicture) return { failed: hasFailure, isBlank: false, line: null }
  if (hasText && !hasFailure && !places.length && !unseen.length) return { failed: false, isBlank: true, line: null }
  const why = isRows ? 'drew none of these rows'
    : hasFailure ? 'failed before it drew anything'
    : declared && !declared.length ? "hooks no place that draws. Check it with mod-check and the mod's own test"
    : 'drew nothing in this session'
  return { failed: true, isBlank: true, line: `NOTHING TO LOOK AT, so no picture was saved: ${plugin} ${why}` }
}

/** A place in words: "band", "pane git", "theme". */
export const placeName = (p) => (p.id ? `${p.site} ${p.id}` : p.site)

/** The printed line of one place the run asked for: what it saw, or why there is nothing to see. */
export function placeLine(p) {
  const name = placeName(p)
  if (p.failure) return `FAILED ${name}: its hook ${p.failure.reason}. The app shows this place as if the mod were not there`
  if (p.site === 'theme') return p.state === 'drawn' ? `looked at theme: it sets ${p.sets.filter((s) => s !== 'sound').join(', ')}${p.sets.includes('sound') ? '; its sounds were not played, so listen to them in the app' : ''}` : 'nothing to see in theme: the mod set none in this session'
  if (p.state === 'drawn') return `looked at ${name}${p.opened === false ? ', as it draws before anything opens it' : p.title && p.title !== p.id ? ` ("${p.title}")` : ''}`
  if (p.state === 'not hooked') return `nothing to see in ${name}: the mod does not draw there`
  if (p.site === 'message' || p.site === 'tool') return `nothing to see in ${name}: the mod left the sample row as it was`
  return `nothing to see in ${name}: ${p.state === 'empty' ? 'the mod drew an empty tree this time' : 'its hook drew nothing this time'}`
}

/** The first short text of a tree that ends in an ellipsis, as "Scanning…" does while a mod loads its data, or null. A longer one is a cut name. */
export function loadingWords(node) {
  if (typeof node === 'string') return /^[^/\\]{2,24}(…|\.\.\.)$/.test(node.trim()) ? node.trim() : null
  if (!node || typeof node !== 'object') return null
  for (const c of Array.isArray(node.children) ? node.children : []) { const words = loadingWords(c); if (words) return words }
  return null
}

/** A word as it goes on a command line: in quotes when it holds anything a shell could split or change. */
const quoted = (word) => (/^[\w./:@+-]+$/.test(word) ? word : JSON.stringify(word))
const andList = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/**
 * What to run to see what this run did not, each step once and ready to add to the command. `test` is the mod's own test
 * file, the way to a state that a fresh session does not reach; `cwd` says whether the session had a project folder,
 * `settleMs` the longest the run would wait for a place that drew nothing, and `waitedMs` how long it did. `running` names
 * what the mod still ran at the end.
 */
export function nextSteps(places, unseen, { test = null, cwd = false, settleMs = 3000, waitedMs = settleMs, running = [] } = {}) {
  const unopened = places.filter((p) => p.opened === false && p.state === 'drawn')
  const blank = places.filter((p) => !p.failure && p.site !== 'theme' && ['empty', 'passed'].includes(p.state))
  const longer = settleMs < 60000 ? `add --settle ${Math.min(60000, Math.max(10000, Math.ceil(settleMs / 1000) * 10000))}` : null
  const loading = !running.length ? places.filter((p) => p.state === 'drawn').map((p) => [placeName(p), loadingWords(p.tree)]).find(([, words]) => words) : null
  const slow = blank.filter((p) => !['message', 'tool'].includes(p.site)).map(placeName)
  const rows = unseen.filter((u) => ROW_ONLY.includes(u.component)).map((u) => u.component)
  const closed = unopened.filter((p) => !p.openers?.length)
  const wants = [...(closed.length ? [`${andList(closed.map(placeName))} opened`] : []), ...(blank.length ? [`${andList(blank.map(placeName))} with content`] : []), ...rows]
  return [
    // Which button opens a pane is not known, and a press does what the mod wired to it: the choice is the reader's.
    ...unopened.filter((p) => p.openers?.length).map((p) => `to see ${placeName(p)} opened, press the button that opens it, if one does. A press does what the mod wired to it, and the mod drew: ${p.openers.map((k) => `--press ${quoted(k)}`).join(', ')}`),
    ...(blank.length && !cwd ? ['this session ran in an empty folder; if the mod reads the project, add --cwd <project folder>'] : []),
    ...(running.length ? [`the mod still ran ${andList(running)} when this run looked, so it may draw more; ${!settleMs ? 'leave --settle 0 out to wait for it' : longer ? `${longer} to wait longer` : 'the run waited the longest it can'}`] : []),
    ...(loading ? [`${loading[0]} still says "${loading[1]}" after ${Math.round(waitedMs / 100) / 10} s, so this may not be its finished drawing; ${longer ? `if the mod is still loading there, ${longer} to wait longer` : 'the run waited the longest it can'}`] : []),
    ...(slow.length && !running.length && longer ? [settleMs ? `${andList(slow)} had ${Math.round(waitedMs / 100) / 10} s to draw; if the mod takes longer to load its data, ${longer}` : `--settle 0 took the first answer; without it, ${andList(slow)} gets 3 s to load its data`] : []),
    ...(wants.length ? [`to see ${andList(wants)}, ${test ? `draw the mod's own test: --test ${quoted(test)}` : 'write a test that puts the mod in that state and draw it: --test <file>'}`] : []),
    ...(rows.length || blank.some((p) => ['message', 'tool'].includes(p.site)) ? ['to see the rows of a real session: --site transcript --from-jsonl <file>'] : []),
  ]
}

/** The base name of a place's pictures: `preview` for the first one, else `place-<site>-<id>`, never the same twice. */
export function placeFile(places, n) {
  const taken = new Set()
  for (let i = 0; ; i++) {
    const base = i ? `place-${placeName(places[i]).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60)}` : 'preview'
    let name = base
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${base}-${k}`
    if (i === n) return name
    taken.add(name.toLowerCase())
  }
}

/** Puts rows on pictures in order, starting a new picture when the next row would take one past `max` px. */
export function groupRows(heights, max) {
  const out = []
  let used = 0
  heights.forEach((h, i) => {
    if (!out.length || (used + h > max && out.at(-1).length)) { out.push([]); used = 0 }
    out.at(-1).push(i); used += h
  })
  return out
}
