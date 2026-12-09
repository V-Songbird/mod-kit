import type { Register } from 'claude-code'

// The gap and wrap checks (rule 3), the shapes that pass: a row of Buttons with a gap; a wrapping row with a rowGap; one Button of
// two in a ternary, which draws one; Buttons stacked in a column; Buttons each in a Box of its own under a
// row that has a gap; a `>` inside an attribute, which does not end the tag.
export const register: Register = on => {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const isOn = e.props.bodyColumns > 40
    return (
      <Box flexDirection="column">
        <Box key="band" flexDirection="row" flexWrap="wrap" justifyContent="space-between" columnGap={2} rowGap="sm">
          <Text>Keep this for later?</Text>
          <Box key="actions" flexDirection="row" alignItems="center" gap={1}>
            <Button key="no" plain dimColor label="Not now" onPress={() => undefined} />
            <Button key="yes" label="Keep" onPress={() => (isOn ? undefined : undefined)} />
          </Box>
        </Box>
        <Box key="switch" flexDirection="row">
          {isOn
            ? <Button key="off" plain dimColor label="Turn off" onPress={() => undefined} />
            : <Button key="on" plain label="Turn on" onPress={() => undefined} />}
        </Box>
        <Box key="stack" flexDirection="column">
          <Button key="first" plain label="First" onPress={() => undefined} />
          <Button key="second" plain label="Second" onPress={() => undefined} />
        </Box>
        <Box key="cells" flexDirection="row" columnGap={1}>
          <Box key="left"><Button key="a" plain label="One" onPress={() => undefined} /></Box>
          <Box key="right"><Button key="b" plain label="Two" onPress={() => undefined} /></Box>
        </Box>
        {await next(e)}
      </Box>
    )
  })
}
