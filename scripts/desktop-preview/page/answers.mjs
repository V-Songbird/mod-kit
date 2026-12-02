// What a transcript row shows when Desktop's answer store holds no answer for it. An answer reaches the store as null
// when the hook gives none within the 5 s timer, when the CLI refuses the ask, when it holds no tree, and when the wire
// validator refuses the tree (CODE 18.19841, chunk c5539b346: `Pt` returns null, and the ask reads a refused reply as
// null). The store keeps such a row unanswered while its component is hooked, and otherwise counts the component toward
// unhooked (`xi` and `ci`, same chunk).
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
export const unanswered = (row, why) => ({ ...row, props: row.ownProps ?? row.props, answered: false, hooked: false, unanswered: why })

/**
 * Each row's state once every answer is in: an asked row with `answered` false becomes `withheld` when an earlier
 * answered row of its component said `hooked`, else `native`. Other rows are returned as given; no row is changed.
 */
export function settleRows(rows) {
  const hooked = new Map()
  return rows.map((row) => {
    if (!row.component) return row
    if (row.answered !== false) { hooked.set(row.component, row.hooked === true); return row }
    return { ...row, state: WITHHOLDS.has(row.component) && hooked.get(row.component) === true ? 'withheld' : 'native' }
  })
}
