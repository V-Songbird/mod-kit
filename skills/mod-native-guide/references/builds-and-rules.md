# Measured builds, review rules and quick tables

## What was measured, and what is installed now

| Thing | Measured | Where |
|---|---|---|
| Claude Desktop (Code tab) | 6.28899.6 (first read on 5.11492.5) | its renderer bundle, read and drawn on a test page; tokens rebuilt and about 60 engine values re-read on 6.28899 (2026-11-26) |
| Claude Desktop renderer (code reads only) | 18.19841.1.0 | its renderer bundle: the transcript-row asks (`mounts-and-transcript.md` section 2a), the message ids of the topic index (`native-components.md`), the Workflow, StructuredOutput and `start_session` rows (`agents-and-sessions.md`), and the command list with `/reload-plugins`; nothing drawn or seen on screen |
| Claude Desktop renderer | 18.57950.1.0, against 18.35363.2.0 and the 6.28899 tables | design tokens and stylesheet selectors compared with `scripts/mod-drift.mjs`'s comparator (2026-12-09): 9 tokens added, the dark `focus-shadow` family lost its `--cds-focus-halo` hook with the same default, 224 selectors added or removed, none named in these references. Each single-hex color row of `desktop-tokens.md` resolved by the build's main stylesheet in Edge, light and dark (HARNESS): on the layer Desktop shows, `text-muted` and dark `text-danger` changed, the rest held, and the base layer now resolves to that layer; those lines carry the new values. The Desktop preview draws the six mod-works mods on this build |
| Engine inside Desktop | 2.1.330 (first read on 2.1.325) | its binary and its bundled `plugin-authoring` types; themes, validators and limits re-read on 2.1.330; the 2.1.332 types for agents, workflows and transcript rows; the files of one Workflow run of 2.1.334 |
| Native app and mods on screen | Desktop 4.16336 and 5.11492.5; spot checks on 6.28899.6 and engine 2.1.330 | 51 screenshots, light and dark, measured to the pixel; on 6.28899.6, 11 more for the values the re-measure changed |
| Desktop preview | Loopback page, drawing and size limits: 6.28899.6, engine 2.1.330 / 2.1.332. Validator refusal rules: read in 18.19841.1.0 code; the preview runs the installed build's own validator, found on 18.19841.1.0, 18.57950.1.0 and 19.9903.1.0. On 19.9903.1.0 (2026-12-11) the preview reproduced the README's two band pictures pixel for pixel; its tokens and selectors were not compared | the installed app's own code and wire validator on a loopback page, fed live from `claude -p` or JSON ([Desktop preview](desktop-preview.md#desktop-preview)) |
| Docs pages | 2026-11-24 | the nine mods pages, compared with `plugin-authoring` 2.1.330 (`doc-only.md`) |

On 2026-11-24 the installed build was Desktop 6.28899.6 with engine 2.1.330. On 2026-11-26 its code and its test-page drawing were re-measured: the design tokens in full, about 60 engine values, and the test page's 28 trees; changes are marked "6.28899" or "2.1.330" in the references. Screenshots then checked the changed values that a screen can show: the brand fill, the danger ink, a hover card in a dock pane and the terminal's pale meter track all match the code (OBS 6.28899.6 and 2.1.330, each marked where it sits). Every other OBS value keeps its older build. Building one theme added OBS on that build for themes alone: a `Shader` over an `Svg` draws in light and in dark, the Svg's `@media` follows the mode, the glass frosts the chat column, and the shader plays live (`themes.md`). Sound, the click effect and reduced motion stay unseen there. Every px, color and behavior below holds for the build its label names. Check `$.session.version()` (or `claude --version`) and treat a value on a newer build as likely, not certain. Lines marked 18.19841 are CODE reads only: nothing on that build was seen on screen.

Every claim carries one label. Trust them in this order.

- **OBS**: seen on screen, in a screenshot or a live run.
- **HARNESS**: drawn by Desktop's own tree builder and stylesheets on a test page, outside the app, and measured. Real code, not the real app.
- **CODE**: read in the binary of the build named. Re-check after an update.
- **DOC**: stated by Anthropic's pages, the bundled `plugin-authoring` skill or its engine types (`claude-code.d.ts`), and not measured. Name the build, as in DOC 2.1.332; a claim read only from the types is DOC.
- **MOD**: stated in a community mod's source or README at the commit named, and not measured (`themes.md`, and rule 22 below).
- **INF**: inferred from code or records.
- **UNVERIFIED**: inferred, or stated and nobody has seen it where a look rests on it. Never ship a look that rests on one without a screenshot.

Where these references mention *the owner* or *project checks*, read *the owner* as the reviewer who took the verification screenshots and approves exceptions, and *project checks* as `scripts/mod-check.mjs` and your own project's checks and approved exception lists.

Desktop draws at the comfortable density with the second color layer (neutral grays, alpha inks); every px and color below is that variant unless it says compact or base. Desktop 6.28899 removed the density setting and kept only the comfortable sizes, so a compact figure is history and never applies.

## The contract

A mod cannot write CSS, fonts, pixels or DOM. It returns a tree of `Box`, `Text`, `Button`, `Input`, `Select`, `Svg`, `Link`, `Code`, `Markdown`, `Client` with a closed set of props. Desktop turns that tree into its own DOM and styles it with its design tokens; the terminal turns it into cells. So "native" means two things:

1. Pick the tree shape, steps and theme keys that the host maps to its own tokens. Never approximate a native control with glyphs or raw hex when an element or key exists.
2. Know where the host's mapping breaks, and write around it. `traps.md` is the list.

## Workflow

1. **Find the native twin.** What does Claude already draw that does this job? Look the topic up first in the topic index, "What Desktop already shows, by topic", at the top of `native-components.md`, then in the rest of that file. If Claude already shows the same information, do not draw it again.
2. **Pick the site** from the table below. One job, one site.
3. **Take a recipe** from `recipes.md` before composing your own. Each one records where it was seen.
4. **Branch on the surface** only where the recipe says so (`e.surface === 'terminal'`), and take elements from `$.ui.resolve(e)`. `'Svg' in ui` only says this engine knows the element; it is true on the terminal too, so the surface test comes first.
5. **Space with steps, color with keys, size with roles** (tables below). No raw px, no hex, no all-caps.
6. **Write every state**: loading, empty, zero, error, narrow, both themes, both surfaces.
7. **Word it natively**: sentence case, "…", curly apostrophes, the interface language.
8. **Run the checks** under [Verification](verification-and-probe.md#verification) (`scripts/mod-check.mjs`, one call), and the [Desktop preview](desktop-preview.md#desktop-preview) for a Desktop look. Tests, checks and the preview never prove a look.
9. **Get screenshots**: Desktop light and dark, and the terminal. Record what was and was not seen.

For a new control, layout or theme look nobody has approved, show three mockups first, or one sheet that compares the options, and let the person choose. Building one theme, the looks nobody asked for were undone, and the ones picked from a mockup or a comparison sheet stayed (OBS 6.28899.6). For a material or a texture, ask for a reference photo before the first draft.

## Which site

| Job | Site | Notes |
|---|---|---|
| Always-visible state, one line, above the composer | `AbovePrompt` band | One row per plugin; a quiet hook returns `next(e)` |
| A view the person opens and keeps beside the chat | `Pane` (`$.ui.open`) | Dock tile on Desktop; native close X; title is not a native section name |
| One word that opens or toggles the mod | `SessionMode` footer chip | One plain Button after the engine's tree |
| A fact that outlives a turn, no interaction | `$.ui.status` | Host prefixes the plugin name |
| Outcome of an action | `$.ui.toast` | Host prefixes the plugin name; never the only place a result lands |
| Content attached to a reply or tool call | transcript row (`AssistantMessage`, `ToolUse`) | Compose with `next(e)`; quiet until there is a result. Not every row is asked (narrations, hook notices and compaction rows never are, and a queued message is not asked while it is queued): `mounts-and-transcript.md` section 2a |
| Suggest text for the composer | Buttons that call `$.prompt.fill` | `$.prompt.suggest` answered "shown" and drew nothing on 4.16336; 5.11492 paints it, unseen |
| The whole session's colors, backdrop, sound, message style | `$.theme.set` | See Themes below; one theme per session, whichever mod set it |

Details per site, both surfaces: `desktop-sites.md`, `terminal.md`.

## Rules that decide most reviews

1. **Theme keys, not hex.** Each hex needs a reason per value and an entry in your project's list of approved exceptions. On Desktop a key follows light and dark; a hex cannot, since the render event carries no theme. A theme is the exception by nature: its `makeColors` inputs, message colors and `glass.tint` are raw (`themes.md`). In a mod that calls `theme.set(`, the color check lists those as `theme-input` without failing, unless their file also paints a prop by name (`color={x}`); it still fails a raw color given to a painting prop such as `color` or `backgroundColor`, and skips the generated `make-colors.js`.
2. **Steps, not numbers, for vertical space.** `xs sm md lg xl` on the parent's `gap` or the block's margin. A number is half a line on Desktop and a whole row in the terminal.
3. **Give every row of Buttons an explicit `columnGap`** (and `rowGap="xs"` when it wraps). The types promise an automatic gap; Desktop draws 0 px and the Buttons touch (HARNESS, CODE, OBS).
4. **A Button's state lives in its text and `dimColor`**, never in a child Text's ink: Desktop ignores it on a labelled Button (OBS).
5. **An action has a `variant`**: `primary` for the one main action, `secondary` for the others; a Button with no variant draws exactly as `secondary`. `plain` is for text-like controls (rows, toggles, links) and takes `hover={{ underline: true }}`.
6. **Meters are Boxes**: a thin round track with a fill child, never block glyphs, never `Progress`. Desktop draws `Progress` as a square bar in text ink that no native meter looks like (CODE, HARNESS).
7. **Tooltips are hover cards**: a visible keyed Box with an absolute `display="none"` Box inside and `hover={{ display: 'flex' }}`. On the band and the rail the host lifts and restyles the card, so write plain `Text` in it. In a dock pane the card draws as written and needs a border, a solid `backgroundColor` and keyed rows (OBS 5.11492; `recipes.md` recipe 5). No hover `scope`.
8. **One line, ends in "…"**: `wrap="truncate-end"` inside `<Box flexGrow={1} minWidth={0}>`. On Desktop let rows wrap with `flexWrap`; tier by column count only in the terminal.
9. **Sentence case, the host's type roles**: `size="footnote"` for secondary lines, `caption` for hints, `weight="medium"` for the selected thing. Never `bold` caps labels. Code markers and acronyms such as TODO or JSON stay in capitals; the look check knows a short list of them.
10. **Mute with `dimColor`** (band and transcript) or `color="subtle"` (inside a pane). On Desktop both draw the same ink today (HARNESS); they differ in the terminal, so keep the distinction.
11. **Every state draws**: a meter at 0 or 100%, an empty list line, a reading line, an error line with a Refresh.
12. **No silent state change, no chat spam**: a press shows its effect in the control, plus a toast when the effect is elsewhere.
13. **Dangerous actions end in the prompt**: fill the composer with the request and let the person press Enter.
14. **Never duplicate native UI**: no diff view, no context breakdown, no effort name, no workflow phase list or workflow progress, no background task list, no own close button in a pane. Look the topic up in the topic index in `native-components.md` before claiming it.
15. **Language follows the interface**, English by default, with a complete catalog per language.
16. **Keep brand names, first-party marks and the plugin's name out of UI text.** The host already adds the plugin's name to toasts, status lines and commands, and `Claude`, `Anthropic` and the first-party `✻` mark belong to the app, not a mod.
17. **Keys on everything in a list**, siblings in a Box (never a fragment), `alt` non-empty on every Svg.
18. **State in `$.state` atoms**, never module variables; a draft atom behind every Input. A `get` during a render subscribes the site, so a later `set` redraws it.
19. **Redraw is the mod's job.** Desktop never re-asks a site on a timer. Invalidate on the event that changes the value. A transcript row is re-asked at most once a second; a band or a pane as fast as it invalidates, so throttle there (CODE, `engine-behaviour.md`).
20. **Stay inside the tree limits**: under 2,000 nodes, depth 32 and 262,144 characters, or Desktop refuses the whole answer and the site clears (CODE, 5.11492 and 6.28899). Desktop 18.19841 bounds a mod's tree more widely: 160,000 entries counted through `children` and 35 levels (function `ke`), and 262,144 characters of text in each child of a top `Box` (function `pt`), both called from `Pt` (CODE 18.19841; [Desktop preview](desktop-preview.md#desktop-preview)). Keep to the 6.28899 figures, which fit inside 18.19841's bounds too (INF). The pages give larger numbers, which are the terminal's (`doc-only.md`, last section). Cap lists at 4 to 6 rows and a "Show more".
21. **One `hotkey` per Button, unique in the site**: one character `0-9a-z`. It fires only from inside the site, never with Ctrl, Meta or Alt, and never while the person types in a field.
22. **A redraw restarts every animation.** A tree that differs from the last one restarts each `animation`, `transition` and SMIL clock in its Svgs, which shows as a brief flash of the whole picture (MOD, garden's README, 2.1.325; the Desktop preview counts an Svg's clock from the tree's last change, HARNESS 6.28899.6). Keep motion out of a tree that changes on each tool call or tick: redraw only on the events that change the picture, carry each loop's phase in a negative `animation-delay`, and draw a finished picture under `prefers-reduced-motion: reduce`. A theme's scene adds its own limits: `themes.md`, Motion across redraws.

## Quick tables

### Spacing steps (HARNESS for Desktop, CODE for the terminal)

| Step | Desktop `gap`/margin | Desktop padding | Terminal across | Terminal down |
|---|---|---|---|---|
| `xs` | 8 px | 6 px | 1 cell | 0 rows |
| `sm` | 12 px | 8 px | 1 | 0 |
| `md` | 16 px | 12 px | 2 | 1 |
| `lg` | 28 px | 16 px | 3 | 1 |
| `xl` | 40 px | 24 px | 4 | 2 |

Desktop numbers: horizontal `n` is `n ch` (7.5 px each); a vertical margin, padding or gap `n` is `n × 0.5 lh` (10 px each); a `height={n}` is `n` whole lines (20 px each). The step is the contract; a mod never needs the px. The pages say step names need 2.1.299 or later (DOC).

### Text roles (HARNESS: size / line height)

| `size` | Desktop | Native use |
|---|---|---|
| `caption` | 12 / 17 px | hint under a value, key cap, counter |
| `footnote` | 13 / 17 px | section title (medium), row value, summary, legend |
| `body` (default) | 14 / 20 px | row label, button, input |
| `heading` | 15 / 20 px | user message, alert title |
| `title` | 22 / 28 px | hero number, dialog title |

Weights: regular 400, medium 500, semibold 580; `bold={true}` draws as semibold. Numbers that change take `tabular`. The terminal drops `size`, `mono`, `tabular`, and maps `semibold` and `bold` to bold.

### Color keys that are safe on both surfaces

| Key | Desktop token | Terminal dark | Use |
|---|---|---|---|
| (none) | text-primary | default ink | main text |
| `dimColor` | text-secondary | `inactive` | secondary text |
| `subtle` | the same ink as `dimColor` on the color layer (HARNESS) | dark gray | values, counts inside a pane |
| `suggestion` | text-accent | periwinkle | "on" ink, links, primary Button in terminal |
| `success` / `warning` / `error` | text-success / text-warning / text-danger | green / yellow / red | state words and marks |
| `promptBorder` | border-strong | gray | card and track borders |
| `rate_limit_fill` | fill-accent | periwinkle | meter fill (a fill, not an ink) |
| `claude` | fill-brand | orange | brand mark only |

Full maps, light and dark values, and the keys to avoid: `desktop-tokens.md`, `terminal.md`.

## Types say, the host does

The ones that cost the most time. Full list with evidence: `traps.md`. Where the pages disagree with a measurement: `doc-only.md`, last section.

| The types or docs say | What happens |
|---|---|
| Buttons in a gapless row get `xs` between them | No gap on Desktop: they touch (HARNESS, CODE, OBS) |
| `Progress` is the surface's progress bar | Desktop gets the CLI's lowering: a square bar in text ink, its track invisible on a card (CODE, HARNESS) |
| A plain sentence stays in the sans face | One Text with a run of two spaces turns its sibling lines mono (HARNESS) |
| A hover card is what the mod drew | On the band the host strips its border, background, padding and offsets and paints a native popover (CODE, OBS). In a dock pane it draws as written, and without a background it is transparent (OBS 5.11492) |
| One key for a Box's border and its background gives one flat color | A translucent key doubles where the border lies over the background. Give the ring the surface's key (recipe 2) or put the background on a child (recipe 1) (OBS 5.11492) |
| `hover.scope` shares a hover | A scoped card never shows on the band (CODE, OBS) |
| A child Text's color shows in a Button | Ignored on a labelled Desktop Button (OBS) |
| A toast shows for 4 s | The Code tab shows it at least 6 s (CODE, 5.11492 and 6.28899) |
| `$.ui.invalidate` is throttled to 10 a second | A Desktop band or pane redraws as fast as it invalidates (CODE, 5.11492 and 6.28899) |
| `$.session.compact` compacts | Refused as headless; use `$.command.run({ command: 'compact' })` (OBS) |
| A Button inside a `Client` is a button | Bare text on Desktop whatever its `variant` (OBS) |

## Themes

The API is in the bundled `look.md`; this section says what changed and what was seen. Nothing below was seen on screen here, so each part is DOC or UNVERIFIED: ask the person for a screenshot, and to listen for sound. `themes.md` adds what one theme's author saw and heard on Desktop 6.28899.6. What three shipped theme mods do beyond `look.md`, with a checklist before shipping: `themes.md`.

- History (DOC, interface page): 2.1.319 replaced `$.ui.backdrop` with `$.theme.set` and `$.theme.clear`. Before 2.1.323 a backdrop named `id` instead of `scene`, and `overrideColorScheme` sat in `backdrop` as `colorScheme`. Colors reach the Code tab from 2.1.324.
- New in the 2.1.330 bundled skill, and not in the 2.1.325 one measured here (DOC): `sound` (`ThemeSound`: an ambience and cues, numbers and never a file), `style` (`ThemeStyle`, `ThemeMessageRule`: the conversation's own rows restyled, plus four message colors that go in `colors.inputs` after `makeColors`), and a `Shader` around a scene with the `ui.pointer` event. Read `look.md`, sections Sound, Style and "A scene that answers the pointer".
- Gone in 2.1.330: the `{ image }` still ground (`ThemeImage` has no hit in the 2.1.330 types). A ground is a color, gradient or vector, or draw a scene.
- Stricter in 2.1.330 (DOC): a scene is pure vector with no embedded pictures or fonts, and plain comments; reduced motion draws it with no animation; a refused scene still answers `isDrawn: true`, and only the debug log says why.
- An older build throws on `sound` or `style`: catch it and set the theme again without them, as `look.md` shows.
- Third-party providers on Desktop 5.11492.5 or earlier keep the app's colors (DOC). To take colors off: `doc-only.md`, interface.
- Recoloring Claude is for a person who asks for it. Never set a theme as a side effect of another mod's job.
