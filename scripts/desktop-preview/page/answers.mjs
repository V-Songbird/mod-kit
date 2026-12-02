// What a transcript row shows when Desktop's answer store holds no answer for it. An answer reaches the store as null
// when the hook gives none within the 5 s timer, when the CLI refuses the ask, when it holds no tree, and when the wire
// validator refuses the tree (CODE 18.19841, chunk c5539b346: `Pt` returns null, and the ask reads a refused reply as
// null). The store keeps such a row unanswered once an accepted answer has confirmed its component, and otherwise counts
// it: at the second one it sets the component not hooked (`ci`, same chunk: `e.guessed.add(o),si(e,t,{hooked:!1})`).
// An accepted answer that says not hooked does the same. From then on Desktop asks no row of that component (`xi`:
// `d===!1` returns null without asking), so each later row shows its native row. Desktop clears the mark when the mod
// invalidates a row of that component (`Ri` on `ui_render:invalidate`) and when its store drops the session's marks
// (`ki`, `Mi`, same chunk); the preview models neither, and the events that reach `ki` and `Mi` were not traced. The
// preview still asks those rows of the mod, and drops their answers.
// A message row (`withEngineMessageRow`, `cS` in chunk c2719cf1b: AssistantMessage, UserMessage, ToolResult) that mounts
// while the session is hooked for its component and has no answer is hidden, then shown after 5 s with "…" as its text;
// one that mounts while the component is not known to be hooked shows its native row. A ToolUse row (`Ow` and `xw`) and
// a ToolGroup footer (`Fw`) have no withheld state: the native row stays and nothing draws for the missing answer.
// Desktop sets a component hooked from each answer it accepts; the preview takes the rows as mounted in order, each after
// the answers of the rows before it (INF: a live session mounts rows as they arrive, and a reopened one mounts them all at
// once, before any answer, which leaves every unanswered row native).

/** The components whose unanswered row Desktop 18.19841 withholds; the others keep their native row. */
export const WITHHOLDS = new Set(['AssistantMessage', 'UserMessage', 'ToolResult'])

/**
 * A row whose answer Desktop drops, for the reason `why`: its store keeps no answer, so the row has its own props again,
 * not the ones the answer rewrote, and nothing in it says the session is hooked.
 */
export const unanswered = (row, why) => ({ ...row, props: row.ownProps ?? row.props, answered: false, hooked: false, drawnBy: [], unanswered: why })

/**
 * Each row's state once every answer is in, from the rows' answers as read (never from rows settled before): an asked
 * row with `answered` false becomes `withheld` when an earlier accepted answer of its component said `hooked`, else
 * `native`. Once Desktop would ask a component no more (two unanswered rows before any accepted answer, or an accepted
 * answer that says not hooked), each later row of it is unanswered and `native`, with the reason under `unanswered`.
 * Rows without a component are returned as given; no row is changed.
 */
export function settleRows(rows) {
  const store = new Map() // component -> { hooked, confirmed, misses, why }
  return rows.map((row) => {
    if (!row.component) return row
    const s = store.get(row.component) ?? { misses: 0 }
    store.set(row.component, s)
    if (s.why) return { ...unanswered(row, s.why), state: 'native' }
    if (row.answered !== false) {
      Object.assign(s, { confirmed: true, hooked: row.hooked === true })
      if (!s.hooked) s.why = 'not asked: an accepted answer said its component is not hooked'
      return row
    }
    const shown = { ...row, state: WITHHOLDS.has(row.component) && s.hooked === true ? 'withheld' : 'native' }
    if (!s.confirmed && ++s.misses === 2) s.why = 'not asked: two rows of its component had no answer before any answer was accepted'
    return shown
  })
}
