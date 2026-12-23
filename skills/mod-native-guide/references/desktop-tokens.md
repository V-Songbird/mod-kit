# Desktop tokens (Claude Desktop 19.39161.7)

What a step, a role or a theme key becomes on Desktop. Every value was computed in Edge from the installed app's own stylesheets, in light and dark (HARNESS 19.39161.7), unless marked. A mod never writes these: it writes steps, roles and theme keys, and the engine emits `var(--cds-…)`. Use the page to compare a screenshot with the native look.

- One set of sizes and one set of colors is left. Older builds switched them with `data-density` and `data-cds-fizzy-lake`; both are gone, and the comfortable sizes and the second layer's colors are the root's own.
- Colors flip under `[data-mode=dark]`, or with the system's setting. `[data-size]` and `[data-step]` scopes re-set control height, icon, radius and pads inside them. An inactive window turns the accent gray.
- Heights are for a mouse. On touch a control is 32 px.
- 1 rem is 16 px on Windows; Apple's system fonts scale it by 16/17.

## Sizes

| Token | px | Mod prop that uses it |
|---|---|---|
| `--cds-pad-xs sm md lg xl` | 6 8 12 16 24 | `padding*` steps; bordered Box padding (`md lg`) |
| `--cds-gap-xs sm md lg xl` | 8 12 16 28 40 | `gap`, `margin*` steps |
| `--cds-radius` | 8 (6 in `data-size=xs`, 7 in `sm`, 10 in `lg`) | Button, Input, bordered Box; `round` adds 4 (card radius 12) |
| `--cds-radius-composer` | 14 | native only |
| `--cds-h-control` | 28 | Button, Input, Select height |
| `--cds-h-control--sm` | 28 | controls on the AbovePrompt band |
| `--cds-h-control--xs`, `--lg` | 24, 40 | native only |
| `--cds-h-control-nested` | 22 | native buttons inside a field, counters |
| `--cds-button-pad-max` | 9 | a Button's side padding on the band |
| `--cds-icon` | 20 (16 in `data-size=xs` and `sm`, 24 in `lg`) | native icons |
| `--cds-checkbox`, `--cds-switch-h` | 20 | native only |

## Type

| Role | Size px | Line px | Notes |
|---|---|---|---|
| caption | 12 | 17 | |
| footnote | 13 | 17 | |
| code | 13 | 19 | mono |
| body | 14 | 20 | default for mod text and controls |
| body in `data-size` | 14 | 20 | 13 / 19 in `xs`, 15 / 22 in `lg` (CODE 6.28899) |
| prose | 15 | 21 | assistant text |
| heading | 15 | 20 | |
| title | 22 | 28 | display face in a mod `Text size="title"` |
| display | 28 | 36 | native only |

Weights: regular 400, medium 500, semibold 580; a mod's `bold` is read as semibold. Fonts: `--cds-font-sans` (Anthropic Sans, system fallback), `--cds-font-mono`.

## Motion, opacity, layers

| Token | Value |
|---|---|
| `--cds-dur-fast` | 60 ms (hover, focus color) |
| `--cds-dur-snap` | 120 ms (tooltip, checkbox, knob) |
| `--cds-dur-base` | 200 ms (dialog, toast, collapsible) |
| `--cds-dur-sheet` / `--cds-dur-slow` | 300 ms / 450 ms |
| `--cds-ease-out` | `cubic-bezier(.165,.84,.44,1)` |
| `--cds-ease-snap` | `cubic-bezier(.32,.72,0,1)` |
| `--cds-ease-overshoot` | `cubic-bezier(.34,1.3,.64,1)` |
| `--cds-opacity-disabled` | .4 |
| `--cds-cursor-interactive` | `default` on the desktop platform: native controls keep the arrow cursor |
| z | modal 40, popover 50, tooltip 50, toast 60 |

Mod Buttons transition at `dur-fast ease-out`; reduced motion removes it.

## Colors

"ink N%" is `#0b0b0b` in light and white in dark at that strength.

| Token | Light | Dark |
|---|---|---|
| `text-primary` | `#000000e6` | `#ffffffed` |
| `text-secondary`, `text-muted` | `#0009` | `#ffffff91` |
| `text-disabled` | ink 35% | ink 35% |
| `text-accent` | `#1757ac` | `#6aabf1` |
| `text-danger` | `#a42528` | `#f49090` |
| `text-success` | `#006c10` | `#53c556` |
| `text-warning` | `#895902` | `#e49c06` |
| `text-pro` | `#5437b8` | `#a89af0` |
| `text-git-added`, `-removed` | `#1e9e3c`, `#cd2054` | `#32d74b`, `#ff2c56` |
| `text-git-merged`, `-modified` | `#8e6bd9`, `#98801f` | `#b796ff`, `#ffd014` |
| `fill-primary` / hover | `#191919` / `#3c3c3c` | `#efefef` / `#d7d7d7` |
| `on-primary` | `#fff` | `#191919` |
| `fill-secondary` / hover | `#0000000d` / `#00000013` | `#ffffff26` / `#ffffff37` |
| `fill-secondary-ring` | ink 10% | none |
| `fill-ghost-hover` / selected | `#0000000d` / `#0000001a` | `#ffffff13` / `#ffffff26` |
| `fill-field` | ink 5% | ink 5% |
| `fill-accent` / hover | `#257de0` / `#2370cd` | same |
| `fill-brand` / hover | `#ba5b3c` / `#d97757` | same |
| `fill-warning` / hover | `#fbb315` / `#e49c06` | same |
| `fill-danger` / hover | `#c83839` / `#b62e30` | `#dc3c3d` / `#c83839` |
| `fill-success` / hover | `#10a122` / `#008a17` | same |
| `on-accent`, `on-danger` | `#fff` | `#fff` |
| `bg-accent` | the accent at 12% | the accent at 12% |
| `bg-warning`, `bg-danger`, `bg-success` | the fill at 12, 12, 14% | the fill at 8, 20, 12% |
| `bg-neutral` | ink 5% | ink 5% |
| `border` | `#00000014` | `#ffffff0a` |
| `border-strong` / stronger | ink 20% / 40% | ink 20% / 40% |
| `page-bg`, `surface-0` | `#f9f9f9` | `#0b0b0b` |
| `surface-1` | `#fff` | `#191919` |
| `surface-2`, `surface-3`, `surface-panel` | `#fff` | `#1f1f1f` |
| `surface-popover` | `#fff` | `#303030` |
| `tooltip-bg` / `tooltip-fg` | `#0b0b0b` / `#fff` | `#303030` / `#ffffffed` |
| `backdrop` | `#0006` | `#00000080` |
| `chart-categorical-1..8` | `#257de0 #f47230 #00b894 #f2a600 #ee7fac #008a17 #6a4ce2 #ec4647` | `#338ced #e76624 #00a888 #d28e05 #e24d8b #0aac23 #9887ef #eb6263` |
| `chart-reference` | `#878787` | `#959595` |
| `shadow-popover` | `0 8px 24px #0000001f, 0 2px 6px #00000014` | `0 8px 24px #00000052, 0 2px 6px #0003` |
| `focus-shadow` | 1 px of `page-bg`, 1 px of `fill-accent`, a 6 px glow of the accent at 12% | same, the glow at 60% |

The native session panel's Context legend uses `chart-categorical-1` (Messages), `-2` (System tools), `-3` (MCP tools) and `chart-reference` (Other). The usage meters use `fill-accent`, `fill-warning` and `fill-danger`.

**Inside a pane every surface is the pane's own** (OBS 5.11492: a dock pane and the session panel both measure `#191919` in dark, where a dialog outside a pane keeps `#1f1f1f`). So `composerSidebarBackground` as a background gives a card in a dock pane the pane's color, and hides the rows under it; `git-pane`'s legend card reads `#191919`. As a **border** the key did not behave so on screen (`recipes.md`, recipe 2).

A hex copied from a table is right in one mode and one build only. In two months of builds `text-muted` had three values, `text-danger` in dark three, and `fill-accent` on hover two. That is the measured reason behind "theme keys, not hex".

## Theme key to token (CODE 19.39161.7)

A `color`, `backgroundColor` or `borderColor` string is resolved in this order: this table, then a fixed-hex table (rainbow and subagent colors), then ANSI names, then a literal `#hex`, `rgb()` or `hsl()`, else `currentColor`.

| Theme key | Token | Reads as |
|---|---|---|
| `text` | text-primary | main ink |
| `inverseText` | on-primary | white in light, near-black in dark. Vanishes on a native popover card |
| `inactive`, `inactiveShimmer`, `subtle` | text-secondary | value and count ink; the same gray as `dimColor` |
| `suggestion`, `permission`, `remember`, `ide`, `briefLabelYou` | text-accent | blue ink |
| `success`, `planMode` | text-success | green ink |
| `warning`, `warningShimmer` | text-warning | **brown in light mode**, amber in dark |
| `error` | text-danger | dark red in light |
| `autoAccept`, `skill`, `effortUltra` | text-pro | violet ink |
| `merged` | text-git-merged | |
| `claude`, `clawd_body`, `briefLabelClaude` | fill-brand | brand orange: not for a mod (rule 16) |
| `rate_limit_fill` | fill-accent | the meter blue: a fill |
| `rate_limit_empty`, `background`, `selectionBg` | bg-accent | pale blue: a tint |
| `promptBorder` | border-strong | 20% ink |
| `promptBorderShimmer` | border | the app's own hairline |
| `userMessageBackground`, `bashMessageBackgroundColor`, `memoryBackgroundColor` | surface-1 | |
| `userMessageBackgroundHover` | surface-2 | |
| `composerSidebarBackground` | surface-panel | |
| `clawd_background` | surface-0 | page |
| `diffAdded`, `diffRemoved` | text-git-added, -removed | |
| `diffAddedDimmed`, `diffRemovedDimmed` | bg-git-added, -removed | 20% tints |
| `diffAddedWord`, `diffRemovedWord` | fill-git-added, -removed | |

- No key gives the warning or danger **fill**. `warning` and `error` are inks that also read well as a meter's fill in both modes; the brighter amber and red need a hex with an approved entry.
- No key gives the chart palette beyond `rate_limit_fill` (the first chart color).
- For a track, use `borderColor` and `backgroundColor` of the same key: `subtle` as a border drew white, and a translucent `promptBorder` background under a round border drew a gray rim (OBS 4.4212).
- 23 keys are typed (`ThemeKey`); the rest type-check as strings. The color check also accepts four of those, which it knows to paint: `userMessageBackground`, `composerSidebarBackground`, `rate_limit_fill` and `rate_limit_empty`.

## Derived rules the engine applies

- `dimColor` on Text: the secondary ink; with a `color`, a 60% mix of that color.
- `borderDimColor`: the border color at 60%.
- An unknown color string: `currentColor`.
- Bordered Box: `1px solid var(--cds-border)` unless `borderColor` is set.
- Focus on any mod control: `--cds-focus-shadow`. Disabled: opacity .4.
