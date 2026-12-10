# Start here: a band

Everything a standard `AbovePrompt` band needs, taken from the recipes, rules and measurements it cites. Open another page only where a line here sends you. The hook API and its types are in the bundled `plugin-authoring` skill; when they disagree with this page, the installed types win.

## What the host draws

- **One row per plugin**, stacked with the other mods' rows; your hook is asked once for your plugin. A hook with nothing to show returns `next(e)`, and so does one asked while `e.props.hasSurvey` is true (desktop-sites.md, AbovePrompt).
- The row is a card the host draws: 8 px padding, 10 px radius, the alpha-1 fill, at least 40 px tall (light `#f3f3f3`, dark `#252525`, OBS 5.11492). Draw no card, border or background of your own.
- Every Button there is 28 px tall, a `plain` one too; band text stays at the default `body` size (recipe 16).
- `dimColor` draws the secondary ink there, as elsewhere (HARNESS, OBS 5.11492): use it for labels and values (defaults table in recipes.md).
- `bodyColumns` is not the band's real width on Desktop (OBS): draw one wrapping row and let the surface wrap it.
- Hover cards are lifted into native popovers: write plain `Text` in them (rule 7).
- A row of text then only Buttons, as direct children, is reshaped into the host's notice layout (copy left, actions right). Buttons in their own Box draw as written. A status ribbon uses its own Box (desktop-sites.md, Native notice layout).

## Skeleton (recipe 16, OBS `usage-ribbon`)

```tsx
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const info = atom({ plugin: 'my-band', key: 'info' } as const, null as Info | null, { shape: 'info-1' })   // bump the shape when fields change

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    void load($)
    return r
  })
  on('turn.complete', async ($, e, next) => { const r = await next(e); void load($); return r })   // reload on the events that change the data (rule 19)

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const x = await read($, info)                     // a get subscribes the site: a later update redraws it (rule 18)
    if (x === null) return next(e)                   // nothing to show yet
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" flexWrap="wrap" paddingX={1} columnGap={1} rowGap="xs" alignItems="center">
        <Text key="name" weight="medium">{x.name}</Text>
        <Text key="detail" dimColor tabular>{x.detail}</Text>
        <Box key="actions" flexDirection="row" flexGrow={1} justifyContent="flex-end" columnGap={1}>
          <Button key="a-refresh" variant="secondary" label="Refresh" onPress={() => load($)} />
        </Box>
      </Box>
    )
  })
}
```

`load` writes `info` with `update`; the `Info` type and the reading are yours. Declare the atom in `types/index.d.ts`, as `plugin-authoring` shows: `declare module 'claude-code' { interface PluginState { 'my-band': { info: Shaped<Info | null> } } }`. Leave out the actions Box when the band has no action. This skeleton, filled in that way, passes `mod-check` (validate, colors, look, types) on Claude Code 2.1.341.

## Rules that decide a band's review

- One line of facts: the main word plain or `medium`, the rest `dimColor`, numbers `tabular` (rules 9, 10).
- Color a word only for a state that is `success`, `warning` or `error`, and pair it with the word (recipe 16, rule 1). No accent ink for data, no hex.
- Buttons in their own Box with `columnGap` (rule 3), each with a `variant` (rule 5).
- A meter is a thin round Box track with a fill child, never glyphs or `Progress` (rule 6, recipe 1).
- A tooltip is a hover card (rule 7, recipe 4); one that cannot be pressed says what it shows.
- Sentence case and "…" (rule 9); keys on every sibling, no fragment (rule 17); state in `$.state` atoms (rule 18); a band that shows time redraws on a clock (`$.clock.every`).
- Do not repeat what Desktop already shows beside the composer (rule 14): look the topic up in native-components.md, "What Desktop already shows, by topic".

The full list: builds-and-rules.md, "Rules that decide most reviews".

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors, look and types in one call. Do not run them again by hand.
2. `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --crop --shots <dir>` draws the band and prints `diagnostics <mode>: none` or the codes. Look at `<dir>/preview.png` (light and dark side by side) once.
