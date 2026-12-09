import type { Register } from 'claude-code'

// The glyph check (rule 6) flags a meter drawn with block glyphs, also when the glyphs sit inside a ${...} interpolation.
export const register: Register = on => {
  on('session.start', async $ => { await $.ui.status(`${'▰'.repeat(3)} used`) })
}
