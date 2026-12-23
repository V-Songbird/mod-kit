# Recipes

Reusable component patterns verified across shipped mods (`usage-ribbon`, `git-pane`, `agents-pane`, and earlier reference panes). Evidence labels (`OBS`, `HARNESS`, `CODE`, `DOC`, `INF`, `UNVERIFIED`) follow `builds-and-rules.md`. Copy each recipe whole: small props like `minWidth={0}`, `padding={0}`, and `flexShrink={0}` prevent real layout failures on Desktop.

Shared setup used across recipes:

```tsx
const isTerminal = e.surface === 'terminal'
const ui = $.ui.resolve(e)            // 'Svg' in ui guards older engines only; it is also true in the terminal (traps row 46)
const { Box, Text, Button } = ui

const TEXT = 'text'                   // plain ink
const EMPTY = 'promptBorder'          // meter track, card and tooltip borders
const BLUE = 'rate_limit_fill'        // meter fill, never an ink; untyped, and the color check accepts it
const RED = 'error'                   // danger ink for figures
const ORANGE_FILL = '#fab219'         // warning meter fill (raw hex; requires an allow-list entry)
const RED_FILL = '#d03b3b'            // danger meter fill (raw hex; requires an allow-list entry)
const CELLS = 10                      // meter width in columns (~75 px on Desktop)
const THIN = 0.3                      // meter height in lines (6 px on Desktop; native thin meters are 4 px)
const SEG_CELLS = 10, SEG_GAP = 0.15
const cells = CELLS                   // narrow further on tight terminals
const fillWidth = (pct: number) => `${Math.max(8, Math.round(Math.min(100, pct)))}%`   // never thinner than 8%
```

A raw hex needs an approved entry in the mod's color exceptions (`--exceptions` in `mod-check.mjs`). A typed `ThemeKey` needs none, and neither do `rate_limit_fill` and `composerSidebarBackground`.

## Which `Button` form

| Control | Form | Why |
|---|---|---|
| Single main action of a card, pane footer or notice | `variant="primary"` | Ink-filled; at most one per group |
| Secondary action (Refresh, Retry, Open, Apply) | `variant="secondary"` | Quiet filled control, 28 px tall |
| List row, section head, toggle, explain-on-press value | `plain` (`dimColor` when off/quiet) + `hover={{ underline: true }}` on rows | Reads as text, no box |
| Close on a mod card, Clear on a filter | `plain dimColor` | Secondary to content, like a native ghost control |
| Wrapping set of 4+ prompt-filling actions in a pane | `plain dimColor` in a wrapping row (`OBS`) | Filled buttons in a 66-column pane read as a heavy toolbar |
| Close of a pane | None (the host draws it) | Avoids duplicating native chrome |

Use the wrapping `plain dimColor` exception only for long sets of actions; two or three actions take explicit `variant`s.

## Defaults when nothing else decides

| Choice | Default | Basis |
|---|---|---|
| Meter height | `0.3` (6 px, shipped standard); `0.2` (4 px) matches native thin meters but is unseen on a mod | `OBS` shipped; `OBS` native 4 px |
| Meter fills | `rate_limit_fill`; for warning and danger `warning` and `error`, which read well in both modes, or the brighter `#fab219` / `#d03b3b` with an approved entry | `HARNESS` 19.39161.7 |
| Used vs. left | Match the native twin (`{n}% used` natively, or clearly label `{n}% left`). Never mix in one mod | `OBS` |
| Value ink | Band: `dimColor` for label and value. Pane: plain label, `footnote subtle tabular` value | Rule 10, recipe 8 |
| Dock-pane hover card | Drawn in place: `borderStyle="round"`, `borderColor="promptBorder"`, `backgroundColor="composerSidebarBackground"`, `paddingX={1}`, keyed rows | `CODE` (lifting); `OBS` 5.11492 (transparent without bg) |
| Hover card text | One sentence, plain ink, no heading, no second block | Recipe 4 |
| Section head | Recipe 6 (`plain dimColor` Button with caret in label, count `footnote subtle tabular`) | `OBS` 5.11492 |
| Row height | Whatever a `plain` Button row draws (20 px pane, 28 px band); do not pad rows with numeric margins | `HARNESS`, `OBS` native |
| List cap | 5 rows, then a `plain dimColor` "Show more" / "Show less" Button with `hover={{ underline: true }}` | Native caps (4–5) |
| Empty state | One `subtle` noun phrase without a period, left-aligned under the section head, unless the head says it | Recipe 18 |
| Error state | Whole body failed: plain-ink sentence with remedy + `secondary` "Refresh". Single failed row: `color="error"` | Recipe 18 |
| `variant="primary"` | Only for actions that commit or send; two neutral actions are both `secondary`. Confirm with a live screenshot (`UNVERIFIED` in app) | Traps row 10 |
| Narrow band | One `flexWrap="wrap"` row with `rowGap="xs"`; meters keep width and buttons wrap underneath | Recipe 16 |
| Terminal twin | Branch on `isTerminal` only where a recipe does; otherwise share one tree | Each recipe |

## 1. Thin meter (band)

`OBS`, Desktop light/dark (5.11492) and Windows Terminal (`usage-ribbon`).

```tsx
const THIN = 0.3
const pill = (key: string) => ({ borderStyle: 'round' as const, borderColor: key, padding: 0 as const, overflow: 'hidden' as const })

const meter = (left: number, col: string) =>
  isTerminal ? (
    <Box width={cells} height={1} backgroundColor={EMPTY} marginX={1}>
      {left > 0 && <Box width={fillWidth(left)} backgroundColor={col} />}
    </Box>
  ) : (
    <Box width={cells} height={THIN} marginX={1} alignSelf="center" position="relative">
      <Box position="absolute" top={0} left={0} right={0} bottom={0} {...pill(EMPTY)}>
        <Box width="100%" height="100%" backgroundColor={EMPTY} />
      </Box>
      {left > 0 && <Box position="absolute" top={0} left={0} bottom={0} width={fillWidth(left)} backgroundColor={col} {...pill(col)} />}
    </Box>
  )
```

- `round` gives pill ends, `padding: 0` cancels bordered-Box padding, and putting the track on a **child** prevents translucent `promptBorder` from doubling into a rim under the border (`OBS` 5.11492: 6 × 76 px, fill `#257de0`, track `#515151`, no rim).
- Always render the track at 0% and 100%. For progress bars (build/sync) keep the fill `BLUE`; reserve warning/danger tiers for depleting budgets:

```tsx
const barFor = (left: number) => (left <= 10 ? RED_FILL : left <= 25 ? ORANGE_FILL : BLUE) // native thresholds: 75% / 90% used
const textFor = (left: number) => (left <= 10 ? RED : undefined)
const tone = (col?: string) => (col ? { color: col } : { dimColor: true })
```

- At 6 px tall the meter is too thin to hover: wrap it in a keyed `<Box height={1} alignItems="center">` for tooltips.
- Inside a `Client` (where absolute children fill the region), use flow layout: `<Box width={CELLS} height={tall} alignSelf="center" flexDirection="row" overflow="hidden" backgroundColor={TRACK}><Box width={fill} height={tall} backgroundColor={col} /></Box>`.
- A task moving toward done is `Progress`; this meter is for a level, such as usage. Never use block glyphs (`▰`).

## 2. Segmented summary bar (square seams, round ends)

Matches Desktop's native `StackedMeter`: round outer ends, square inner seams (`OBS` 4.16336; ring construction `CODE`/`HARNESS`).

```tsx
<Box
  key="bar"
  flexDirection="row"
  marginTop={isTerminal ? 'xs' : 0.4}
  {...(isTerminal ? { height: 1 } : {
    height: 0.32, flexShrink: 0, columnGap: 0.15, overflow: 'hidden' as const,
    borderStyle: 'round' as const, borderColor: 'composerSidebarBackground',
    backgroundColor: 'promptBorder', padding: 0 as const,
  })}
>
  {parts.map(p => <Box key={`bar-${p.color}`} width={0} flexGrow={p.n} backgroundColor={p.color} />)}
</Box>
```

- `width={0} flexGrow={n}` shares width proportionally by count without seams widening the bar, and `overflow="hidden"` clips only the outer ends round.
- Sharing translucent `promptBorder` on both `borderColor` and `backgroundColor` produces a visible doubled rim (`OBS` 5.11492, `#6c6c6c` over `#474747`). Either ring with the pane's surface key (`composerSidebarBackground`) or use recipe 1's unpainted outer ring with a track child (needing no surface key).

## 3. Clickable segmented control (Desktop + terminal)

`OBS` (Desktop 5.11492, `usage-ribbon` `effort-bars`). A drawn pill under a transparent row of clipped Buttons, each with its own hover card.

```tsx
<Box key="effort-bars" width={SEG_CELLS} height={1} position="relative">
  <Box width="100%" height={THIN} flexDirection="row" columnGap={SEG_GAP} {...pill(EMPTY)}>
    {levels.map((l, i) => <Box key={`seg-${l}`} flexGrow={1} height="100%" backgroundColor={fill(i)} />)}
  </Box>
  <Box position="absolute" top={0} left={0} right={0} bottom={0} flexDirection="row" columnGap={SEG_GAP}>
    {levels.map((l, i) => (
      <Box key={`hit-${l}`} flexGrow={1} width={0} height={1}>
        <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }} borderStyle="round" borderColor={EMPTY} paddingX={1}>
          <Text color={TEXT} wrap="truncate-end">{names[i]}</Text>
        </Box>
        <Box width="100%" height={1} overflow="hidden">
          <Button key={`effort-${l}`} label={names[i]} plain onPress={choose(l)}><Text>{'  '}</Text></Button>
        </Box>
      </Box>
    ))}
  </Box>
</Box>
```

- Clipping each Button keeps Desktop's hover shade on one segment (`OBS` 5.11492: 15 × 20 px shade, five 14 px segments with 1 px seams).
- Terminal twin: `<Button key=… plain onPress={choose(l)}><Text backgroundColor={fill(i)}>{'  '}</Text></Button>` in a `gap={0}` row (no hover cards).
- Do not print the selected level's name beside the control when Claude already shows it in the footer. A single shared hover card is unsupported on the band (`hover.scope` never lifts there).

## 4. Tooltip on a control

`OBS`, Desktop band (`usage-ribbon` `auto-compact-tip`).

```tsx
<Box key="auto-compact-tip" position="relative">
  {!isTerminal && (
    <Box position="absolute" top={0} left={0} width={44} display="none" hover={{ display: 'flex' }} borderStyle="round" borderColor={EMPTY} paddingX={1}>
      <Text color={TEXT}>{s.autoTip(isOn)}</Text>
    </Box>
  )}
  <Button key="auto-compact" plain dimColor={!isOn} onPress={toggle}>…</Button>
</Box>
```

- The visible anchor Box carries the `key`; the hidden card inside it must be **unkeyed** (a keyed hidden Box is refused).
- On the band and rail, Desktop lifts the card into a native popover (`OBS` 5.11492: max 360 px wide, `#1f1f1f` fill, `#282828` ring, soft shadow, 4 px above button) and ignores your border/background/padding. Those props still apply in dock panes.
- Always use plain ink (`TEXT` or default)—never `inverseText`, which vanishes on light popovers. State what a press does in one short sentence. Omit tooltips in the terminal and avoid `hover.scope`.

## 5. Hover legend on a section head (dock pane)

`OBS` 5.11492, light and dark (`git-pane`).

```tsx
const legend = !isTerminal ? (
  <Box position="absolute" top={1} left={1} display="none" hover={{ display: 'flex' }} flexDirection="column" borderStyle="round" borderColor="promptBorder" backgroundColor="composerSidebarBackground" paddingX={1}>
    {rows.map(([g, s]) => (
      <Box key={`lg-${g}`} flexDirection="row" gap={1}>
        <Text color="subtle">{g}</Text>
        <Text size="footnote">{s}</Text>
      </Box>
    ))}
  </Box>
) : undefined
```

- Place `legend` as the last child inside the section head's keyed anchor `<Box key="head-…">` (the hidden card itself stays unkeyed).
- Without `backgroundColor="composerSidebarBackground"`, a dock-pane hover card is transparent and underlying rows bleed through (`OBS` 5.11492). With it, the card matches the pane surface (`#191919` dark / white light) with a 1 px `promptBorder` ring (`HARNESS` + `OBS` 5.11492). It is right in every theme, while `inverseText`, which looks the same today, follows a color a theme can change.
- Dock cards are not lifted and clip to the pane: keep legends short and near the top. A bordered Box adds 12 px vertical padding.

## 6. Section head

`OBS`, Desktop and terminal (`git-pane`).

```tsx
<Box key={`head-${id}`} flexDirection="row" justifyContent="space-between" alignItems="center" marginTop="md">
  <Button key={`sec-${id}`} plain dimColor onPress={toggleSection}>{`${title} ${isShown ? '▾' : '▸'}`}</Button>
  <Text size="footnote" color="subtle" tabular>{String(n)}</Text>
</Box>
```

- Keep the caret inside the Button label so it sits on the text baseline and expands the click target.
- Indent rows under the head with `paddingLeft` to align with the plain Button's 6 px text inset. Open sections by default (`view[id] !== false`).

## 7. List row: mark, one-line title, hover underline

`OBS` (Desktop and terminal).

```tsx
<Box key={`row-${x.id}`} flexDirection="row" gap={1}>
  <Text color={fillOf(x)}>●</Text>
  <Box flexGrow={1} minWidth={0}>
    <Button key={x.id} plain dimColor={isSent} hover={{ underline: true }} onPress={() => pick(x.id)}>
      <Text color="subtle">{x.id} </Text>
      <Text weight={picked === x.id ? 'medium' : 'regular'}>{title}</Text>
    </Button>
  </Box>
</Box>
```

- `flexGrow={1} minWidth={0}` enables CSS truncation on Desktop. In the terminal, truncate manually with `cut(x.title, bodyColumns - x.id.length - 3)` (subtracting extra columns for any `paddingLeft`), where `cut = (s, n) => s.length > n ? `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…` : s`.
- Indicate selection with `weight="medium"` rather than accent color, and keep zero vertical gap between rows of one list.

## 8. Label and value rows

`OBS` (Desktop and terminal).

```tsx
<Box key={`card-${key}`} flexDirection="row" justifyContent="space-between" gap={1}>
  <Text size="footnote">{label}</Text>
  <Text size="footnote" color="subtle" wrap="truncate-end">{value}</Text>
</Box>
```

For a truncating name paired with a fixed-width count: `<Box flexShrink={1}><Text wrap="truncate-end">{name}</Text></Box>` followed by `<Box flexShrink={0} marginLeft={1}><Text color="subtle" tabular>{n}</Text></Box>`.

## 9. Card under the picked row

`OBS` at 66 and 38 columns (`git-pane`).

```tsx
<Box key="card" flexDirection="column" flexShrink={0} marginY={isTerminal ? 0 : 0.4} borderStyle="round" borderColor="promptBorder" paddingX={1}>
  <Box key="card-head" flexDirection="row" justifyContent="space-between" alignItems="center">
    <Text size="footnote">{title}</Text>
    <Button key="card-close" plain dimColor label={t.close} onPress={() => pick(null)} />
  </Box>
  …fields…
  <Box key="card-actions" flexDirection="row" flexWrap="wrap" columnGap={1} rowGap="xs">{actions}</Box>
</Box>
```

Open the card directly beneath the selected row so actions wrap cleanly down to 38 columns. When a card footer has one primary action and one secondary action, give both explicit variants (`plain dimColor` at the left reads like static text, `OBS` 5.11492):

```tsx
<Box key="card-actions" flexDirection="row" justifyContent="space-between" alignItems="center" gap={1} marginTop="sm">
  <Button key="fill" variant="secondary" label={t.toPrompt} onPress={fillPrompt} />
  <Button key="send" variant="primary" label={verb} onPress={send} />
</Box>
```

## 10. Toggle

`OBS` (`git-pane`, `usage-ribbon`).

```tsx
<Button key={`o-${key}`} plain dimColor={!on} onPress={flip}>{`${on ? '◉' : '○'} ${label}`}</Button>
```

Encode state in the glyph shape (`◉`/`○`) and `dimColor`, so it reads without color. Give glyph-only toggles a hover card on Desktop and pad with spaces in the terminal (`` ` ${glyph} ` ``, using `suggestion` ink when on).

## 11. Explain-on-press

`OBS` (`git-pane`). Turn terse status shorthand into a Button that prefills a read-only question for Claude:

```tsx
<Box minWidth={0} flexShrink={1}>
  <Button key="x-upstream" plain dimColor hover={{ underline: true }} onPress={() => fill($, t.ask.explainCounts(…))}>
    <Text size="footnote" color="subtle" tabular wrap="truncate-end">{`↑${ahead} ↓${behind} · ${upstream}`}</Text>
  </Button>
</Box>
```

Keep a `key` on the enclosing row (required for `hover`) and end generated explanation prompts with `"Run only Git reads and change nothing."` (or the read-only equivalent).

## 12. Actions that fill the prompt

`OBS` (`git-pane`).

```tsx
const action = (key: string, label: string, text: string) => (
  <Button key={key} plain dimColor onPress={() => fill($, text)}>{label}</Button>
)
const row = (key: string, children: JSX.Element[]) => (
  <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={1} rowGap="xs">{children}</Box>
)
const fill = async ($: EngineInterface, text: string) => {
  const box = await $.prompt.read()
  await $.prompt.fill({ text: draftWith(text, box.text, await read($, lastFill)), mode: 'replace' })
  await update($, lastFill, () => text)
}
```

Never call `$.prompt.submit` for destructive actions—let the user review and press Enter on the filled prompt. Gate mechanical actions on state (`canCommit`) and re-check on press.

## 13. Input with a draft

`OBS` (`git-pane`).

```tsx
'Input' in ui && (
  <Box key={`f-${key}`} flexShrink={0} marginTop={isTerminal ? 0 : 0.4}>
    <ui.Input
      key={`filter-${key}`}
      placeholder={placeholder}
      value={draft[key]}
      submitLabel={t.apply}
      onInput={(s: string) => update($, draftAtom, x => ({ ...x, [key]: s }))}
      onSubmit={(s: string) => apply(s.trim())}
    />
  </Box>
)
```

Keep `Input` alone on its row (`0.4` top margin keeps the focus glow inside the pane) and store drafts in an atom so redraws preserve input. Desktop always renders the submit button beside the input (`HARNESS`), so pass a clear localized `submitLabel` ("Filter", "Send"). Apply filters on `onSubmit` rather than every keystroke. Show an active filter footnote with a `Clear` control:

```tsx
<Box key="active" flexDirection="row" gap={1}>
  <Box flexGrow={1} minWidth={0}><Text size="footnote" color="subtle" wrap="truncate-end">{t.filtered(active)}</Text></Box>
  <Button key="f-clear" plain dimColor label={t.clear} onPress={clear} />
</Box>
```

## 14. Swatch and hairline divider (SVG with terminal fallback)

`OBS` (Desktop and terminal). On Desktop, a `■` glyph draws square with subpixel color fringes (`OBS` 5.11492); draw a 10 × 10 `rx="2"` SVG swatch (matching Desktop's native Context legend) and fall back to `■ ` in the terminal:

```tsx
{isTerminal || !('Svg' in ui)
  ? <Text color={color}>■ </Text>
  : <Box key={`swatch-${id}`} marginRight={0.65}>
      <ui.Svg source={`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" rx="2" fill="${SWATCH[id]}"/></svg>`} alt={t.swatch(title)} width={10} height={10} />
    </Box>}
```

`isTerminal ||` must come first (`'Svg' in ui` is true in the terminal too, traps row 46). Because theme keys cannot reach SVG fills, each literal fill in `SWATCH` needs a color allow-list entry and should match the section's bar and row-dot color.

Hairline divider (Desktop only; the app's own `border` is 8% black in light and 4% white in dark, HARNESS 19.39161.7):

```tsx
const DIVIDER = '<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="1" viewBox="0 0 4096 1" preserveAspectRatio="none"><rect width="4096" height="1" fill="currentColor" fill-opacity=".06"/></svg>'
{!isTerminal && 'Svg' in ui && <ui.Svg source={DIVIDER} alt={t.divider} width={4096} height={1} />}
```

## 15. Footer chip

`OBS` (Desktop 4.16336 & 5.11492, `git-pane`, `agents-pane`).

```tsx
on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
  const r = await next(e)
  if (!(await read($, applies))) return r
  const { Box, Button } = $.ui.resolve(e)
  const up = await read($, isOpen)
  return (
    <Box flexDirection="row" gap={1}>
      {r}
      <Button key="git-toggle" plain dimColor={!up} onPress={() => (up ? close($) : open($))}>Git</Button>
    </Box>
  )
})
```

Keep the label to one word (`OBS` 5.11492 dark: 23 × 13 px, `#252525` fill, ~4 px radius, 16 px before model name). Always pair with a `ui.close` hook that resets `isOpen` when the user closes the pane natively.

## 16. Band skeleton

`OBS` (`usage-ribbon`).

```tsx
on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  if (e.props.hasSurvey) return next(e)
  const { Box } = $.ui.resolve(e)
  return (
    <Box flexDirection="row" flexWrap="wrap" paddingX={1} rowGap="xs">
      …blocks…
      <Box key="right" flexDirection="row" flexGrow={1} justifyContent="flex-end">…</Box>
    </Box>
  )
})
```

Return `next(e)` when the band has nothing to show. On Desktop, use one wrapping row (a name with its detail stays on one line: start-band.md); in the terminal, branch by `bodyColumns`. (Since engine 2.1.325, Desktop stacks per-plugin bands automatically without wrapping `{await next(e)}`.)

Composed status band with a word, meter, tooltip, and right-aligned actions:

```tsx
<Box flexDirection="row" flexWrap="wrap" paddingX={1} columnGap={1} rowGap="xs">
  <Text weight="medium">{t.building}</Text>
  <Box key="build-tip" position="relative" height={1} alignItems="center">
    {!isTerminal && (
      <Box position="absolute" top={0} left={0} display="none" hover={{ display: 'flex' }}>
        <Text>{t.buildTip(done)}</Text>
      </Box>
    )}
    {meter(done, BLUE)}
  </Box>
  <Text dimColor tabular>{done}%</Text>
  <Box key="actions" flexDirection="row" flexGrow={1} justifyContent="flex-end" columnGap={1}>
    <Button key="a-retry" variant="secondary" label={t.retry} onPress={retry} />
    <Button key="a-open" variant="primary" label={t.open} onPress={open} />
  </Box>
</Box>
```

Keep band text at default `body` size (every band Button is 28 px tall). Wrapping buttons in their own `Box` prevents Desktop's notice reshaper from rearranging them or injecting a close control (`desktop-sites.md`).

## 17. Pane skeleton with a pinned footer

`OBS` (Desktop and terminal).

```tsx
const { bodyRows } = e.props.scroll
const isPinned = !isTerminal && card !== undefined
<Box flexDirection="column" {...(isTerminal ? {} : isPinned ? { height: bodyRows } : { minHeight: bodyRows })}>
  …head, search…
  <Box key="list" flexDirection="column" {...(isTerminal ? {} : isPinned ? { flexGrow: 1, minHeight: 0, overflow: 'hidden' as const } : { flexGrow: 1 })}>…</Box>
  …card…
  <Box key="foot" marginTop="sm" flexShrink={0} flexDirection="row" justifyContent="space-between" alignItems="center">
    <Text size="footnote" color="subtle">{readAgo}</Text>
    <Button key="refresh" variant="secondary" label={t.refresh} onPress={() => load($)} />
  </Box>
</Box>
```

## 18. Loading, empty, error

`OBS` (Desktop and terminal).

```tsx
if (err !== null) return <Box flexDirection="column" gap={1}><Text>{err}</Text><Box>{refresh}</Box></Box>
if (data === null) return <Text color="subtle">{t.reading}</Text>
// empty list, under a head that does not say so:
<Box paddingLeft={2}><Text color="subtle">{t.empty}</Text></Box>
```

- **Loading:** one muted line ending in `"…"`, no spinner glyphs.
- **Empty:** one muted line in place of the list (`"No branches match"`), never a missing section; when the head already says it, no second line.
- **Error:** whole-body failure uses wrapping plain ink + a `secondary` Refresh button; a single failed row inside a working view uses wrapping `color="error"`.
- **Pending:** one dim line, never a colored card before a verdict exists.

## 19. Per-row graph (SVG on Desktop, glyphs in terminal)

`OBS`, Desktop 88 × 60 (`git-pane` commit lanes).

```tsx
{lane && !isTerminal && 'Svg' in ui && <ui.Svg key={`lane-${x.hash}`} source={laneSvg(lane, laneCount, pitch, LANE_H)} alt={t.lane} width={laneCount * pitch} height={LANE_H} />}
{lane && isTerminal && (
  <Text key={`tl-${i}`} mono>
    {laneText(lane, laneCount).map((g, j) => <Text key={`tl-${i}-${j}`} color={g.hot ? 'suggestion' : 'subtle'}>{g.s}</Text>)}
  </Text>
)}
```

- Emit one uniform-width SVG per row, using `currentColor` with opacity for neutral lanes, `stroke-linecap="butt"`, and one allow-listed accent hex for the hot lane. Step detail across terminal widths (`48+` hash + all refs, `32–47` one ref `+n`, `<32` no graph). Cap lists well below Desktop's 2,000-node soft limit (~300 rows at ~6 nodes/row; `CODE` 6.28899 / 18.19841).
- **Never write a cubic curve (`C`) for a straight segment:** a collinear cubic (`M6 0C6 6 6 6 6 12`) strokes 2 px thicker at row ends and creates visible beads (`OBS` 5.11492 + `HARNESS`). Use `V`, `H`, or `L` whenever both endpoints share a column or row.

## 20. Localization pattern

`OBS` (runs as written across `usage-ribbon`, `git-pane`, `agents-pane`). Note: `$.settings.read({ key: 'language' })` returns Claude Code's reply language rather than Desktop's UI locale (`config.json` `locale`), so confirm whether reply language or English-only UI is preferred before localizing.

```ts
export const isSpanish = (v: unknown): boolean => {
  if (typeof v !== 'string') return false
  const t = v.trim().toLowerCase()
  return /^es(?:$|[-_])/.test(t) || ['en', 'es'].some(d => t.startsWith(new Intl.DisplayNames([d], { type: 'language' }).of('es')!.toLowerCase()))
}
async function stringsOf($: EngineInterface): Promise<Strings> {
  try { return isSpanish(await $.settings.read({ key: 'language' })) ? ES : EN } catch { return EN }
}
```

Keep `stringsOf` as a `function` declaration (arrow helpers taking `$` across files fail to load), type `ES: typeof EN`, use functions for plurals/placeholders, and pass explicit locales to `Intl` calls (engine default is `en-US`).

## 21. Redraw, toasts, safe hooks

```ts
$.clock.every(TICK_MS, async () => { $.ui.invalidate('ui.render') })                       // keep countdowns fresh
if (out.exitCode !== 0) await $.ui.toast(t.failed(clean(out.stderr).trim().split('\n').at(-1) ?? String(out.exitCode)))
on('ui.close', async ($, e, next) => { … }).catch(($, e, next) => next(e))                  // failed state writes never block close
const repo = atom({ plugin: 'git-pane', key: 'repo' } as const, null, { shape: 'repo-7' })   // bump shape when stored fields change
```

## 22. Status list in a pane (filter, marks, empty, error)

Composed from recipes 6, 7, 13, 17, and 18 (`OBS` parts):

```tsx
const mark = (ok: boolean) => (ok ? { g: '●', c: 'success' } : { g: '✕', c: 'error' })

if (err !== null) return <Box flexDirection="column" gap={1}><Text>{err}</Text><Box>{refresh}</Box></Box>
if (data === null) return <Text color="subtle">{t.reading}</Text>
return (
  <Box flexDirection="column" {...(isTerminal ? {} : { minHeight: bodyRows })}>
    <Box key="head-tests" flexDirection="row" justifyContent="space-between" marginTop="md">
      <Text size="footnote" weight="medium">{t.results}</Text>
      <Text size="footnote" color="subtle" tabular>{t.passedOf(passed, shown.length)}</Text>
    </Box>
    {'Input' in ui && (
      <Box key="f-filter" flexShrink={0} marginTop={isTerminal ? 0 : 0.4}>
        <ui.Input key="filter" placeholder={t.filterHint} value={draft} submitLabel={t.filter} onInput={keep} onSubmit={apply} />
      </Box>
    )}
    <Box key="list" flexDirection="column" flexGrow={1}>
      {shown.length === 0
        ? <Box key="empty" paddingLeft={1}><Text color="subtle">{active ? t.noMatches : t.noResults}</Text></Box>
        : shown.map(x => (
            <Box key={`row-${x.id}`} flexDirection="row" gap={1}>
              <Text color={mark(x.ok).c}>{mark(x.ok).g}</Text>
              <Box flexGrow={1} minWidth={0}>
                <Button key={x.id} plain hover={{ underline: true }} onPress={() => pick(x.id)}>
                  <Text wrap="truncate-end">{isTerminal ? cut(x.name, bodyColumns - 10) : x.name}</Text>
                </Button>
              </Box>
              <Text size="footnote" color="subtle" tabular>{x.duration}</Text>
            </Box>
          ))}
    </Box>
    <Box key="foot" marginTop="sm" flexShrink={0} flexDirection="row" justifyContent="space-between">
      <Text size="footnote" color="subtle">{readAgo}</Text>
      {refresh}
    </Box>
  </Box>
)
```

- Pair shape and color (`●` `success`, `✕` `error`) so states survive colorblind themes; verify terminal glyph rendering on a screenshot (`✔ ☑` vary across fonts).
- Match native copy (`"No results"`, `"No matches"`, `"{passed} of {total} passed"`, `"Reading…"`).
- Avoid host-reserved pane titles (`Context`, `Changes`, `Files`, `Results`, `Environment`, `Usage`, `Memory`, `Diff`, `Terminal` and Spanish equivalents)—title the pane `"Tests"` and use `"Results"` only as an inner heading.
- Open persistent panes with `$.ui.open({ id, title })` only (`focus`, `closeOnEscape`, and `holdToasts` are for transient dialogs). Cap long lists with `"Show more"`.

## 23. Small inline icon (SVG on Desktop, word in terminal)

`CODE` geometry, `HARNESS` layout (16 × 16 px centered on text line, 7.5 px gap with `columnGap={1}`; `currentColor` resolves to plain ink; `UNVERIFIED` in live app—verify on a Desktop screenshot before shipping).

```tsx
const ICON = (d: string, opacity = 1) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-opacity="${opacity}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`

const CARET_DOWN = 'M4 6l4 4 4-4'        // engine Select caret
const CHECK = 'M3.5 8.5l3 3 6-7'         // engine option check

{isTerminal || !('Svg' in ui)
  ? <Text color="subtle">{t.done}</Text>
  : <ui.Svg key={`ico-${id}`} source={ICON(CHECK, 0.6)} alt={t.done} width={16} height={16} />}
```

- Match Desktop's icon grammar: single path on a 16-unit grid, `stroke-width="1.5"`, no fills or embedded text; `stroke-opacity=".6"` gives secondary ink (`native-screens.md`). Use 16 px beside body text, 20 px in a row lead slot, 12 px inside a chip.
- Use `V`/`H`/`L` for straight segments (recipe 19), `stroke-linecap="round"` on lone icons and `"butt"` on cross-row continuous strokes. Always provide a meaningful `alt` (describing meaning, not shape), never rely on an icon alone for state or click handling (presses do not pass through `Svg`), and fall back to text in the terminal.

## Key names

Lower-case kebab with a role prefix: `sec-<id>` (section Button), `head-<id>`, `row-<id>`, `card`, `card-head`, `card-close`, `card-actions`, `a-<action>`, `q-<action>`, `x-<state>` (explain), `o-<option>` (toggle), `f-<field>`, `<mod>-toggle` (footer). Keys are what tests and `--press` target.
