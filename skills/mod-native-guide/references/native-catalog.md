# Native component catalog, second part

The pieces `native-components.md` does not cover: badges, info tips, fields, the model and effort pickers, tabs, accordion, coach mark, avatar, tables, cards, progress, rings and shadows, icons. Of all of them a mod can mount only `Progress`. It imitates the rest with Box, Text and Button, so read this for the look to match.

CODE, read in Desktop's renderer on 5.11492 and not seen on screen; the token names were checked again in 19.39161.7. Sizes are with a mouse. Colors: `desktop-tokens.md`.

## 1. Badge

The only small label there is: no chip, tag or pill component exists. A counter is a separate piece (`native-forms.md`).

- 22 px high, 8 px side padding, a full pill, 12 px text at weight 500, 4 px gap. One line; it may truncate.
- **Transparent with a 1 px line and colored text**: neutral in the secondary ink, the rest in the accent, success, warning, danger or pro ink. The bold kind is a solid fill with white text (dark text on yellow).
- A removable one ends in a 16 px round `X` that shades on hover. Its label is "Remove {item}".
- Smaller sizes go down to 16 px high.

## 2. Info tips and disabled reasons

- **InfoTip**: an `Info` icon of 16 px in muted ink that opens, after 300 ms on hover or focus, a bubble with the tooltip's look: 6 px radius, 13 on 18 px text, padding 8 × 6, at most 240 px wide, always on the dark tooltip surface.
- **A word that explains itself** carries a dotted underline at 45% strength and opens the same bubble. A mod's version: a `dimColor` Text with a hover card.
- **A disabled control with a reason** stays focusable and shows the reason in a tooltip. A mod's disabled Button has no such wrapper: say the reason in a line of text beside it.

## 3. Fields

- **NumberInput**: the shared field with two 10 × 16 px step buttons that appear only while it has focus. Enter commits, Escape reverts, the arrows step.
- **DateInput**: `native-forms.md`.
- **Filter combobox**: an outlined Combobox as wide as its content.
- **Mention list**: a popover at most 384 px high. Rows are menu rows: a 20 px leading slot, the label, a `caption` second text in muted ink.
- **Search**: a text field with a leading 16 px `Search` icon. No search component exists.

## 4. Model and effort pickers

- **Model**: a ghost Button with the model's name, truncated, and a qualifier such as " · Fast". A blocked thinking mode adds a 12 px `Warning` in the warning ink. The menu's rows carry a check for the current model and a `footnote` description under the name in muted ink; "Thinking" and "More models" are submenus; fast mode is a row with a switch.
- **Effort**: a ghost Button, "Effort: {name}". It opens a 220 px panel, not a list: a title in muted ink with the current level beside it, a slider with a stop per level and the lowest and highest names under its ends, an optional warning in `footnote`, and an optional switch with a description.

## 5. Tabs, accordion, tables, cards and more

**Tabs.** The default is a pill: no underline, `medium` weight, muted ink that turns primary when active or hovered, over a ghost-hover fill of radius 8. The underline kind is 28 px tall with 12 px side padding, a 1 px line under the list and a 2 px line in the primary ink under the active tab. Tabs that do not fit collapse into an overflow menu.

**Accordion.** Items parted by 1 px dividers. The header is at least one control high, body text at `medium` weight, 12 px side padding, with a caret in muted ink that turns; hover takes the ghost-hover fill and hides the divider beside it. The panel is body text in the secondary ink.

**Coach mark.** An anchored popup with an arrow: semibold title, body, actions at the right, a ghost `X` in the corner. Neutral, or on the accent with white ink. It ignores the first 300 ms of input.

**Avatar.** A circle of 20, 24, 32 or 40 px with one or two initials; the neutral kind is 10% ink. The `claude` kind is the brand fill with the brand glyph.

**Table.** Header cells are `footnote`, medium, secondary ink, over a 1 px rule at 5% ink inset 12 px at both ends. Rows are about 44 px, body text, with a divider at 5% ink that disappears around a hovered or selected row; the hovered row is one rounded bar in the ghost-hover fill, the active one 10% ink. Actions in a row show on hover, on keyboard focus or while their menu is open. A dimmed row draws at half strength. An empty table is one centered line with 48 px above and below. Its footer reads "Showing {start}-{end} of {total}".

**Card.** Radius 12, padding 16, a fill of 3% ink and no ring; hover 5%. A pressed card link shrinks by 2 px and springs back.

**Progress.** Label in body `medium`, value in `footnote`, tabular, at the right in the secondary ink. The bar is 8 px, or 4 px in its small sizes, round, on the neutral track. It fills over 200 ms; an unknown length sweeps. What a mod's `Progress` draws is different: `harness-measurements.md`.

**Spinner and skeleton.** `native-forms.md` and `codetab-surfaces.md`, section 8.

## 6. Rings, shadows and overlays

- A surface has a 1 px ring in the border color, outside it in light and inside it in dark. A popover adds the popover shadow; a small panel a lighter one.
- A field's ring is inside, and only its hover, focus and error states are strong: 20% ink on hover, the accent ring with its halo on focus, `fill-danger` when invalid.
- A warning or danger banner has an inset ring of its own color at about a quarter of its strength.
- The composer has its own ring, 12% ink in light, and radius 14.
- A hover over a selected or tinted fill is a second layer of the ghost-hover fill on top, not another color.
- Radii: a badge or small chip a quarter of its height, a control 8, a card, menu or dialog 12, the composer 14.
- In a menu, a checked row, of one or of many, shows the same accent `Check`; a submenu row ends in a 16 px `CaretRight` in muted ink and keeps its hover fill while the submenu is open.

## 7. Icons

- Icons are a font, not images, so a mod cannot name one: it draws its own Svg (recipes 14 and 19).
- Sizes: 12, 16, 20, 24, 28 and 32 px. 16 px is the inline and row icon, 12 px the caret or close of a small control, 20 px the header's.
- Strokes: 1 px at 12, 1.25 px at 16 and 20, 1.5 px at 24. A strong kind and a filled kind exist for states.
- Directional icons mirror in right-to-left languages.
- The most used are `X`, `Add`, `Check`, `Warning`, `ArrowUpRight`, `Trash`, `CaretRight`, `CaretDown`, `Info` and `Edit`: a mod's own drawing of one of those ideas should read the same.

## 8. What does not exist

No component for an empty state, a search box, a chip or a circular progress. The app draws those by hand, and so does a mod.
