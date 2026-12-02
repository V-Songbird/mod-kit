// The shape recorder of the probe mod: keys and value types, never values, kept inside fixed bounds.
// Plain ES module with no engine call, so the probe's hooks module and the reader and tests share it.

export const FORMAT = 'mod-kit-probe/1'

export const LIMITS = Object.freeze({
  depth: 4, // nesting shown before `{…}`
  keys: 30, // keys named per object
  keyLength: 40,
  sample: 5, // array elements looked at
  shapeLength: 600, // characters of one shape
  shapesPerName: 12, // distinct shapes kept per event or component
  ids: 6, // distinct request ids kept per component
  idLength: 64,
  names: 300, // event names and components kept
  nameLength: 80,
  bytes: 200000, // the whole record, as JSON text
})

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** The shape of a value as one line: `{a:string,b:[number]x3}`. Never contains a value. */
export function shapeOf(value, limits = LIMITS, depth = limits.depth) {
  return clip(describe(value, limits, depth), limits.shapeLength)
}

function describe(value, limits, depth) {
  if (value === null) return 'null'
  const type = typeof value
  if (type !== 'object') return type
  try {
    if (Array.isArray(value)) {
      if (value.length === 0) return '[]'
      if (depth <= 0) return `[…]x${value.length}`
      const seen = []
      for (const item of value.slice(0, limits.sample)) {
        const one = describe(item, limits, depth - 1)
        if (!seen.includes(one)) seen.push(one)
      }
      const more = seen.length > 3 ? '|…' : ''
      return `[${seen.slice(0, 3).join('|')}${more}]x${value.length}`
    }
    const keys = Object.keys(value).sort()
    if (keys.length === 0) return '{}'
    if (depth <= 0) return '{…}'
    const parts = keys.slice(0, limits.keys).map(key => {
      let inner
      try {
        inner = describe(value[key], limits, depth - 1)
      } catch {
        inner = '?'
      }
      return `${clip(key, limits.keyLength)}:${inner}`
    })
    if (keys.length > limits.keys) parts.push(`…+${keys.length - limits.keys}`)
    return `{${parts.join(',')}}`
  } catch {
    return '?'
  }
}

// Null-prototype tables, so a name such as `__proto__` or `constructor` is a plain entry.
const table = () => Object.create(null)
const empty = () => ({ format: FORMAT, events: table(), renders: table(), dropped: 0, bytes: 0 })

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isCount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0

/** A saved `{ key: count }` object as a table, or undefined when it is not one. */
function countsOf(value) {
  if (!isObject(value)) return undefined
  const counts = table()
  for (const [key, n] of Object.entries(value)) {
    if (!isCount(n)) return undefined
    counts[key] = n
  }
  return counts
}

/** The record to resume from a saved value: its well-formed entries only, its size recounted. */
function restore(saved) {
  const state = empty()
  if (!isObject(saved) || saved.format !== FORMAT) return state
  for (const [name, entry] of Object.entries(isObject(saved.events) ? saved.events : {})) {
    const shapes = isObject(entry) && isCount(entry.n) && isCount(entry.other) && countsOf(entry.shapes)
    if (shapes) state.events[name] = { n: entry.n, shapes, other: entry.other }
  }
  for (const [name, entry] of Object.entries(isObject(saved.renders) ? saved.renders : {})) {
    if (!isObject(entry) || !isCount(entry.n) || !isCount(entry.other)) continue
    if (!Array.isArray(entry.ids) || !entry.ids.every(id => typeof id === 'string')) continue
    const props = countsOf(entry.props)
    const surfaces = countsOf(entry.surfaces)
    if (props && surfaces) state.renders[name] = { n: entry.n, ids: [...entry.ids], props, other: entry.other, surfaces }
  }
  if (isCount(saved.dropped)) state.dropped = saved.dropped
  state.bytes = JSON.stringify(state).length
  return state
}

/**
 * The record the probe keeps. `events` maps an event name to `{ n, shapes, other }`; `renders` maps a component to
 * `{ n, ids, props, other, surfaces }`. A new name or shape that would pass a bound is counted in `dropped`.
 * `recordEvent` and `recordRender` return true when the call added a name, shape, id or surface.
 */
export function createRecorder(limits = LIMITS, saved) {
  const state = restore(saved)

  const room = cost => {
    if (state.bytes + cost > limits.bytes) {
      state.dropped += 1
      return false
    }
    state.bytes += cost
    return true
  }
  const entryFor = (table, rawName, fresh) => {
    const name = clip(String(rawName), limits.nameLength)
    if (table[name]) return { entry: table[name], isNew: false }
    if (Object.keys(table).length >= limits.names) {
      state.dropped += 1
      return {}
    }
    if (!room(name.length + 60)) return {}
    table[name] = fresh()
    return { entry: table[name], isNew: true }
  }
  // Counts a shape; true when it is a new one.
  const count = (entry, field, shape) => {
    const counts = entry[field]
    if (counts[shape] !== undefined) counts[shape] += 1
    else if (Object.keys(counts).length < limits.shapesPerName && room(shape.length + 12)) {
      counts[shape] = 1
      return true
    } else entry.other += 1
    return false
  }

  return {
    recordEvent(name, e) {
      const { entry, isNew } = entryFor(state.events, name, () => ({ n: 0, shapes: table(), other: 0 }))
      if (!entry) return false
      entry.n += 1
      return count(entry, 'shapes', shapeOf(e, limits)) || isNew
    },
    recordRender(component, requestId, props, surface) {
      const { entry, isNew } = entryFor(state.renders, component, () => ({ n: 0, ids: [], props: table(), other: 0, surfaces: table() }))
      if (!entry) return false
      let isChanged = isNew
      entry.n += 1
      const id = clip(String(requestId), limits.idLength)
      if (entry.ids.length < limits.ids && !entry.ids.includes(id) && room(id.length + 4)) {
        entry.ids.push(id)
        isChanged = true
      }
      if (typeof surface === 'string') {
        const name = clip(surface, 20)
        if (entry.surfaces[name] !== undefined) entry.surfaces[name] += 1
        else if (room(name.length + 8)) {
          entry.surfaces[name] = 1
          isChanged = true
        }
      }
      return count(entry, 'props', shapeOf(props, limits)) || isChanged
    },
    /** The record as plain JSON data, ready for `$.store.set`. */
    toJSON: () => JSON.parse(JSON.stringify(state)),
  }
}

/** The probe's plugin name: a dispatch whose `next.origin.plugin` is this one was caused by the probe's own hooks. */
export const SELF = 'mod-kit-probe'
/** Records heard since the last save that trigger a save of their own; a new name, shape, id or surface saves at once. */
export const FLUSH_EVERY = 25

/**
 * The probe's hooks without the engine: `store` is `{ get, set }` over the plugin's `$.store` key. `hear` and `draw`
 * record and save in the background and always resolve, never reject, so a hook may drop the promise and answer
 * `next(e)` at once; they return it so a test can await the record and the save it started.
 */
export function createProbe(limits = LIMITS, flushEvery = FLUSH_EVERY) {
  let ready
  let unsaved = 0
  let isSaving = false
  let isDirty = false

  // One load shared by concurrent first calls, so none replaces another's recorder; a failed load is retried.
  const load = store =>
    (ready ??= store.get().then(
      saved => createRecorder(limits, saved),
      error => {
        ready = undefined
        throw error
      },
    ))

  // A save asked for while one runs marks the record dirty, and the running save writes the latest record again.
  const save = async (store, recorder) => {
    if (isSaving) {
      isDirty = true
      return
    }
    isSaving = true
    try {
      do {
        isDirty = false
        unsaved = 0
        await store.set(recorder.toJSON())
      } while (isDirty)
    } finally {
      isSaving = false
    }
  }

  const take = async (store, record) => {
    try {
      const recorder = await load(store)
      unsaved += 1
      if (record(recorder) || unsaved >= flushEvery) await save(store, recorder)
    } catch {
      // Recording must not change the session; a failed load or a full store loses this write only.
    }
  }

  return {
    // ui.render is heard by `draw`, with its component; the dispatches the probe's own hooks caused are skipped.
    hear: (name, e, from, store) =>
      name === 'ui.render' || from === SELF ? Promise.resolve() : take(store, recorder => recorder.recordEvent(name, e)),
    draw: (e, store) => take(store, recorder => recorder.recordRender(e.component, e.requestId, e.props, e.surface)),
  }
}
