# Start here: a footer chip, a status line or a toast

Everything a standard `SessionMode` chip, `$.ui.status` line and `$.ui.toast` need, taken from the recipes, rules and measurements they cite. Open another page only where a line here sends you. The hook API and its types are in the bundled `plugin-authoring` skill; when they disagree with this page, the installed types win.

## What the host draws

- **The chip.** `SessionMode` is asked once, with `e.props.modes`, the labels the footer shows (DOC 2.1.341). Your hook returns the engine's tree plus one Button. Buttons with a string `key` and `label` are pulled out and drawn as chips, the rest stays inline text (CODE 5.11492, desktop-sites.md, SessionMode); the recipe's form, the word as the Button's child, is drawn as a chip too (OBS `git-pane` on 5.11492, HARNESS 18.57950). The look check fails a `SessionMode` hook that never calls `next(`.
- The chip is a small inline pill: one line at most, 4 px radius, the neutral fill, a hover fill, no hotkey cue (CODE 5.11492). On screen the chip "Git" is 23 × 13 px, fill `#252525`, text `#a1a1a1` while off, 16 px before the model name (OBS 5.11492, dark). The strip is body text in the secondary ink, one line, at most 24ch: one short word fits.
- **The status line.** `$.ui.status(text)` pins one line per plugin under the prompt until the next call; `undefined` removes it (DOC 2.1.341). Desktop draws it as a footnote in the muted ink with your plugin's name before it in caption size, cuts each line at 32ch when several crowd, and puts the overflow behind a `+N` button titled "Plugin status lines" (CODE 5.11492, desktop-sites.md, Status lines).
- **The toast.** `$.ui.toast(text)` draws a native info toast, `<plugin>: <text>`, cut at 240 characters, on screen at least 6 s and at most 60 s whatever `timeoutMs` says; one live toast per plugin, so a new one replaces it, and only while the session is visible (CODE 5.11492 and 6.28899, desktop-sites.md, Toast). `$.ui.notify` answers `no-surface` in a Desktop session (CODE 4.4212): use the toast.
- `place: 'bar'` with a `key` and a `priority` puts a toast on the notification bar by the prompt, without the plugin's name (DOC 2.1.341). How Desktop draws it was never read or seen: UNVERIFIED.

## Skeleton (recipe 15, OBS `git-pane` and Foreman's Roadmap chip)

```tsx
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const PANE = 'my-chip'
const applies = atom({ plugin: 'my-chip', key: 'applies' } as const, false, { shape: 'applies-1' })
const isOpen = atom({ plugin: 'my-chip', key: 'isOpen' } as const, false, { shape: 'isOpen-1' })

async function open($: EngineInterface) {
  try {
    await $.ui.open({ id: PANE, title: 'Notes' })
    await update($, isOpen, () => true)
  } catch (err) {
    $.ui.toast(`Couldn’t open the notes (${String(err)}).`)   // the outcome lands nowhere else
  }
}

async function close($: EngineInterface) {
  await $.ui.close({ id: PANE })
  await update($, isOpen, () => false)
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    const n = await countNotes($)                     // null when the mod does not apply here
    await update($, applies, () => n !== null)
    $.ui.status(n ? `${n} ${n === 1 ? 'note' : 'notes'}` : undefined)   // a fact that outlives a turn; undefined clears it
    return r
  })

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const r = await next(e)
    if (!(await read($, applies))) return r           // no chip where the mod does not apply
    const { Box, Button } = $.ui.resolve(e)
    const up = await read($, isOpen)
    return (
      <Box flexDirection="row" gap={1}>
        {r}
        <Button key="notes-toggle" plain dimColor={!up} onPress={() => (up ? close($) : open($))}>Notes</Button>
      </Box>
    )
  })

  on('ui.close', async ($, e, next) => {
    const r = await next(e)
    if (e.id === PANE) await update($, isOpen, () => false)   // the person closed it with the host's X
    return r
  }).catch(($, e, next) => next(e))                   // a failed write never holds up the close
}
```

`countNotes` is yours, and so is the pane: draw it from [start-pane.md](start-pane.md). A chip that toggles a mode instead of a pane keeps the same shape, with the mode in the atom. Declare the atoms in `types/index.d.ts` with no `import` (the validator refuses one): `declare module 'claude-code' { interface PluginState { 'my-chip': { applies: Shaped<boolean>; isOpen: Shaped<boolean> } } }`. This skeleton, with a pane and the test below, passes `mod-check` (validate, test, colors, look, types) on Claude Code 2.1.341, and the Desktop preview draws the chip, and the pane after a press, with no diagnostic.

A test answers each engine call the mod makes; these shapes pass the kit and `tsc` on 2.1.341:

```tsx
import { expect, test } from 'claude-code/testing'

const CHIP = { plugin: 'my-chip', surface: 'desktop', component: 'SessionMode', requestId: 'mode', props: { modes: [] } } as const

test('the chip opens the pane, and a refused open says why', async ($, on) => {
  const toasts: string[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ deny: 'another plugin holds it' }))      // or ({ value: { isPlaced: true } })
  on('ui.toast', (_, e) => { toasts.push(e.text); return { value: undefined } })
  await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(CHIP)
  await ui.press({ key: 'notes-toggle' })
  expect(toasts[0]).toMatch(/^Couldn’t open the notes/)
  await ui.unmount()
})
```

## Rules that decide the review

- One word in sentence case, the pane's title or the mod's job; a `plain` Button with a string `key`, `dimColor` while off (recipe 15, rule 9). No `variant`, no `hotkey` (its cue is hidden), no glyph, meter or Svg in the chip.
- Compose `next(e)` and keep the engine's tree first; show the chip only where the mod applies.
- A press shows its effect in the chip and the pane it opens; a toast only when the effect lands elsewhere, and never as the only record of a result (rule 12).
- Status line and toast text: no plugin name, the host adds it (rule 16). A status line is a short fact (32ch when crowded), set on the event that changes it (rule 19), never a ticker. A toast is a full sentence with a period and curly apostrophes; an error says what to do next (rule 9, recipe 18).
- Catch `ui.close` to reset the open atom (recipe 21); state in `$.state` atoms (rule 18).

The full list: builds-and-rules.md, "Rules that decide most reviews".

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors, look and types in one call. Do not run them again by hand.
2. `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --crop --shots <dir>` draws the footer strip with your chip and prints `diagnostics <mode>: none` or the codes. Look at `<dir>/preview.png` (light and dark side by side) once. Add `--press <chip key>` to draw the pane the chip opens.
3. Status lines and toasts are not drawn: the same run lists them in `<dir>/preview-light.json` under `live.statuses` and `live.toasts`. Read the text there, and pin it in a test as above.
