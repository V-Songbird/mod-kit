import type { Register } from 'claude-code'

// A mod that keeps every shape rule: guarded Svg with alt, Box siblings, plain footer word,
// composed band, sentence-case labels, tabular figures, locale given.
const EN = { usage: 'Usage', left: (n: number) => `${n}% left`, divider: 'divider', window: '7D' }

export const register: Register = on => {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const isTerminal = e.surface === 'terminal'
    const when = new Date(0).toLocaleDateString('en-US')
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" height={isTerminal ? 1 : 0.3}>
          <Text weight="semibold">{EN.usage}</Text>
          <Text dimColor tabular>{EN.left(42)} {EN.window} {when}</Text>
          {!isTerminal && 'Svg' in ui && <ui.Svg source="<svg/>" alt={EN.divider} width={4096} height={1} />}
        </Box>
        {await next(e)}
      </Box>
    )
  })
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const { Box, Button } = $.ui.resolve(e)
    const r = await next(e)
    return <Box flexDirection="row">{r}<Button key="pass-toggle" plain onPress={() => {}}>Roadmap</Button></Box>
  })
  on('session.start', async $ => { await $.ui.open({ id: 'pass', title: 'Roadmap' }) })
}
