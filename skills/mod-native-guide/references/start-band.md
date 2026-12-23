# Start here: a band

Everything a standard `AbovePrompt` band needs, taken from the recipes, rules and measurements it cites. Open another page only where a line here sends you. The hook API and its types are in the bundled `plugin-authoring` skill; when they disagree with this page, the installed types win.

## What the host draws

- **One row per plugin**, stacked with the other mods' rows; your hook is asked once for your plugin. A hook with nothing to show returns `next(e)`, and so does one asked while `e.props.hasSurvey` is true (desktop-sites.md, AbovePrompt).
- The row is a card the host draws: 48 px tall with one line, 12 px of padding at the sides, 14 px radius, the alpha-1 fill (light `#f3f3f3`, dark `#252525`; HARNESS 19.39161.7). Past 15 lines or half the window it scrolls. Draw no card, border or background of your own.
- Every Button there is 28 px tall, a `plain` one too; band text stays at the default `body` size (recipe 16).
- `dimColor` draws the secondary ink there, as elsewhere (HARNESS, OBS 5.11492): use it for labels and values (defaults table in recipes.md).
- `bodyColumns` is not the band's real width on Desktop (OBS), so do not cut words by it there: let the one that can be long shrink to an ellipsis, as the skeleton does. That fits a name with its detail and an action. A band with more in it (a meter, chips) is one wrapping row (recipe 16).
- Hover cards are lifted into native popovers: write plain `Text` in them (rule 7).
- A row of text then only Buttons, as direct children, is reshaped into the host's notice layout (copy left, actions right). Buttons in their own Box draw as written. A status ribbon uses its own Box (desktop-sites.md, Native notice layout).

## Skeleton (HARNESS 19.39161.7)

```tsx
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const info = atom({ plugin: 'my-band', key: 'info' } as const, null as Info | null, { shape: 'info-1' })   // bump the shape when fields change

async function load($: EngineInterface) {   // here, never inside `register`: the engine refuses to load a mod that hands `$` to a function declared there
  const next = await readInfo($)
  await update($, info, () => next)
}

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
      <Box flexDirection="row" paddingX={1} columnGap={1} alignItems="center">
        <Box key="name" flexShrink={1} minWidth={0}><Text weight="medium" wrap="truncate-end">{x.name}</Text></Box>
        <Box key="detail" flexShrink={0}><Text dimColor tabular>{x.detail}</Text></Box>
        <Box key="actions" flexDirection="row" flexGrow={1} justifyContent="flex-end" columnGap={1}>
          <Button key="a-refresh" variant="secondary" label="Refresh" onPress={() => load($)} />
        </Box>
      </Box>
    )
  })
}
```

`readInfo` is yours, declared beside `load`. Export your `Info` type from `types/index.d.ts` and declare the atom beside it: `declare module 'claude-code' { interface PluginState { 'my-band': { info: Shaped<Info | null> } } }`. Leave out the actions Box when the band has no action. For its test, start from `examples/pane.test.tsx` of the bundled `plugin-authoring` skill and mount `component: 'AbovePrompt'` with no `requestId`. Filled in that way, this skeleton passes `mod-check` and draws with no diagnostic, a long name included (Claude Code 2.1.354, Desktop 19.39161.7).

## Rules that decide a band's review

- One line of facts: the main word plain or `medium`, the rest `dimColor`, numbers `tabular` (rules 9, 10).
- Color a word only for a state that is `success`, `warning` or `error`, and pair it with the word (recipe 16, rule 1). No accent ink for data, no hex.
- Buttons in their own Box with `columnGap` (rule 3), each with a `variant` (rule 5).
- A level is a thin round Box track with a fill child, never glyphs (recipe 1); a task moving toward done is `Progress` (rule 6).
- A tooltip is a hover card (rule 7, recipe 4); one that cannot be pressed says what it shows.
- Sentence case and "…" (rule 9); keys on every sibling, no fragment (rule 17); state in `$.state` atoms (rule 18); a band that shows time redraws on a clock (`$.clock.every`).
- Do not repeat what Desktop already shows beside the composer (rule 14): look the topic up in native-components.md, "What Desktop already shows, by topic".

The full list: builds-and-rules.md, "Rules that decide most reviews".

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors, look and types in one call. Do not run them again by hand.
2. `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --crop --shots <dir>` draws the band, and every other place the mod draws in. Look at `<dir>/preview.png` (light beside dark), fix what is wrong, and draw it again.
