import type { Register } from 'claude-code'

// The caps check (rule 9) still flags a drawn label in capitals, also beside an interpolation; these are the module's only violations.
export const register: Register = on => {
  on('session.start', async $ => { const n = 40; await $.ui.toast(`OPEN ${n} files`) })
  on('ui.render', { component: 'Panel' }, async ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>OPEN</Text>
  })
}
