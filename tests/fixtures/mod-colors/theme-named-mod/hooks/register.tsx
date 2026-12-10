import type { Register } from 'claude-code'

// A theme file that also paints a prop by name: its raw literals may reach the band, so they stay violations.
const RED = '#ff0000'

export const register: Register = on => {
  on('session.start', $ => { $.theme.set({ glass: { tint: '#f4f7f6', opacity: 0.4 } }) })
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text, Svg } = $.ui.resolve(e)
    return <Text color={RED}>painted by name<Svg alt="fade" svg={'<stop stop-color="#000"/>'} /></Text>
  })
}
