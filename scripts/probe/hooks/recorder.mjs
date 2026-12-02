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

const empty = () => ({ format: FORMAT, events: {}, renders: {}, dropped: 0, bytes: 0 })

/**
 * The record the probe keeps. `events` maps an event name to `{ n, shapes, other }`; `renders` maps a component to
 * `{ n, ids, props, other, surfaces }`. A new name or shape that would pass a bound is counted in `dropped`.
 */
export function createRecorder(limits = LIMITS, saved) {
  const state = saved && saved.format === FORMAT ? JSON.parse(JSON.stringify(saved)) : empty()
  state.dropped ||= 0
  state.bytes ||= JSON.stringify(state).length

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
    if (table[name]) return table[name]
    if (Object.keys(table).length >= limits.names) {
      state.dropped += 1
      return undefined
    }
    if (!room(name.length + 60)) return undefined
    table[name] = fresh()
    return table[name]
  }
  const count = (entry, field, shape) => {
    const counts = entry[field]
    if (counts[shape] !== undefined) counts[shape] += 1
    else if (Object.keys(counts).length < limits.shapesPerName && room(shape.length + 12)) counts[shape] = 1
    else entry.other += 1
  }

  return {
    recordEvent(name, e) {
      const entry = entryFor(state.events, name, () => ({ n: 0, shapes: {}, other: 0 }))
      if (!entry) return
      entry.n += 1
      count(entry, 'shapes', shapeOf(e, limits))
    },
    recordRender(component, requestId, props, surface) {
      const entry = entryFor(state.renders, component, () => ({ n: 0, ids: [], props: {}, other: 0, surfaces: {} }))
      if (!entry) return
      entry.n += 1
      const id = clip(String(requestId), limits.idLength)
      if (entry.ids.length < limits.ids && !entry.ids.includes(id) && room(id.length + 4)) entry.ids.push(id)
      if (typeof surface === 'string') {
        const name = clip(surface, 20)
        if (entry.surfaces[name] !== undefined) entry.surfaces[name] += 1
        else if (room(name.length + 8)) entry.surfaces[name] = 1
      }
      count(entry, 'props', shapeOf(props, limits))
    },
    /** The record as plain JSON data, ready for `$.store.set`. */
    toJSON: () => JSON.parse(JSON.stringify(state)),
  }
}
