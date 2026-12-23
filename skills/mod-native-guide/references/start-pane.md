# Start here: a pane

Everything a standard dock pane needs, taken from the recipes, rules and measurements it cites. Open another page only where a line here sends you. The hook API and its types are in the bundled `plugin-authoring` skill; when they disagree with this page, the installed types win.

## What the host draws

- Open with `$.ui.open({ id, title })` and nothing else: `focus`, `closeOnEscape` and `holdToasts` are for a dialog (recipe 22).
- The host draws the head: 44 px to a hairline, the title in primary ink at 14 px, an expand icon and a close X (OBS 5.11492, light and dark). So the tree draws **no title of its own and no close** (rule 14); catch `ui.close` to reset an "open" atom.
- The title is not a word the host uses for its own sections: Context, Changes, Files, Results, Environment, Usage, Memory, Diff, Terminal (the look check refuses them, rule 14).
- Content starts 16 px in, on the page color the session panel shares (OBS 5.11492). Mute with `color="subtle"` inside a pane (rule 10).
- To open it from the footer, one plain Button in `SessionMode`: [start-footer.md](start-footer.md) has the chip; from a command, `command.register` plus `command.run`.

## Layout: the session panel is the model

The session panel's section head holds a title in `footnote` `medium`, a muted summary at the right, and its actions (native-components.md, Session panel). A row is the label in body ink, truncated, with a trailing detail in `footnote`, muted and tabular.

- **Head row first**: the summary in `footnote` `medium`, then the pane's actions at the right in their own Box with `columnGap` (rules 3, 5). A list of a few rows keeps its action there, beside what it acts on.
- **Pin a footer only for a list that fills the pane** (recipe 17): `minHeight: bodyRows` puts it at the foot of the dock, which for three rows is a screen away from them.
- **Rows**: the label in body ink with `wrap="truncate-end"` inside `<Box flexGrow={1} minWidth={0}>` (rule 8); a short detail (a count, a time) trails in `footnote` `subtle` `tabular`; a long one (a path, a location) goes on a second line in `footnote` `subtle`, as the sidebar's described row does (codetab-surfaces.md, section 4). Desktop always cuts a Text at its end (DOC 2.1.354), where a path has its file name, so draw the folder (`src/`) apart from the file with its line (`a.ts:12`) and let the folder give way first. A row that does something is a `plain` Button with `hover={{ underline: true }}` (rule 5); a row that does nothing is Text.
- **Group heads** (recipe 6) only when each group holds several rows. A head over every single row doubles the list's height and says nothing (INF).
- **Cap** at 5 rows, then a `plain dimColor` "Show more" with a hover underline (defaults table in recipes.md; native caps 5, 4, 4).
- Ink: label plain, values and locations `subtle`, no accent ink for data (rule 1). Color only a state word, with the word (recipe 16).

The whole of this layout has not been seen on a mod on screen: its parts have (the head row is recipe 22's, the rows recipe 7's and 8's), but the path in two pieces only in the preview (HARNESS 19.39161.7). Draw it in the Desktop preview before you stop.

## Skeleton

```tsx
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const PANE = 'my-pane'
const data = atom({ plugin: 'my-pane', key: 'data' } as const, null as Data | null, { shape: 'data-1' })   // bump the shape when fields change
const busy = atom({ plugin: 'my-pane', key: 'busy' } as const, false, { shape: 'busy-1' })

async function load($: EngineInterface) {
  if (await read($, busy)) return
  await update($, busy, () => true)
  try { const next = await readAll($); await update($, data, () => next) }
  catch (err) { await update($, data, (last) => ({ ...(last ?? EMPTY), error: `Couldn’t read the project (${String(err)}). Refresh to try again.` })) }
  finally { await update($, busy, () => false) }   // each write redraws the pane: no invalidate needed (rule 18)
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    void $.ui.open({ id: PANE, title: 'Notes' })
    void load($)
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const isTerminal = e.surface === 'terminal'
    const cols = e.props.bodyColumns ?? 40
    const d = await read($, data), isBusy = await read($, busy)
    const refresh = <Button key="refresh" variant="secondary" hotkey="r" dimColor={isBusy} onPress={() => load($)}>{isBusy ? 'Reading…' : 'Refresh'}</Button>

    if (d === null) return <Text color="subtle">Reading…</Text>                       // recipe 18
    if (d.error !== null && d.items.length === 0)
      return <Box flexDirection="column" gap="sm"><Text key="why">{d.error}</Text><Box key="err" flexDirection="row">{refresh}</Box></Box>

    const shown = d.items.slice(0, 5)
    return (
      <Box flexDirection="column" gap="sm">
        <Box key="head" flexDirection="row" justifyContent="space-between" alignItems="center" columnGap="xs">
          <Box key="sum" flexShrink={1} minWidth={0}>
            <Text size="footnote" weight="medium" wrap="truncate-end">{summaryOf(d)}</Text>
          </Box>
          <Box key="actions" flexShrink={0} flexDirection="row" columnGap="xs">{refresh}</Box>
        </Box>
        {shown.length > 0 && <Box key="list" flexDirection="column" gap="xs">
          {shown.map((x) => (
            <Box key={`row-${x.id}`} flexDirection="column">
              <Box key={`label-${x.id}`} flexGrow={1} minWidth={0}>
                <Text wrap="truncate-end">{isTerminal ? cut(x.label, cols - 1) : x.label}</Text>
              </Box>
              <Box key={`where-${x.id}`} flexDirection="row">
                <Box key="folder" flexShrink={10000} minWidth={0}><Text size="footnote" color="subtle" wrap="truncate-end">{x.folder}</Text></Box>
                <Box key="file" flexShrink={1} minWidth={0}><Text size="footnote" color="subtle" wrap="truncate-end">{x.file}</Text></Box>
              </Box>
            </Box>
          ))}
          {d.items.length > shown.length && <Button key="more" plain dimColor hover={{ underline: true }} onPress={showMore}>Show more</Button>}
        </Box>}
      </Box>
    )
  })
}
```

`readAll`, `summaryOf`, `showMore`, `cut` (recipe 7) and `EMPTY` are yours. For an empty list `summaryOf` says it ("No notes"), so nothing under it says it again. Export your `Data` type from `types/index.d.ts` and declare each atom beside it: `declare module 'claude-code' { interface PluginState { 'my-pane': { data: Shaped<Data | null>; busy: Shaped<boolean> } } }`. The summary counts what the rows show: test it against them, starting from `examples/pane.test.tsx` of the bundled `plugin-authoring` skill, which mounts a pane and finds its words. Filled in that way, this skeleton passes `mod-check` and draws with no diagnostic, a deep path and an empty list included (Claude Code 2.1.354, Desktop 19.39161.7).

## Rules that decide a pane's review

Keys on every row and sibling, never a fragment (rule 17); sentence case and "…" (rule 9); every state draws: reading, empty, error with a Refresh (rule 11); state in `$.state` atoms, never module variables (rule 18); one `hotkey` per Button, unique (rule 21); under 2,000 nodes, so cap the list (rule 20); no hex (rule 1). The full list: builds-and-rules.md, "Rules that decide most reviews".

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors, look and types in one call. Do not run them again by hand.
2. `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --crop --shots <dir>` draws the pane under the host's head, and every other place the mod draws in. Look at `<dir>/preview.png` (light beside dark), fix what is wrong, and draw it again. A pane that a press opens is drawn as it is before that; `--press <key>` shows it opened.
