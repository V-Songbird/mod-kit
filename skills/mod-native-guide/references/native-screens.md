# Native Claude Desktop, measured on screen

OBS: the only page where the **running app** was measured, native controls and mods side by side. Color runs read to the pixel in 34 captures of build 4.16336 and 17 of build 5.11492 (ten dark, seven light), on Windows at 100% scale with a mouse. The app was in Spanish, so the labels below are too. Sizes held between the two builds, and the tokens behind them are the same in 19.39161.7 (`desktop-tokens.md`), except where a line says so.

Read a box through its middle: near a round corner a scan comes out 2 px short.

## Surfaces and inks

| Thing | Dark | Light |
|---|---|---|
| Page, panel, dock pane | `#191919` | `#ffffff` |
| Sidebar; the content side of Settings | `#1f1f1f` | `#ffffff` |
| Popover, menu, dialog, tooltip | `#303030`, 1 px ring `#383838` inside | `#ffffff`, 1 px ring outside |
| Composer | `#303030`, 1 px ring `#404040` | ring `#dddddd` |
| Field fill | 5% white over what is behind it | `#ffffff` |
| Field ring (clear since 19.39161, HARNESS) | about 9% white in Settings, none to see elsewhere | `#ebebeb` |
| Card in a pane (background tasks) | `#202020` | `#f9f9f9` |
| Hairline between sections | `#252525` | `#f3f3f3` |
| Hairline under a pane's head or a dialog's title | `#353535` | `#e0e0e0` |
| Line between the session panel and a pane | `#303030` | `#e5e5e5` |
| Scrollbar thumb, 6 px | `#5e5e5e` | `#b0b0b0` |
| Primary ink: titles, row labels, Button and menu text | `#efefef` | `#191919` |
| Secondary ink: descriptions, legend names, token counts, group labels | `#9c9c9c` | `#666666` |
| Muted ink: placeholders, the count at the far end of a row | `#757575` | `#888888` |
| Link | `#6aabf1` | `#1757ac` |

A mod's `dimColor` and `subtle` draw the native secondary ink exactly. The lighter muted ink had no key; since 19.39161 the app's own `text-muted` has the secondary value, so that difference is gone in the tokens (HARNESS, not seen on screen).

Capitals are 9 px high in a panel section title, legend and group label (13 px text), 10 px in a row label, nav label and Button (14 px text), 11 px in a Settings heading (15 px text).

## Native controls

| Control | Measure |
|---|---|
| Button, default size | 28 px high, **10 px** side padding; fill 5% black, 15% white in dark |
| Two Buttons side by side | 12 px apart |
| Button, large; small action in the panel | 40 px; 24 px with 8 px padding |
| Destructive confirm ("Eliminar") | a red **tint** with red text, `#fbe7e7` with `#a42528`, not a solid red. It takes focus when the dialog opens |
| Search field, Select, filter field | 28 px high; focused, a 1 px accent ring one pixel outside and a glow that fades over 7 px |
| Switch | 20 × 36 in Settings, 18 × 33 in a menu, 16 × 29 in the panel; off is 20% ink, on `#257de0`, white knob |
| Menu item | 28 px pitch; a separator takes 9 to 10 px |
| Sidebar or Settings nav row | 32 px, 2 px apart |
| Settings row with a description | 69 px pitch |
| File-tree row; panel legend row; usage table row | 28 px; 24 px; 24 px pitch |
| Panel "Entorno" row | 32 px pitch |
| Finished background task | 44 px card, 8 px apart |
| Stop button of a task | 24 × 24, a 10 px square |
| Attention chip ("Necesita tu intervención") | 22 px, yellow tint, orange-brown text |

## Meters

| Meter | Height | Track |
|---|---|---|
| Context, stacked, in the panel | **4 px**, round outer ends, **1 px** seams in the track color | `#ededed`, `#2b2b2b` in dark |
| Usage popover; usage in Settings | **4 px**, fill `#257de0` | 10% ink, with a rim one step stronger |
| Plan limits in the `/usage` card | **8 px**, round | the accent at 12% |

Segment colors, light / dark: Messages `#257de0` / `#338ced`; System tools `#f47230` / `#e76624`; MCP tools `#00b894` / `#00a888`; a fourth group `#f2a600` / `#d28e05`; the gray group `#878787` / `#959595`; Autocompact buffer `#c2c2c2` / `#5e5e5e`. The legend swatch is 10 × 10 with a radius of about 2 and gray edges.

A mod's thin meter (`height={0.3}`) is 6 px beside those 4 px.

## Type and layout

- Panel section title: small, medium weight, sentence case, primary ink, no icon; the hairline sits 16 px in from each side.
- Legend: name in secondary ink, tokens in the same ink and right-aligned, percent in primary ink with one decimal, "—" for none.
- Diffstat: `+338` green, `−90` red, tabular.
- Tooltip with a shortcut: the label in primary ink, then the keys in secondary ink; 28 px high plus its ring.
- Badge in a menu ("Predeterminado"): a transparent pill with a 1 px line and small text.
- Dialog: semibold title, body in secondary ink, buttons at the right, Cancel first and the confirm last.
- Empty state: one centered line, or an icon, a medium line and a two-line hint in secondary ink.
- A running tool line: an animated mark, the action in secondary ink, a lighter duration.

## A mod's sites on screen

**Band.** As wide as the composer and 8 px above it, fill `#252525` or `#f3f3f3`; 40 px high with one row here, 48 px on 19.39161.7 (desktop-sites.md). Recipe 1's meter is 6 px high and 76 px wide for 10 cells, centered. Recipe 3's segments are 14 px with 1 px seams. A hovered `plain` Button takes a 28 px shade; a hovered segment lightens in dark and darkens in light.

**Lifted hover card.** 360 px wide, a soft shadow, lines of 20 px, 12 px above and below. Its left edge is the anchor's, and it sits 4 px over a 28 px Button.

**Footer chip.** 23 × 13 px for a three-letter word, radius about 4 px, 5% ink fill, secondary ink while its pane is closed; 7 px between two chips and 16 px to the model's name.

**Dock pane.**

- The host draws the head: 44 px to a hairline, the title in primary ink at 14 px, 20 px in, an expand icon and a close X at the right.
- Content starts 16 px from the pane's left edge and rows end 24 px before its right edge; the scrollbar sits in that margin.
- Rows of text or `plain` Buttons have a 20 px pitch, rows with a 24 px Svg 24 px. A `plain` Button's text starts 6 px in.
- An Input is 28 px high and 183 px wide, its text 12 px in, 8 px before the Button after it with `columnGap={1}`.
- A mod's Button matches the native fill and label and is 2 px wider on each side: 12 px of padding against 10. On the band the host makes it 10.
- A mod's section head by recipe 6, in secondary ink, sits beside the native one in primary ink.

## Four mistakes the screen showed

1. **A bordered hover card in a dock pane with no background is see-through.** Rows, fields and lines read through it. With `backgroundColor="composerSidebarBackground"` and a `key` on every row it is opaque, in both themes (recipe 5).
2. **A ring and a track in one translucent key double.** With `promptBorder` in both, the rim reads 36% white over a 20% track. Give the ring the surface's key, or paint the track on a child (recipes 1 and 2).
3. **A `■` glyph is not a legend swatch.** It has square corners and the red and blue fringes of subpixel text. Draw an Svg on Desktop (recipe 14).
4. **A straight line written as a curve has beads.** A cubic whose points lie on one line is stroked 2 px wide for 2 px at each end, so a lane shows a bead where two rows meet. Written as `V`, `H` or `L` it is even (recipe 19).

Before measuring a mod in a capture, match one literal color or string against its source: two mods can share a title and a layout.

## What these shots do not show

`variant="primary"` and a mod `Select` in the app; `$.prompt.suggest`; hover and pressed states of native Buttons; the slash popup; queued messages; a toast; the box of a panel section's head; the weight of text.
