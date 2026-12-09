import type { Register } from 'claude-code'

// The caps check (rule 9) reads drawn text only: the digit in ${pct.toFixed(1)} is code, so it does not excuse the label DONE.
export const register: Register = on => {
  on('session.start', async $ => { const pct = 42.5; await $.ui.toast(`DONE ${pct.toFixed(1)}`) })
}
