import type { Register } from 'claude-code'

// One violation per look check. Each line names the check and the rule of builds-and-rules.md it breaks.
const EN = { usage: 'USAGE', meter: '▰▰▱▱' }                            // caps (9), glyph (6)

export const register: Register = on => {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e) => {        // next (sites): never calls next
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const when = new Date(0).toLocaleDateString()                        // locale (15)
    return (
      <>                                                                  {/* fragment (17) */}
        <Box height={0.3}>                                                {/* size (2) */}
          <Text>{EN.usage} {EN.meter} {when}</Text>
          {'Svg' in ui && <ui.Svg source="<svg/>" alt="" width={4096} height={1} />} {/* alt (17) */}
        </Box>
        <Button key="x" onPress={() => {}}><Box><Text>Open</Text></Box></Button> {/* child (4) */}
      </>
    )
  })
  on('ui.render', { component: 'SessionMode' }, async ($, e) => {        // next (sites)
    const { Button } = $.ui.resolve(e)
    return <Button key="fail-toggle" plain onPress={() => {}}>Open panel</Button>
  })
  on('session.start', async $ => { await $.ui.open({ id: 'fail', title: 'Contexto' }) }) // title (14)
}
