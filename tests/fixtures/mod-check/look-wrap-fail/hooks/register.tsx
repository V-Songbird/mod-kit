import type { Register } from 'claude-code'

// The gap and wrap checks (rule 3): a row that wraps and declares no rowGap puts the wrapped line flush under the first.
export const register: Register = on => {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Box key="band" flexDirection="row" flexWrap="wrap" justifyContent="space-between" columnGap={2}>
          <Text>A line of copy long enough to fill the band, so the action moves under it.</Text>
          <Button key="yes" label="Keep" onPress={() => undefined} />
        </Box>
        {await next(e)}
      </Box>
    )
  })
}
