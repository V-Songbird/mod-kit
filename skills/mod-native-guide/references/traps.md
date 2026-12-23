# Traps: where the types, the docs or common sense are wrong

Read before choosing an approach. Each line: what you would expect, what happens, the evidence, what to do.

## Types and docs versus the host

| # | Expectation (source) | What happens | Evidence | Do this |
|---|---|---|---|---|
| 1 | "A graphical surface draws `xs` between the Buttons of a row Box with no gap" (2.1.325 types, `BoxProps.gap`) | True since 19.39161.7 for filled Buttons (8 px; 4 px between wrapped lines). `plain` ones still touch | HARNESS and CODE 19.39161.7; older builds gave none | `columnGap={1}` on every row of Buttons; `rowGap="xs"` when it wraps |
| 2 | `Progress` draws any level | It is for a task moving toward done: a label line, the percent and a square 6 px bar in the accent ink on a visible gray track. Older builds hid the track, and this guide told mods to avoid it | HARNESS 19.39161.7, light and dark; DOC 2.1.354 | `Progress` for a task; a Box meter for a level such as usage (recipe 1) |
| 3 | The types say a level against a limit is "a bar of Boxes" | Right, and the native meter is round with the meter fill | DOC 2.1.332, OBS | Recipe 1 |
| 4 | A hover card draws as written | On the band and rail the host strips border, background, padding, size and offsets and paints a native popover | CODE; OBS 2026-11-09 | Plain-ink Text in the card; no reliance on your own chrome there |
| 5 | `hover.scope` lets several things share one hover | A scoped card is never lifted and never showed on the band. 6.28899 adds a scope-lighting path (`lightsHovers`) that only the dock pane turns on, so a scope may work there; the band still never lifts a scoped card | CODE (re-read 6.28899); OBS 5.11492; the dock case UNVERIFIED | One card per anchor |
| 6 | `inverseText` on a dark chip reads as a tooltip | The host's card is light: the text vanished | OBS 2026-11-09; HARNESS (white ink on a white card in light) | No `inverseText` in cards |
| 7 | `bodyColumns` is the width to lay out in | Wrong for the Desktop band (60 columns reported as under 42); right for a pane and in the terminal | OBS 2026-11-07/08 | Desktop band: one row that wraps, or whose one long word shrinks (start-band.md) |
| 8 | A Button draws its `label` | Not when it has children: they draw in its place, in their own colors, and `label` is only the spoken name. Older builds ignored a child's color | HARNESS and CODE 19.39161.7; OBS 2026-11-04 | One or the other; say the state in the glyph or word, not only in color |
| 9 | `variant="secondary"` is a distinct look | Identical to no variant: a quiet fill (5% black in light, 15% white in dark), no ring, no shadow inside a site | CODE; HARNESS; OBS (live capture: fill `#f2f2f2`, 28 px tall) | Still set it: it states intent and the terminal and future builds read it |
| 10 | `variant="primary"` draws the native primary | Ink-filled, weight 500, same box as the others | CODE; HARNESS. Not seen in the app (a toast covered the only shot) | Ask for a screenshot the first time a mod uses it |
| 11 | A Button has a tooltip, `title` or icon | No such prop | CODE (schema, validator) | Hover card (recipe 4) |
| 12 | `$.prompt.suggest` shows a suggestion | Reported shown, never drawn on Desktop 4.16336 (OBS 2026-11-03). The 5.11492 code does paint ghost text, but answers `shown:true` before the paint condition is read (`engine-behaviour.md` section 1); not seen on screen | OBS on the old build; CODE on 5.11492, not re-read on 6.28899; UNVERIFIED on screen | Buttons that call `$.prompt.fill`; treat `shown` as accepted, not visible |
| 13 | `$.session.compact()` compacts | Refused as headless in Desktop sessions | OBS 2026-11-02 | `$.command.run({ command: 'compact' })` |
| 14 | `$.prompt.submit('/cmd')` runs a command | Refused | OBS (test engine) | `$.command.run` |
| 15 | `$.ui.notify` notifies | Resolves `no-surface` in Desktop-hosted sessions | CODE 4.4212 | Toast |
| 16 | `PromptHint` is a footer site | Replacing it hides the engine's own hints. The Code tab mounts it too now, not only Cowork | CODE 19.39161.7 | `SessionMode` |
| 17 | A band is all yours | The host adds its own quiet "Turn off <name>" Button to the row of a mod installed as `<name>@<marketplace>` that the session says can be turned off. Older builds did so only for `@builtin` plugins | CODE 19.39161.7, not seen on screen | Leave the row's end free; add no off switch of your own |
| 18 | A Button in a `Client` is native | Bare text, whatever the `variant` | OBS 2026-11-03 | Bordered Box around it, or draw outside the Client |
| 19 | Link, Code and Markdown draw nothing in a `Client` (this guide, before) | They draw | CODE 19.39161.7; DOC 2.1.354 (`ClientElements`) | Use them there |
| 20 | `Text dir`/`lang` are honored | Dropped on Desktop | CODE 4.4212 | Nothing; avoid relying on them |
| 21 | `ui.open({ columns })` widens the pane | Typed for the terminal dock; Desktop UNVERIFIED | DOC 2.1.332 | Do not depend on it |
| 22 | Returning an empty Box hides a transcript row | A slot of about 15 px stays | OBS 2026-11-02 | Do not fold rows by emptying them |
| 23 | Compose the band with `await next(e)` | Since 2.1.325 the band is asked per plugin and stacked by the host | DOC 2.1.325 (types, `reference.md`); CODE (Desktop `AbovePromptList`) | Return your row, or `next(e)` when quiet |
| 24 | Read the `language` setting for the UI language (rule 15) | `language` is the reply language; Desktop's interface locale is in the app's `config.json` | OBS 2026-11-03 and 2026-11-07 (band rendered in Spanish while the app interface was English) | Published mods read `language` as a fallback; confirm desired locale source before localizing |
| 25 | Spacing steps are the same everywhere | `xs` and `sm` are 0 rows down in the terminal | CODE | Branch vertical gaps where a blank row is wanted |
| 26 | `dimColor` dims the given color | Terminal: replaces it with `inactive`. Desktop: 60% mix | CODE | Do not combine `color` and `dimColor` for meaning |
| 27 | Aligning columns with spaces is harmless | Desktop switches such Text to mono, `white-space: pre`, block; and its sibling lines in the same column Box go mono too, a plain sentence included | CODE; HARNESS | Boxes with widths; keep an aligned block in its own Box |
| 28 | A bordered Box is just a border | It brings 12 × 16 px padding on Desktop, and is 3 rows tall in the terminal | CODE, HARNESS, OBS | `padding={0}` for shapes; branch for the terminal |
| 29 | `subtle` works as a border; a translucent track under a round border is clean | White border; gray rim | OBS 4.4212 | Border and background from the same key |
| 30 | The same theme key is the same hue everywhere | `rate_limit_fill`: blue on Desktop, lavender in the dark terminal, yellow in ANSI themes; `warning`: brown in Desktop light | CODE, OBS | Keys for inks, approved hex for the two meter fills |
| 31 | Mods draw from session start | The engine starts with the first prompt; an unasked pane also needs 144 columns in the terminal | OBS 2026-11-09 | Say so in the README; nothing a mod can do |
| 32 | Alt+digit arrives as a key | On Windows Desktop it arrives as `☺ ☻ ♥ ♦ ♣` text | OBS 2026-11-07 | `prompt.edit` accepts both and returns the text unchanged |
| 33 | A control has one height | It is 28 px with a mouse and 32 px on touch: `--cds-h-control` changes with the pointer | HARNESS; OBS (28 px on screen) | Never line something up with a control by a fixed height; let the row center it |
| 34 | `dimColor` and `subtle` are two strengths | On Desktop both are the secondary ink, 60% black (57% white in dark): `subtle` is `text-secondary` in the code, and `text-muted` has the same value now. They differ only in the terminal | HARNESS and CODE 19.39161.7; OBS 5.11492 | Do not build a three-level hierarchy out of primary, dim and subtle on Desktop; use size or weight for the third level |
| 35 | A plain Button is "a native button" (types) | No fill, no ring, 20 px tall, 6 px side padding: it reads as text until hovered | HARNESS | Use it for rows, toggles and links; give an action a `variant` |
| 36 | A row with a Button aligns as you wrote it | A row Box holding a control centers its children; `alignItems="flex-start"` turns that off and drops the Button 5.5 px below the text's middle | CODE, HARNESS | Leave `alignItems` unset on rows of text and Buttons |
| 37 | A transcript row hook may take its time | While the hook is pending the native row is laid out invisible; after 5 s the row shows with its text replaced by "…" | CODE (a 5,000 ms constant, `data-engine-withheld`) | Answer transcript rows synchronously from state; never await I/O there |
| 38 | A hook may redraw `ToolResult`, `UserMessage` or `CommandOutput` freely | Those sites accept only a rewrite of the documented props; another shape is refused and logged, the row stays native | CODE (`onlyRewrites`) | Draw in `ToolUse` or `AssistantMessage`; rewrite text only in the three |
| 39 | A tall drawing in a tool result grows the transcript | The host frames it at 70vh with its own vertical scroll | CODE (`"70vh"`) | Keep result drawings short; link to a pane for the long form |
| 40 | A bordered hover card covers what is under it | In a dock pane a card with a border and no `backgroundColor` is transparent: rows, fields and lane lines read through its text | OBS 5.11492 (`git-pane` legend); HARNESS and OBS 5.11492 (dark and light) for the fix | `backgroundColor="composerSidebarBackground"` and a `key` on every row of the card (recipe 5) |
| 41 | A ring in the track's own key is invisible | A translucent key doubles where the border lies over the background. With `promptBorder` for ring and track, the rim reads `#6c6c6c` on a dark dock pane: 36% white where the track is 20% | OBS 5.11492; HARNESS | Give the ring the surface's key (recipe 2), or leave the bordered Box unpainted and put the track on a child (recipe 1) |
| 42 | A `■` glyph passes for a legend swatch | On Desktop the glyph is 10 px with square corners and blue and red subpixel fringes; the native swatch has 2 px corners and gray edges | OBS 5.11492 | Recipe 14: an Svg on Desktop, the glyph only when `e.surface === 'terminal'` |
| 43 | A mod Button equals a native Button | Same height (28 px) and fill (15% white), but 12 px side padding in a pane against native 10 px; on the band the host makes it 10 px | OBS 5.11492; HARNESS | Nothing to set; do not pad Buttons by hand to compensate |
| 44 | A straight segment can be written as a curve | In an Svg a cubic whose points lie on one line (`M6 0C6 6 6 6 6 12`) is stroked 2 px wide for 2 px at each end: a bead where two rows meet | OBS 5.11492 (`git-pane` lanes, before and after the fix); HARNESS reproduces it | Write `V`, `H` or `L` for straight segments; keep `C` for real curves |
| 45 | A capture titled like your mod shows your mod | Two mods can share a title, strings and layout, as a fork does. One read for the other gave two "engine defects" that never existed | An error made while measuring for this guide | Before measuring a mod in a capture, match one literal color or string against the source, and read `claude plugin list` for which plugin is enabled |
| 46 | `'Svg' in ui` tells the surface | It is true on the terminal too: the table a mod gets holds a fragment stub for every element the engine knows and the surface lacks. `in` only says whether this engine version knows the element (`'Progress' in ui` is false on 2.1.319, true on 2.1.325; 2.1.330 adds `Shader`, Desktop and mobile only, so `'Shader' in ui` is likely true on the terminal too, INF) | CODE 2.1.325, the wrapper that hands the table to the mod; probe under `claude plugin test` on 2.1.319 and 2.1.325 | Branch on `e.surface === 'terminal'` first; keep `'X' in ui` only as the guard against an older engine |

## Engine load and state

- Every `$` op is spelled literally as `$.noun.event(...)` at the call site. `$.session.surface?.()` and casts refuse to load.
- A helper that receives `$` is declared at the top of its file, never inside `register`; in another file it must also be a `function` declaration, not an arrow (OBS 2.1.354).
- `$.env.get` names are string literals.
- Atom keys are declared in `types/index.d.ts`; an undeclared key is refused. Bump the `shape` tag when stored fields change.
- Module variables are lost on reload and may be shared across sessions: state lives in `$.state` atoms.
- `$.store` is shared by every session: read with `isVersioned` and write with `ifVersion`, or two sessions overwrite each other (DOC 2.1.354).
- `$.fs.read` gives at most 4 MiB at once; read a larger file by `offset` and `length`. To follow a file, name it in `watchPaths` at `SessionStart` and hook `classic.FileChanged`, or refresh after `turn.complete` and after a Bash or PowerShell `tool.call` (DOC 2.1.354).
- A failed hook is skipped by the engine; `.catch` exists to answer, not to hide.
- A command name equal to another plugin's command is refused.
- Control characters in Text or Markdown are refused: clean external text.

## What the checks and tests cannot see

- The test kit runs a mod's `Client` modules and returns their trees as data, but paints nothing on any surface, so it misses a `Client` failure only Desktop shows (a JSX-factory shadow passed `tsc` and 64 tests; DOC and OBS 2.1.332).
- It drops the `key` of an Svg and of a Text, and reports `hover` beside `props`.
- Its `$` has no `$.clock`, `$.fs`, `$.ui.close`, `$.state`.
- `mod-check.mjs`'s look check does not catch: vertical numeric margins, a missing `variant`, keyless Boxes in a `.map`, Buttons passed in a variable, or copy flush against controls.
- No check or test proves a look. Every new element stays unverified on Desktop until confirmed with a live screenshot.
- A new test must fail against the base before it counts.

## Rejected approaches (do not retry without new evidence)

| Approach | Why it was dropped |
|---|---|
| Block-glyph meters (`▰▰▰ 97%`) | Read as terminal, not as Claude |
| All-caps labels (`USO`, `CACHÉ`) | The app writes sentence case |
| Round joints between bar segments | Native seams are square; read as pills |
| A border on a thin bar in a contrasting key | The bar looked white |
| Swatches with a large radius | Became circles; native is 10 × 10, rx 2 |
| Per-category bars in a context pane | Duplicated the session panel, misaligned in a proportional font |
| Raw hex palette, ad-hoc colored squares | Looked flat and foreign; replaced by native chart colors with explicit allow entries |
| A mod-drawn Close or `role="dismiss"` in a pane | The host draws its own X |
| A pane titled like a native section (`Contexto`) | Collides with the host |
| A `file:` Link or Markdown card per file | Links are public-https only; nothing draws in a Client |
| Drawing a diff, a changes list, a blame view | Repeats Desktop's Changes |
| An interactive Svg per row | One sandboxed frame per row; presses never cross |
| One shared tooltip listing every option | `scope` shows nothing; the card cannot follow the pointer |
| An inverted chip as a tooltip | Text vanished on the host's card |
| Laying out the Desktop band from `bodyColumns` | Wrong width |
| A colored card for a pending check | Read as a verdict |
| Toggle marks `❄ ☑ ✔ ❆` | Emoji form or wide cell in Windows Terminal |
| Toggle state carried by a child Text's color | Says nothing without color; older builds ignored it |
| Printing a state word the app already shows (e.g., the effort level name) | Duplicates native footer UI |
| +/- stepper that runs a command per press | Each press wrote to the chat and moved the messages |
| `$.prompt.suggest` variants | Not drawn on 4.16336 (OBS); painted in the 5.11492 code, unseen |
| Copying 40 Desktop token hex values into an Svg palette | Breaks under the other theme and color layer |
| Module-level guards and caches | Lost on reload, shared across sessions |
| Two mods wrapping `AssistantMessage` | One was deferred so they do not stack |

## Open items not yet seen on screen

Drawn in the harness or read in code, but not yet confirmed in a live Desktop screenshot: `variant="primary"`, `Select`, multi-line `Input`, `Progress`, `ui.open({ columns })` on Desktop, `Placed` / `BesidePrompt`, rail and widget pane seats, and any Cowork site. Verify any mod relying on these with a live screenshot before shipping.
