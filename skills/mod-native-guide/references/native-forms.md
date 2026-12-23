# Native form pieces, Counter and Spinner

CODE, read in Desktop's renderer on 5.11492; tokens checked again on 19.39161.7. Sizes are with a mouse; on touch a control is 32 px.

A mod cannot draw any of these. They are here so a mod's `Input`, `Select`, counts and loading states can be judged against them.

## Size scopes

A `data-size` attribute re-sets the control tokens inside it.

| Token | base | xs | sm | lg |
|---|---|---|---|---|
| control height | 28 | 24 | 28 | 40 |
| nested control height | 22 | 18 | 20 | 28 |
| radius | 8 | 6 | 7 | 10 |
| icon | 20 | 16 | 16 | 24 |
| pad-md | 12 | 8 | 10 | 16 |
| pad-sm | 8 | 6 | 8 | 12 |
| pad-xs | 6 | 4 | 6 | 8 |

## The shared field recipe (text, number and date fields)

| State | What draws |
|---|---|
| Rest | control height, 12 px side padding, radius 8, 14 on 20 px text at weight 400; fill `--cds-fill-field` (5% ink), with no ring to see since 19.39161 |
| Hover | a 1 px inset ring in `border-strong`, only when not focused, not invalid, not disabled |
| Focus | 1 px page-colored inset, 1 px accent ring, 6 px soft glow |
| Invalid | 1 px inset ring in `fill-danger`; focused, the danger twin of the focus shadow |
| Disabled | opacity .4, no hover ring |
| Placeholder | muted ink |

A text area has the same look with 12 × 8 px of padding.

What this means for a mod: the engine's `Input` and `Select` use the same tokens (`engine-behaviour.md`, section 7), so a mod field already matches at rest, hover, focus and disabled. A mod has no invalid state: say the error in a line under the field, in `error` ink.

## Date field and calendar

- The field holds segments: the focused one is a solid accent chip with white text, an empty one is muted, separators are in the secondary ink. A 22 px ghost calendar button sits at the end.
- The popup is a popover with 8 px of padding, 6 px below the field, aligned to its start. Its head has the previous month, the title in body `medium`, and the next month.
- Weekday names are `caption`, muted. A day is a square of the control height; rows are 2 px apart; seven cells make 196 px.

| Day state | Look |
|---|---|
| Hover | `fill-ghost-hover` |
| Today, not selected | semibold, accent ink |
| Selected endpoint | solid `fill-accent` square under the number, white ink |
| Inside a range | a band in `bg-accent` from the first to the last selected column of the week |
| Unavailable | `text-disabled`, no hover |
| Keyboard focus | the focus shadow |
| Outside the month | not drawn at all: an empty cell |

## Counter

- A pill 22 px high, at least 22 px wide (a circle for one digit); two or more digits get 6.6 px of side padding. Text 12 on 17 px, weight 500.
- Caps at `99+` by default; hidden at zero; nothing for a value that is not finite. Its dot form is 8 × 8 px.
- Danger is the default: white on `fill-danger`. Neutral is the secondary ink on 5% ink, accent white on `fill-accent`, success white on green, warning dark text on `fill-warning`.

For a mod: a count is plain text, `size="caption"` or `footnote`, `tabular`, in `subtle` ink beside its label. A filled pill needs a fill a mod does not have without hex; do not fake one with a bordered Box.

## Spinner

A ring of 12, 16 or 20 px with a stroke of 1.5, 1.75 or 2 px: a `border` track and an arc in muted ink, one turn a second, still under reduced motion. Its label is read to a screen reader after 100 ms.

For a mod: there is no spinner element. A loading state is a line of text ending in "…", never a glyph animation.

## Shells

| Name | Value |
|---|---|
| Menu, combobox and popup shell | radius 12, `surface-3`, the ring and the popover shadow |
| Ring | 1 px in the border color, outside the box in light and inside it in dark |
| Popover shadow | light `0 8px 24px #0000001f, 0 2px 6px #00000014`; dark `0 8px 24px #00000052, 0 2px 6px #0003` |
| Focus ring | the focus shadow, on keyboard focus and on the first focus of a dialog |
| Composer radius | 14 px |

Switch, checkbox and radio are in `native-components.md`.
