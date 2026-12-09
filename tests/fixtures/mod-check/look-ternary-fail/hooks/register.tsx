import type { Register } from 'claude-code'

// The caps check (rule 9) flags a label in capitals, also when it is a string literal inside a ${...} interpolation.
export const register: Register = on => {
  on('session.start', async $ => { const ok = true; await $.ui.toast(`${ok ? 'DONE' : 'FAILED'}`) })
}
