import type { Register } from 'claude-code'

// The caps check (rule 9) skips SCREAMING_SNAKE_CASE identifiers: MAX_LEAVES is code, not a drawn label.
// It reads drawn text only: the code of every interpolation is dropped and its string literals kept,
// so ${LIMIT}, ${a + MAX} and ${fmt({ a: x }) + MAX} pass because LIMIT and MAX are code, not drawn text.
// Code markers and acronyms (TODO, JSON) are written in capitals anywhere, so they are not a label in capitals.
const MAX_LEAVES = 40
const LIMIT = 40
const MAX = 2
const a = 1
const x = 1
const fmt = (o: { a: number }) => o.a
const EN = { more: (n: number) => `and ${n - MAX_LEAVES} more`, hint: `Shows up to ${MAX_LEAVES} files`, sum: `Total ${fmt({ a: x }) + MAX}`, plus: `Then ${a + MAX}` }

export const register: Register = on => {
  on('session.start', async $ => { await $.ui.toast(`Kept ${MAX_LEAVES} files`); await $.ui.toast(`Kept ${LIMIT} files`); await $.ui.status(EN.hint); await $.ui.toast('No TODO comments in the JSON files') })
}
