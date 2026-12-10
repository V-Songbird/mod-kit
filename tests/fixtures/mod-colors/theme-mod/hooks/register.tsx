import type { Register } from 'claude-code'
import { makeColors } from './make-colors.js'

// A theme: its palette and glass tint are raw by nature; a raw color painted into a band is still a violation.
const colors = makeColors({ light: { accent: '#3f7384' }, dark: { accent: 'rgb(110, 160, 180)' } })

export const register: Register = on => {
  on('session.start', $ => { $.theme.set({ colors, glass: { tint: '#f4f7f6', opacity: 0.4 } }) })
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text color="#ff0000">painted raw</Text>
  })
}
