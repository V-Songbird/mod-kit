# Harness measurements

What Desktop's own builder and stylesheets draw for a mod tree, measured in a browser with `getComputedStyle` and `getBoundingClientRect`.

Label **HARNESS**: the engine chunk's builder, the app's stylesheets and the site wrapper copied from the engine's own, on a loopback page. It is the real code, not the real app: the Code tab's own page CSS, the pane chrome and the schema check before the builder are not in it.

Measured on 5.11492, run again on 6.28899 (about 75 values the same), and checked against screenshots of the real app: Buttons and Inputs 28 px tall, the band card 40 px (48 px on 19.39161.7), the band meter 6 px of `#257de0`. The size and color tokens behind them were computed again on 19.39161.7 and hold (`desktop-tokens.md`); a line marked 19.39161.7 was drawn there.

**The interface font inside the desktop app is the system font**, Segoe UI on Windows, not `anthropic-sans`, which is the web's (CODE, HARNESS 6.28899). One `ch` at 14 px is 7.55 px in the system face and 8.4 px in the web's.

## Controls

| Thing | Drawn as |
|---|---|
| Button, default or `variant="secondary"` | 28 px tall, 12 px side padding, radius 8, 14 px text at weight 400, filled, no ring |
| Button `variant="primary"` | same box, weight 500, ink-filled: `#191919` with white ink, `#efefef` with `#191919` ink in dark |
| Button `plain` | at least 20 px tall, 6 px padding, radius 6, transparent |
| Button in the band, any kind | 28 px tall, 10 px padding, radius 7 |
| Button `role="dismiss"` in the band | a 28 × 28 close control at the trailing edge, muted ink |
| Input, one line | 28 px tall, 12 px side padding, 183 px wide by default, its submit Button beside it |
| Input `rows={3}` | 76 px tall, padding 8 × 12, full width |
| Select trigger | 28 px tall, padding 12 left and 8 right |
| Label of an Input or Select | secondary ink, body size, before the field |

Default and `secondary` are the same drawing. Only `primary` and `plain` differ. The fill of a default Button is 5% black in light and 15% white in dark. A `plain` Button's ink is the primary text; `dimColor` gives the secondary.

**Children of a Button** draw in place of its `label`, each Text in its own color, filled or `plain`, in both modes (19.39161.7).

## Buttons in a row

- With no gap the host puts 8 px between filled Buttons and 4 px between their wrapped lines, and nothing between `plain` ones, which touch (19.39161.7). Older builds gave none at all.
- `columnGap={1}`: 7.5 px. `gap="xs"`: 8 px.
- A row Box that holds a Button centers its text and Buttons. With `alignItems="flex-start"` it does not, and the Button sits 5.5 px lower than the text's middle.

## Type

| `size` | size / line |
|---|---|
| `caption` | 12 / 17 |
| `footnote` | 13 / 17 |
| `body` | 14 / 20 |
| `heading` | 15 / 20 |
| `title` | 22 / 28, display face |

Weights as drawn: `medium` 500, `semibold` 580, `bold={true}` 580 (it is read as semibold). `mono` is `anthropic-mono` at the same size.

A Text whose string holds a run of two or more spaces is drawn as a grid line: mono face, `white-space: pre`, `display: block`. Its sibling lines in the same column Box go mono too, including a plain sentence. Keep column-aligned text in its own Box.

## Space

| Step | `gap`, margin | padding |
|---|---|---|
| `xs` | 8 | 6 |
| `sm` | 12 | 8 |
| `md` | 16 | 12 |
| `lg` | 28 | 16 |
| `xl` | 40 | 24 |

A number: down, `n × 10 px` (half a 20 px line); across, `n × 7.55 px`. `padding={1}` is 10 px top and bottom, 7.55 px left and right.

## Borders, cards, meters

- A Box with `borderStyle` gets padding by itself: 12 × 16 px. `paddingX={1}` replaces the sides only.
- `round`: 1 px, radius 12. `single`: radius 8. `bold`: 2 px. No `borderColor`: the border token. `borderColor="promptBorder"`: 20% ink.
- Meter recipe (`height={0.3}`, round track, fill child): 6 px tall, track radius 12. The app's own meters are 4 px tall (OBS); `height={0.2}` gives 4 px (INF from the row unit).
- Meters filled with `suggestion`, `warning` and `error` read well in both modes (19.39161.7).
- Segmented bar with `columnGap={0.15}`: seams 1.1 px. The bar of recipe 2 is 6.4 px high with pieces of 4.4 px, and has not been seen in the app.
- Every color key draws the same as `borderColor` and as `backgroundColor`. An unknown key as a border falls back to the text ink; as a background, to nothing.

## Progress

The CLI lowers `Progress` to a Text line with the label and a dim figure, then a square 6 px bar at full width (CODE). Fill: `suggestion`, `#1757ac` in light and `#6aabf1` in dark, or the `color` given. The track is a visible gray in both modes (19.39161.7; it was invisible on a card before). Use it for a task moving toward done.

## Hover card

- In the band the card becomes a native popover: the popover's surface, padding 12 × 16, radius 12, at most 360 px wide, the host's ring and shadow. The mod's own border, background and offsets are gone.
- A Text in that card with `color="inverseText"` is white on white in light: invisible. Use no color or `text`.
- A card whose hover names a `scope` never opens in the band (19.39161.7).
- On screen (OBS 5.11492, dark) a one-word card is 71 × 44 px with its ring.
- In a dock pane the card stays in place. With `borderStyle="round"`, `borderColor="promptBorder"`, `backgroundColor="composerSidebarBackground"`, `paddingX={1}` and four keyed rows it is 106 px high, opaque and on top of the rows below it (OBS 6.28899, light and dark). Without the background the rows show through (OBS 5.11492). `inverseText` as the background gives the same solid card today (19.39161.7).

## Band

- The band region is a card (19.39161.7): 14 px of padding above and below, 12 px at the sides, 14 px radius, 48 px tall with one line, 5% ink fill, children 5 px apart. It scrolls after 15 lines, or at half the window's height.
- A row of text and Buttons is reshaped: the text flows left, Buttons move to the trailing edge, a `role="dismiss"` Button becomes the close control.
- `dimColor`, `subtle` and `inactive` draw one ink: 60% black in light, 57% white in dark.

## Theme keys as drawn

Read each key's color in [desktop-tokens.md](desktop-tokens.md#theme-key-to-token-code-19391617). An unknown key as `color` draws the primary text; as `backgroundColor`, nothing. A hex draws itself in both modes.

## Other

- The app draws an `Svg` as an `<img>` with a data URL at the given size. The harness skips the schema, so it cannot show a refusal, such as a missing `alt`.
- `wrap="truncate-end"` on a plain Button inside `<Box flexGrow={1} minWidth={0}>` ends in "…" at the pane edge.
- The cursor over every control is the arrow.
