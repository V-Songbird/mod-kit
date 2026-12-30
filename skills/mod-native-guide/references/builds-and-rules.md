# Measured builds, review rules and quick tables

## What was measured, and what is installed now

| What | Build | How |
|---|---|---|
| Colors, control sizes, spacing, `Progress`, Button children and gaps | Claude Desktop 19.39161.7, engine 2.1.354 | resolved and drawn by the installed app's own code and stylesheets, light and dark (HARNESS, 2026-12-22). All 820 color and size tokens read the same in 19.56994.1 (CODE, 2026-12-23) |
| The API: elements, props, limits, events | Claude Code 2.1.354 | these pages checked against its bundled `plugin-authoring` guide and types (DOC, 2026-12-22) |
| Desktop's code | 5.11492 to 19.39161.7 | each CODE line names its build; transcript rows and agent records come from 18.19841 and engine 2.1.332. The scene size limits and SMIL timing in themes.md were drawn on 20.3155.2 (HARNESS) |
| On screen | Desktop 4.16336, 5.11492.5 and 6.28899.6 | 62 screenshots, light and dark, measured to the pixel. Nothing newer was seen on screen |
| Anthropic's mods pages | 2026-11-24 | nine pages, compared with `plugin-authoring` 2.1.330 (`doc-only.md`) |

The [Desktop preview](desktop-preview.md#desktop-preview) draws with the installed app, so its picture is never older than the app. A value here holds for the build its label names: on a newer one treat it as likely, and trust the picture. Older lines may name a compact size or a base color layer; both are gone, so those figures are history.

Every claim carries one label. Trust them in this order.

- **OBS**: seen on screen, in a screenshot or a live run.
- **HARNESS**: drawn by Desktop's own tree builder and stylesheets on a test page, outside the app, and measured. Real code, not the real app.
- **CODE**: read in the binary of the build named. Re-check after an update.
- **DOC**: stated by Anthropic's pages, the bundled `plugin-authoring` skill or its engine types (`claude-code.d.ts`), and not measured.
- **MOD**: stated in a community mod's source or README at the commit named, and not measured (`themes.md`, and rule 22 below).
- **INF**: inferred from code or records.
- **UNVERIFIED**: nobody has seen it. Never ship a look that rests on one without a screenshot.

*Project checks* and *allow-lists* in these pages mean `scripts/mod-check.mjs` and your project's approved exceptions (`--exceptions`, `--allow`).

## The contract

A mod cannot write CSS, fonts, pixels or DOM. It returns a tree of `Box`, `Text`, `Button`, `Input`, `Select`, `Link`, `Code`, `Markdown`, `Progress`, `Svg`, `Image` and `Client`, each with a closed set of props. Desktop turns that tree into its own DOM and styles it with its design tokens; the terminal turns it into cells. So "native" means two things:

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
8. **Run the checks** under [Verification](verification-and-probe.md#verification) (`scripts/mod-check.mjs`, one call), **and look at the [Desktop preview](desktop-preview.md#desktop-preview)**. A passing check says nothing about the look.
9. **Get screenshots** of the real app for what the preview cannot show, and of the terminal. Record what was and was not seen.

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

1. **Theme keys, not hex.** Each hex needs a reason per value and an entry in your project's list of approved exceptions. On Desktop a key follows light and dark; a hex cannot, since the render event carries no theme. The color check passes the 23 typed keys and four untyped ones that paint everywhere: `userMessageBackground`, `composerSidebarBackground`, `rate_limit_fill`, `rate_limit_empty`. Any other name paints plain ink and says nothing. A theme is the exception by nature: its `makeColors` inputs, message colors and `glass.tint` are raw (`themes.md`). In a mod that calls `theme.set(`, the check lists those as `theme-input` without failing, unless their file also paints a prop by name (`color={x}`); it still fails a raw color given to a painting prop, and skips the generated `make-colors.js`.
2. **Steps, not numbers, for vertical space.** `xs sm md lg xl` on the parent's `gap` or the block's margin. A number is half a line on Desktop and a whole row in the terminal.
3. **Give every row of Buttons an explicit `columnGap`** (and `rowGap="xs"` when it wraps). With none, Desktop puts 8 px between Buttons but nothing between `plain` ones, which touch (HARNESS 19.39161.7), and the terminal puts none at all.
4. **A Button's state shows in its text, not in color alone**: `◉` or `○`, `▾` or `▸`, and `dimColor` when it is off. A child `Text` keeps its own ink; a `label` beside children is then only the spoken name (HARNESS 19.39161.7). Desktop 5.11492 drew the `label` instead.
5. **An action has a `variant`**: `primary` for the one main action, `secondary` for the others; a Button with no variant draws exactly as `secondary`. `plain` is for text-like controls (rows, toggles, links) and takes `hover={{ underline: true }}`.
6. **A level is a meter of Boxes, a task is `Progress`.** A level, such as usage against a limit, is a thin round track with a fill child, never block glyphs. `Progress` is for a task moving toward done: Desktop draws its label, the percent and a square 6 px blue bar on a gray track (HARNESS 19.39161.7).
7. **Tooltips are hover cards**: a visible keyed Box with an absolute `display="none"` Box inside and `hover={{ display: 'flex' }}`. On the band and the rail the host lifts and restyles the card, so write plain `Text` in it. In a dock pane the card draws as written and needs a border, a solid `backgroundColor` and keyed rows (OBS 5.11492; `recipes.md` recipe 5). No hover `scope`: only a dock pane answers it (CODE 19.39161.7), and a scoped card on the band never opens (HARNESS 19.39161.7).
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
19. **Redraw is the mod's job.** Desktop never re-asks a site on a timer. Invalidate on the event that changes the value, and fold quick changes yourself: the types cap redraws at ten a second (DOC 2.1.354), and a transcript row is re-asked at most once a second (CODE, `engine-behaviour.md`).
20. **Stay inside the tree limits**: under 2,000 nodes and depth 32, which every build read so far draws; past its own bound the host refuses the whole answer and the site clears (CODE 5.11492 to 18.19841). Text is never refused: a tree draws its first 100,000 characters and says how much it cut (DOC 2.1.354). Cap lists at 4 to 6 rows and a "Show more".
21. **One `hotkey` per Button, unique in the site**: one digit, lowercase letter or ASCII punctuation mark (DOC 2.1.354). It fires only from inside the site, never with Ctrl, Meta or Alt, and never while the person types in a field.
22. **A redraw restarts every animation.** A tree that differs from the last one restarts each `animation`, `transition` and SMIL clock in its Svgs, which shows as a brief flash of the whole picture (MOD, garden's README, 2.1.325; the Desktop preview counts an Svg's clock from the tree's last change, HARNESS 6.28899.6). Keep motion out of a tree that changes on each tool call or tick: redraw only on the events that change the picture, carry the phase in a negative `animation-delay` (CSS) or `begin` (SMIL), and draw a finished picture under `prefers-reduced-motion: reduce`. A theme's scene adds its own limits: `themes.md`, Motion across redraws.

## Quick tables

### Spacing steps (HARNESS for Desktop, CODE for the terminal)

| Step | Desktop `gap`/margin | Desktop padding | Terminal across | Terminal down |
|---|---|---|---|---|
| `xs` | 8 px | 6 px | 1 cell | 0 rows |
| `sm` | 12 px | 8 px | 1 | 0 |
| `md` | 16 px | 12 px | 2 | 1 |
| `lg` | 28 px | 16 px | 3 | 1 |
| `xl` | 40 px | 24 px | 4 | 2 |

Desktop numbers: horizontal `n` is `n ch` (7.5 px each); a vertical margin, padding or gap `n` is `n × 0.5 lh` (10 px each); a `height={n}` is `n` whole lines (20 px each). The step is the contract; a mod never needs the px.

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
| `subtle` | the same ink as `dimColor` | dark gray | values, counts inside a pane |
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
| Buttons in a gapless row get `xs` between them | Not `plain` ones: they touch (HARNESS 19.39161.7) |
| A plain sentence stays in the sans face | One Text with a run of two spaces turns its sibling lines mono (HARNESS) |
| A hover card is what the mod drew | On the band the host strips its border, background, padding and offsets and paints a native popover (CODE, OBS). In a dock pane it draws as written, and without a background it is transparent (OBS 5.11492) |
| One key for a Box's border and its background gives one flat color | A translucent key doubles where the border lies over the background. Give the ring the surface's key (recipe 2) or put the background on a child (recipe 1) (OBS 5.11492) |
| `hover.scope` shares a hover | A scoped card never opens on the band (HARNESS 19.39161.7) |
| A toast shows for 4 s | The Code tab shows it at least 6 s (CODE, 5.11492 and 6.28899) |
| `$.session.compact` compacts | Refused as headless; use `$.command.run({ command: 'compact' })` (OBS) |
| A Button inside a `Client` is a button | Bare text on Desktop whatever its `variant` (OBS) |

## Themes

The API lives in the bundled `look.md`; what themes met on Desktop, shader budgets, sound and a shipping checklist are in `themes.md`. Settle any theme look with real light and dark screenshots and live listening.

- A scene is pure vector, with no embedded pictures or fonts. A refused scene still answers `isDrawn: true`, and only the debug log says why (DOC 2.1.330).
- An engine before 2.1.330 throws on `sound` or `style`: catch it and set the theme again without them, as `look.md` shows.
- To take a theme's colors off: `doc-only.md`, interface.
- Recoloring Claude is for a person who asks for it. Never set a theme as a side effect of another mod's job.
