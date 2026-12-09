import type { Register } from 'claude-code'

// The gap and wrap checks (rule 3): two Buttons side by side in a row Box that declares no gap sit flush against each other.
export const register: Register = on => {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Box key="band" flexDirection="row" gap={1}>
          <Text>Keep this for later?</Text>
          <Box key="actions" flexDirection="row" alignItems="center">
            <Button key="no" plain dimColor label="Not now" onPress={() => undefined} />
            <Button key="yes" label="Keep" onPress={() => undefined} />
          </Box>
        </Box>
        {await next(e)}
      </Box>
    )
  })
}
