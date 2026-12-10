# Start here: a transcript row

Everything a standard addition to a reply or a tool row needs, taken from the code reads, rules and preview runs it cites. Open another page only where a line here sends you. The hook API and its types are in the bundled `plugin-authoring` skill; when they disagree with this page, the installed types win.

## What the host does

- **Which rows are asked.** `AssistantMessage` (props `text` and `isFirstOfReply` only), `ToolUse` (`tool_use_id`, `tool`, `input`, `isRunning`, `isErrored`, `isInterrupted`, and `output` once it ends), `ToolResult` (only once the call has ended with output; props rewrites only), `UserMessage`, and `ToolGroup` (a footer after the group's own line). Narrations, thinking, hook notices, compaction lines and a send still queued are never asked (CODE 18.19841, mounts-and-transcript.md section 2a).
- **`next(e)` is the app's own row.** Put it in your tree and the app draws its row in that place; what follows it draws under the row. A tree without it replaces the row: an empty `Box` removes a tool header (CODE 18.19841).
- **Answer at once.** A message row with no answer after 5 s shows the app's row with "…" as its text; a `ToolUse` row keeps its native header until an answer comes (CODE 18.19841). Never wait on a command or a file in the render.
- **A row is asked again**, at most once a second (rule 19), and a running call is asked with `isRunning: true` (CODE 18.19841). So what a row shows comes from its props, or from an atom an event hook filled, keyed by the row's id: `tool_use_id` for a call. A count of "the turn so far" read at render time changes under old rows.
- **The frame.** No surface CSS: `dimColor` is the secondary ink. A row's frame is at most 70vh tall and scrolls on its own (CODE 5.11492, desktop-sites.md, Transcript rows).
- **`output`** is the tool's own result. The types give `{ stdout, stderr }` for `Bash` only as an example (DOC 2.1.341), and mounts-and-transcript.md section 2a reads a string `output` on Desktop: check its shape before you read it (UNVERIFIED which one the app sends).

## Skeleton (HARNESS: no shipped mod draws a transcript row; drawn by the preview on Desktop 18.57950)

```tsx
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

const took = atom({ plugin: 'my-rows', key: 'took' } as const, {} as Record<string, number>, { shape: 'took-1' })

export const register: Register = (on) => {
  on('tool.call', async ($, e, next) => {               // gather in the event, keyed by the row's id
    const started = await $.clock.now()               // the engine's clock: a test's mock.clock moves it
    const r = await next(e)
    const ms = (await $.clock.now()) - started
    await update($, took, (all) => Object.fromEntries([...Object.entries(all), [e.tool_use_id, ms] as const].slice(-200)))
    return r
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.props.isRunning) return next(e)             // quiet until there is a result
    const note = tookNote((await read($, took))[e.props.tool_use_id])   // a read subscribes the row (rule 18)
    if (note === null) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {await next(e)}
        <Box key="note" paddingLeft="sm"><Text size="footnote" dimColor tabular>{note}</Text></Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const note = readingNote(e.props.text)            // from the props alone
    if (note === null) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" gap="xs">
        {await next(e)}
        <Text key="note" size="footnote" dimColor>{note}</Text>
      </Box>
    )
  })
}
```

`tookNote` and `readingNote` are yours: plain functions that return `null` when there is nothing to add, exported so a test can call them. Keep only the hooks you need, and cap what an atom keeps (200 here). Declare the atom in `types/index.d.ts` with no `import`: `declare module 'claude-code' { interface PluginState { 'my-rows': { took: Shaped<Record<string, number>> } } }`. This skeleton, with "Took 2.4 s" from a second up and a reading time from 300 words up, passes `mod-check` (validate, test, colors, look, types) on Claude Code 2.1.341, and the preview draws both rows with no diagnostic.

A test fires the event, then renders the row. The types list only the tools of the machine they were laid on (`PowerShell` and no `Bash` on Windows, DOC 2.1.341), so a test that type-checks everywhere calls `Read`; the test kit has no `setTimeout` type, so time moves with `mock.clock`:

```tsx
import { expect, mock, test } from 'claude-code/testing'

test('a call that took a while gets its line, one still running passes', async ($, on) => {
  const clock = mock.clock(on)
  on('tool.call', async () => {
    await clock.advance(2400)                         // the call takes 2.4 s
    return { result: {} }
  })
  await $.tool.call({ tool: 'Read', tool_use_id: 't1', file_path: 'README.md' })
  const row = (isRunning: boolean) => $.ui.render({
    surface: 'desktop', component: 'ToolUse', requestId: 't1',
    props: { tool_use_id: 't1', tool: 'Read', input: { file_path: 'README.md' }, isRunning, isErrored: false, isInterrupted: false },
  })
  expect(JSON.stringify(await row(false))).toContain('Took 2.4 s')
  expect(JSON.stringify(await row(true))).not.toContain('Took')
})
```

## Rules that decide the review

- Quiet until there is a result: pass the row on while it runs and whenever you have nothing to add. A pending state is one dim line, never a colored card (OBS, desktop-sites.md, Transcript rows).
- The added line is `size="footnote"` and `dimColor`, numbers `tabular` (rules 9, 10). Under a tool row, `paddingLeft="sm"` lines it up with the row's text in the preview (HARNESS, the preview's stand-in row; UNVERIFIED in the app). A result that must not be missed takes a bordered `round` Box (OBS).
- Never repeat what the row already shows: no second header, no copy of the output, no diff (rule 14). Hide a row only when asked to.
- Keys on siblings, never a fragment (rule 17); sentence case (rule 9); no hex (rule 1); no animation, since each redraw restarts it (rule 22).
- The same tree serves the terminal, where `dimColor` is its dim gray: branch on `e.surface` only for a reason.

The full list: builds-and-rules.md, "Rules that decide most reviews".

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors, look and types in one call. Do not run them again by hand.

The usual `--plugin <mod> --crop` look draws one sample reply, which a row hook that passes it on leaves blank. Look with one of these instead:

2. **Rows that need an event first** (an atom, as above): draw your test, `node "<plugin root>/scripts/desktop-preview/preview.mjs" --test <mod>/tests/<file>.test.tsx --shots <dir>`. Each `ui.render` step draws the transcript so far; look at `<dir>/contact-sheet.png` once.
3. **Rows drawn from their props alone**: write them to `rows.json`, then `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --site transcript --rows rows.json --shots <dir>` (no `--crop`: this site refuses it), and look at `<dir>/preview-light.png` and `preview-dark.png` once:

   ```json
   { "rows": [
     { "component": "AssistantMessage", "requestId": "a1", "props": { "text": "I'll list them first.", "isFirstOfReply": true } },
     { "component": "ToolUse", "requestId": "t1", "props": { "tool_use_id": "t1", "tool": "Bash", "input": { "command": "ls" }, "isRunning": false, "isErrored": false, "isInterrupted": false, "output": { "stdout": "a\nb\n", "stderr": "" } } }
   ] }
   ```

Both print each row's state. `withheld` means no answer within 5 s, or a tree Desktop refused (`WIRE_TREE_REFUSED`). A row your hook passes on (`return next(e)`) prints `drawn` under both, `drawn (rewritten)` under `--plugin`: the CLI sends it as `{ type: 'engine', ref: 1 }` (OBS 2.1.341), and Desktop draws any ref but 0 as the app's own row in the row's frame (CODE 18.57950). So leave it. A row of a component your mod does not hook also prints `drawn` under `--test`, though the app shows it native: the kit answers it as a pass (OBS 2.1.341).
