---
name: mod-native-guide
description: Measured design rules for Claude Code mods, so what a mod draws looks native on Desktop and in the terminal, plus what Anthropic's mods pages say that the bundled plugin-authoring skill does not. Use when you design, build, restyle, audit or maintain anything a mod draws (ui.render trees for the band, a Pane, the footer chip, transcript rows, status lines, toasts, a theme's colors, backdrop, sound or style), choose its colors, spacing, type or wording, troubleshoot a mod that does not load or draw, or check whether a documented promise holds on screen. Not for the hook API itself, which the bundled plugin-authoring skill covers; this skill points to it.
---

# Mod native guide

How Claude draws itself, and what a mod has to write so the host draws it the same way. It adds to the bundled `plugin-authoring` skill and never repeats it. Read that skill first for the API: its `reference.md`, `look.md`, `types/claude-code.d.ts` and `examples/`. Trust your build's types over any page and over this file.

## What was measured, and what is installed now

| Thing | Measured | Where |
|---|---|---|
| Claude Desktop (Code tab) | 6.28899.6 (first read on 5.11492.5) | its renderer bundle, read and drawn on a test page; tokens rebuilt and about 60 engine values re-read on 6.28899 (2026-11-26) |
| Claude Desktop renderer (code reads only) | 18.19841.1.0 | its renderer bundle: the transcript-row asks (`references/mounts-and-transcript.md` section 2a), the message ids of the topic index (`references/native-components.md`), the Workflow, StructuredOutput and `start_session` rows (`references/agents-and-sessions.md`), and the command list with `/reload-plugins`; nothing drawn or seen on screen |
| Engine inside Desktop | 2.1.330 (first read on 2.1.325) | its binary and its bundled `plugin-authoring` types; themes, validators and limits re-read on 2.1.330; the 2.1.332 types for agents, workflows and transcript rows; the files of one Workflow run of 2.1.334 |
| Native app and mods on screen | Desktop 4.16336 and 5.11492.5; spot checks on 6.28899.6 and engine 2.1.330 | 51 screenshots, light and dark, measured to the pixel; on 6.28899.6, 11 more for the values the re-measure changed |
| Desktop preview | Loopback page, drawing and size limits: 6.28899.6, engine 2.1.330 / 2.1.332. Validator refusal rules: read in 18.19841.1.0 code only, never run | the installed app's own code and wire validator on a loopback page, fed live from `claude -p` or JSON (Desktop preview, below) |
| Docs pages | 2026-11-24 | the nine mods pages, compared with `plugin-authoring` 2.1.330 (`references/doc-only.md`) |

On 2026-11-24 the installed build was Desktop 6.28899.6 with engine 2.1.330. On 2026-11-26 its code and its test-page drawing were re-measured: the design tokens in full, about 60 engine values, and the test page's 28 trees; changes are marked "6.28899" or "2.1.330" in the references. Screenshots then checked the changed values that a screen can show: the brand fill, the danger ink, a hover card in a dock pane and the terminal's pale meter track all match the code (OBS 6.28899.6 and 2.1.330, each marked where it sits). Every other OBS value keeps its older build. Building one theme added OBS on that build for themes alone: a `Shader` over an `Svg` draws in light and in dark, the Svg's `@media` follows the mode, the glass frosts the chat column, and the shader plays live (`references/themes.md`). Sound, the click effect and reduced motion stay unseen there. Every px, color and behavior below holds for the build its label names. Check `$.session.version()` (or `claude --version`) and treat a value on a newer build as likely, not certain. Lines marked 18.19841 are CODE reads only: nothing on that build was seen on screen.

Every claim carries one label. Trust them in this order.

- **OBS**: seen on screen, in a screenshot or a live run.
- **HARNESS**: drawn by Desktop's own tree builder and stylesheets on a test page, outside the app, and measured. Real code, not the real app.
- **CODE**: read in the binary of the build named. Re-check after an update.
- **DOC**: stated by Anthropic's pages, the bundled `plugin-authoring` skill or its engine types (`claude-code.d.ts`), and not measured. Name the build, as in DOC 2.1.332; a claim read only from the types is DOC.
- **MOD**: stated in a community mod's source or README at the commit named, and not measured (`references/themes.md`, and rule 22 below).
- **INF**: inferred from code or records.
- **UNVERIFIED**: inferred, or stated and nobody has seen it where a look rests on it. Never ship a look that rests on one without a screenshot.

The references were written in the repository where they were measured. There, *the owner* is the person who maintained them and took the screenshots, and *the project checks* are that repository's scripts. Names marked "not shipped" are files of that repository. Read them as your own project's checks and your own list of approved exceptions.

Desktop draws at the comfortable density with the second color layer (neutral grays, alpha inks); every px and color below is that variant unless it says compact or base. Desktop 6.28899 removed the density setting and kept only the comfortable sizes, so a compact figure is history and never applies.

## The contract

A mod cannot write CSS, fonts, pixels or DOM. It returns a tree of `Box`, `Text`, `Button`, `Input`, `Select`, `Svg`, `Link`, `Code`, `Markdown`, `Client` with a closed set of props. Desktop turns that tree into its own DOM and styles it with its design tokens; the terminal turns it into cells. So "native" means two things:

1. Pick the tree shape, steps and theme keys that the host maps to its own tokens. Never approximate a native control with glyphs or raw hex when an element or key exists.
2. Know where the host's mapping breaks, and write around it. `references/traps.md` is the list.

## Workflow

1. **Find the native twin.** What does Claude already draw that does this job? Look the topic up first in the topic index, "What Desktop already shows, by topic", at the top of `references/native-components.md`, then in the rest of that file. If Claude already shows the same information, do not draw it again.
2. **Pick the site** from the table below. One job, one site.
3. **Take a recipe** from `references/recipes.md` before composing your own. Each one records where it was seen.
4. **Branch on the surface** only where the recipe says so (`e.surface === 'terminal'`), and take elements from `$.ui.resolve(e)`. `'Svg' in ui` only says this engine knows the element; it is true on the terminal too, so the surface test comes first.
5. **Space with steps, color with keys, size with roles** (tables below). No raw px, no hex, no all-caps.
6. **Write every state**: loading, empty, zero, error, narrow, both themes, both surfaces.
7. **Word it natively**: sentence case, "…", curly apostrophes, the interface language.
8. **Run the checks** under Verification, and the Desktop preview for a Desktop look. Tests, checks and the preview never prove a look.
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
| Content attached to a reply or tool call | transcript row (`AssistantMessage`, `ToolUse`) | Compose with `next(e)`; quiet until there is a result. Not every row is asked (narrations, hook notices and compaction rows never are, and a queued message is not asked while it is queued): `references/mounts-and-transcript.md` section 2a |
| Suggest text for the composer | Buttons that call `$.prompt.fill` | `$.prompt.suggest` answered "shown" and drew nothing on 4.16336; 5.11492 paints it, unseen |
| The whole session's colors, backdrop, sound, message style | `$.theme.set` | See Themes below; one theme per session, whichever mod set it |

Details per site, both surfaces: `references/desktop-sites.md`, `references/terminal.md`.

## Rules that decide most reviews

1. **Theme keys, not hex.** Each hex needs a reason per value and an entry in your project's list of approved exceptions. On Desktop a key follows light and dark; a hex cannot, since the render event carries no theme.
2. **Steps, not numbers, for vertical space.** `xs sm md lg xl` on the parent's `gap` or the block's margin. A number is half a line on Desktop and a whole row in the terminal.
3. **Give every row of Buttons an explicit `columnGap`** (and `rowGap="xs"` when it wraps). The types promise an automatic gap; Desktop draws 0 px and the Buttons touch (HARNESS, CODE, OBS).
4. **A Button's state lives in its text and `dimColor`**, never in a child Text's ink: Desktop ignores it on a labelled Button (OBS).
5. **An action has a `variant`**: `primary` for the one main action, `secondary` for the others; a Button with no variant draws exactly as `secondary`. `plain` is for text-like controls (rows, toggles, links) and takes `hover={{ underline: true }}`.
6. **Meters are Boxes**: a thin round track with a fill child, never block glyphs, never `Progress`. Desktop draws `Progress` as a square bar in text ink that no native meter looks like (CODE, HARNESS).
7. **Tooltips are hover cards**: a visible keyed Box with an absolute `display="none"` Box inside and `hover={{ display: 'flex' }}`. On the band and the rail the host lifts and restyles the card, so write plain `Text` in it. In a dock pane the card draws as written and needs a border, a solid `backgroundColor` and keyed rows (OBS 5.11492; `references/recipes.md` recipe 5). No hover `scope`.
8. **One line, ends in "…"**: `wrap="truncate-end"` inside `<Box flexGrow={1} minWidth={0}>`. On Desktop let rows wrap with `flexWrap`; tier by column count only in the terminal.
9. **Sentence case, the host's type roles**: `size="footnote"` for secondary lines, `caption` for hints, `weight="medium"` for the selected thing. Never `bold` caps labels.
10. **Mute with `dimColor`** (band and transcript) or `color="subtle"` (inside a pane). On Desktop both draw the same ink today (HARNESS); they differ in the terminal, so keep the distinction.
11. **Every state draws**: a meter at 0 or 100%, an empty list line, a reading line, an error line with a Refresh.
12. **No silent state change, no chat spam**: a press shows its effect in the control, plus a toast when the effect is elsewhere.
13. **Dangerous actions end in the prompt**: fill the composer with the request and let the person press Enter.
14. **Never duplicate native UI**: no diff view, no context breakdown, no effort name, no workflow phase list or workflow progress, no background task list, no own close button in a pane. Look the topic up in the topic index in `references/native-components.md` before claiming it.
15. **Language follows the interface**, English by default, with a complete catalog per language.
16. **The plugin's name is added by the host** to toasts, status lines and commands. Keep it out of your text.
17. **Keys on everything in a list**, siblings in a Box (never a fragment), `alt` non-empty on every Svg.
18. **State in `$.state` atoms**, never module variables; a draft atom behind every Input. A `get` during a render subscribes the site, so a later `set` redraws it.
19. **Redraw is the mod's job.** Desktop never re-asks a site on a timer. Invalidate on the event that changes the value. A transcript row is re-asked at most once a second; a band or a pane as fast as it invalidates, so throttle there (CODE, `references/engine-behaviour.md`).
20. **Stay inside the tree limits**: under 2,000 nodes, depth 32 and 262,144 characters, or Desktop refuses the whole answer and the site clears (CODE, 5.11492 and 6.28899). Desktop 18.19841 bounds a mod's tree more widely: 160,000 entries counted through `children` and 35 levels (function `ke`), and 262,144 characters of text in each child of a top `Box` (function `pt`), both called from `Pt` in chunk `c5539b346` (CODE 18.19841; Desktop preview, below). Keep to the 6.28899 figures, which fit inside 18.19841's bounds too (INF). The pages give larger numbers, which are the terminal's (`references/doc-only.md`, last section). Cap lists at 4 to 6 rows and a "Show more".
21. **One `hotkey` per Button, unique in the site**: one character `0-9a-z`. It fires only from inside the site, never with Ctrl, Meta or Alt, and never while the person types in a field.
22. **A redraw restarts every animation.** A tree that differs from the last one restarts each `animation`, `transition` and SMIL clock in its Svgs, which shows as a brief flash of the whole picture (MOD, garden's README, 2.1.325; the Desktop preview counts an Svg's clock from the tree's last change, HARNESS 6.28899.6). Keep motion out of a tree that changes on each tool call or tick: redraw only on the events that change the picture, carry each loop's phase in a negative `animation-delay`, and draw a finished picture under `prefers-reduced-motion: reduce`. A theme's scene adds its own limits: `references/themes.md`, Motion across redraws.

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

Full maps, light and dark values, and the keys to avoid: `references/desktop-tokens.md`, `references/terminal.md`.

## Types say, the host does

The ones that cost the most time. Full list with evidence: `references/traps.md`. Where the pages disagree with a measurement: `references/doc-only.md`, last section.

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

The API is in the bundled `look.md`; this section says what changed and what was seen. Nothing below was seen on screen here, so each part is DOC or UNVERIFIED: ask the person for a screenshot, and to listen for sound. `references/themes.md` adds what one theme's author saw and heard on Desktop 6.28899.6. What three shipped theme mods do beyond `look.md`, with a checklist before shipping: `references/themes.md`.

- History (DOC, interface page): 2.1.319 replaced `$.ui.backdrop` with `$.theme.set` and `$.theme.clear`. Before 2.1.323 a backdrop named `id` instead of `scene`, and `overrideColorScheme` sat in `backdrop` as `colorScheme`. Colors reach the Code tab from 2.1.324.
- New in the 2.1.330 bundled skill, and not in the 2.1.325 one measured here (DOC): `sound` (`ThemeSound`: an ambience and cues, numbers and never a file), `style` (`ThemeStyle`, `ThemeMessageRule`: the conversation's own rows restyled, plus four message colors that go in `colors.inputs` after `makeColors`), and a `Shader` around a scene with the `ui.pointer` event. Read `look.md`, sections Sound, Style and "A scene that answers the pointer".
- Gone in 2.1.330: the `{ image }` still ground (`ThemeImage` has no hit in the 2.1.330 types). A ground is a color, gradient or vector, or draw a scene.
- Stricter in 2.1.330 (DOC): a scene is pure vector with no embedded pictures or fonts, and plain comments; reduced motion draws it with no animation; a refused scene still answers `isDrawn: true`, and only the debug log says why.
- An older build throws on `sound` or `style`: catch it and set the theme again without them, as `look.md` shows.
- Third-party providers on Desktop 5.11492.5 or earlier keep the app's colors (DOC). To take colors off: `references/doc-only.md`, interface.
- Recoloring Claude is for a person who asks for it. Never set a theme as a side effect of another mod's job.

## Desktop preview

`scripts/desktop-preview/preview.mjs` draws a live mod folder or a saved tree, and a theme if given, with the Claude Desktop app installed on this computer: its own `ui_render` wire validator, DOM builder, site CSS, shapers, theme applier, still ground, glass, `Shader` worker, `ThemeStyle` engine and stylesheets. It saves a PNG and a JSON measurement and diagnostic report per mode, then exits. Find the plugin's files through `${CLAUDE_PLUGIN_ROOT}`, or resolve `../../` from this file, and put that folder in place of `<plugin root>`. It needs Node.js 22.4 or later, for its built-in `WebSocket`, and Edge, Chrome or Chromium (`PREVIEW_BROWSER` names another).

```bash
# Live mod or theme (no scratch test needed; 0 model tokens):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --cwd . --crop --shots <dir>

# Interactive flow (open a pane from the footer chip, filter an input, hover a button):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --cwd . --press roadmap-toggle --input search=auth --hover Refresh --crop --shots <dir>

# Saved tree or timeline from claude plugin test:
node "<plugin root>/scripts/desktop-preview/preview.mjs" --tree tree.json --site band --crop --shots <dir>

# Every tree a test mounts (claude plugin test, 0 model tokens):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --test ./my-mod/hooks/agents.test.tsx --crop --shots <dir>

# A sequence of transcript rows, each asked of the mod (0 model tokens):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --site transcript --from-jsonl <session.jsonl> --last 30 --shots <dir>
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --site transcript --rows rows.json --shots <dir>
```

- `--plugin <mod dir>`: copies the mod to a temp folder, starts `claude -p` over `stream-json` with `--setting-sources project` and no user message (zero model turns, zero token cost), attaches as a `desktop` surface, runs `session.start` and `session.attach`, answers `$.prompt.fill`, `$.prompt.suggest` and `$.ui.copy`, auto-discovers open `Pane`s, the hooked site and any standing `Theme` (`colors`, still ground, `Backdrop` `Svg` or `Shader`, `style`, `sound`, `overrideColorScheme`), and renders the real wire tree (CODE, HARNESS, CLI 2.1.332 and Desktop 6.28899.6). `--cwd <dir>` lets a read-only mod inspect a workspace; `--pane <id>` picks a pane; `--props <json|file>` overrides the site's input props; `--no-shader` draws a Shader theme's still `Svg` instead of the worker. A listed pane draws at the `rail` site when its `placement` is `rail`, and at the dock `pane` site otherwise, a `widget` too, as Desktop 18.19841 asks one; the placements and edges a 2.1.332 engine lists, and so whether a rail pane is found, are UNVERIFIED (`references/desktop-sites.md`, Pane).
- `--press <key>`, `--input <key=text>`, `--submit <key[=text]>`, `--select <key=value>`, `--pointer <x,y>`: repeatable in `argv` order with `--plugin`. Each drives the real hook (`ui_press`, `ui_input`, `ui_select`, or `ui_message` backdrop click) before rendering. Add `--step-frames` to capture `frame-0000`, `frame-0001`, … across the steps. `report.live` records `panes`, `toasts`, `statuses`, `logs`, `promptFills`, `promptSuggestions`, `copies` and `actions`.
- `--site pane|rail|band|footer|message|tool|theme|transcript`: dock `Pane` (default for `--tree`), 317 px session-panel `rail` `Pane` (`liftsHoverCards: true`), `AbovePrompt` `band` (`liftsHoverCards: true`), `SessionMode` `footer` chip strip, `AssistantMessage` (`message`), `ToolUse` (`tool`), `theme` (a conversation specimen with `UserMessage`, `ToolUse`, `AssistantMessage` heading, prose, link and code block, auto-selected when `--plugin` sets a theme and hooks no UI site), or `transcript` (a sequence of rows, below).
- `--hover <key|text|selector>`: moves the browser pointer onto the matching control or hover anchor, waits 80 ms (`--cds-dur-fast` is 60 ms) plus two frames so hover fills and lifted `popover="manual"` or dock CSS hover cards open, and re-measures `hoverCards` and `buttons` (HARNESS 6.28899.6).
- `--crop [padPx]`: clips each PNG to the rendered site (plus any open popover) with `padPx` margin (24 by default), so a 40 px band or 28 px footer chip is legible without full-window whitespace.
- `--tree <file>`: a tree as the test kit prints it, or `{ "tree": … }`. Without `--plugin` or `--tree`, a sample mod draws (or the conversation specimen on `--site theme`). Use `--test`, `--tree` or `--timeline` when the state needs mocked turns, token counts or clocks from `claude plugin test`, and `--test` to fire a session trigger and see each effect it has.
- `--test <file>`: one `*.test.ts` or `*.test.tsx` file of a mod; needs `--shots`. It copies the mod (the nearest folder above the file with `.claude-plugin/plugin.json`) to a temp folder, keeps only that test file there, rewritten so its `test` hands the body a `$` whose `ui.mount` records each mount, and runs `claude plugin test` on the copy (no model turn). Each mount is captured once, at its last state: when the test unmounts it, or when the test body ends; to draw a middle state that no trigger causes, such as a clock advance or a press, mount again there. Each `desktop` mount draws at its site (`Pane` as `pane`, or `rail` when its `placement` is `rail` or is `widget` with `anchoredEdges` `[]`, and none when it is any other `widget` or `inline`, by the placement of its last `redraw` with props, else of its mount; `AbovePrompt` as `band`; `SessionMode` as `footer`; `AssistantMessage` as `message`; `ToolUse` as `tool`), with the page's own site geometry as `--tree` uses, so widths can differ from the test's props. All trees render in light and dark in one browser session. A mount on another surface, of another component or seat, or refused by the kit is listed as not drawn, with the reason; a tree line of the test's output that is not JSON is skipped with a warning. A tree shot that reports `timeout`, because its page had not yet set `window.__donePromise` and was not done within 30 s, is taken once more; a page that set it is awaited without a limit, and the contact sheet is never taken again. It first removes the `tree-*`, `contact-sheet*` and `trees.json` files an earlier run left in the `--shots` folder, then saves `tree-<n>-<mode>.png` and `.json`, `trees.json` (each tree's test name, site, component, files, status and diagnostic codes, and the mounts not drawn) and `contact-sheet.html` with its `contact-sheet.png`, or `contact-sheet-1.png`, `contact-sheet-2.png`, … in bands of at most 4,096 px when the sheet is taller. A test that throws still draws its trees. When the kit stops a test at its time limit (`timeoutMs`, 5000 ms by default), each mount still open draws as it stood 500 ms before that limit, marked "read before its time limit"; a mount never read is listed as not drawn. A failed test makes the run exit 1 with the test's output; a run of `claude plugin test` past 300 s, or under way when the preview gets SIGINT (Ctrl-C) or, on macOS and Linux, SIGTERM, SIGHUP (a closed terminal) or SIGQUIT, is stopped with every process it started: on Windows through `taskkill`, on macOS and Linux as its own process group, which a process that left the group outlives. The temp copy is then removed; another signal during that cleanup waits for it. The suite tests the process-group path on Linux only, as CI runs Linux and Windows, so on macOS it is untested. A SIGKILL to the preview runs no handler, so the test run keeps running and its temp copy stays. The trees are the test kit's data, not the wire's: the kit drops Svg and Text keys. It takes `--theme`, `--settings`, `--modes`, `--size`, `--crop`, `--hover` and `--reduced-motion`, and refuses `--plugin`, `--tree`, `--site`, `--timeline`, `--times`, `--shader`, `--rows`, `--from-jsonl`, `--last` and the action flags. (CODE `preview.mjs`; HARNESS 18.19841.1.0 with CLI 2.1.333.)
  - Steps: the rewritten `$` also makes a step of each call to `$.session.compact`, `start`, `end` and `measure`, `$.turn.start`, `step` and `complete`, `$.tool.call`, `$.agent.spawn`, every `$.classic.*` event and `$.ui.render`. A step settles when its call does; a `turn.step` stream settles when the test has read it to the end. It records the trees mounted and not yet unmounted, as they stand then; every `$.theme.set` and `$.theme.clear` the mod made during the call, with the test's answer or the error the mod got; and, for a `desktop` `ui.render` of `UserMessage`, `AssistantMessage`, `ToolUse`, `ToolResult` or `ToolGroup`, the tree the mod returned. The theme calls are heard by hooks the preview registers above the test's own (OBS 2.1.333), so the test still answers them with its own `on('theme.set')` and `on('theme.clear')`. A theme call made while no trigger runs becomes a step named `outside a trigger`. A step still running when the test ends is marked unsettled; one running 500 ms before the time limit is read then.
  - What a step draws: each mounted `desktop` tree that changed since it was last read, and every such tree when the step changed the theme, drawn with that theme; a `theme` conversation specimen with the look as the step left it (an answer of `isDrawn: false` or an error leaves the look as it was; a scene is noted, not drawn); and a `transcript` column of every row the test has asked so far, settled as `--site transcript` settles them and shot whole, never cropped. A root `engine` node draws as the native row with the props the test asked, because the kit returns the same `engine` node for a row the mod passed on and for one whose props it rewrote (OBS 2.1.333). A `session.compact` the test's hook did not skip adds Desktop's own compaction line to the next transcript column, as a row Desktop never asks a mod for. A step that changes none of these is listed as `no visible effect`.
  - What it saves: stdout prints `step <n> <trigger> (<detail>) in <test>: <sites>` for each step, or `no visible effect`, with `refused` and `unsettled` when they apply. `trees.json` lists the steps under `steps`, and each step picture as a tree with its `step` number. The contact sheet draws the mounts first, then a Steps part: each step in order, with its trigger, its theme calls, the rows it asked and their states, the mounted trees it left unchanged and its notes, then its pictures. A test that mounts nothing and fires no trigger is refused with its output. When the preview cannot register its theme hooks, the run warns that the test's theme calls are not recorded and still draws the rest. Which triggers a test can fire, and where each effect shows: [Triggers a test can fire](#triggers-a-test-can-fire). A step's pictures are HARNESS; the painted look still needs a screenshot of the app.
- `--site transcript` with `--plugin` and one of `--rows <file>` or `--from-jsonl <session.jsonl>`: draws a column of transcript rows in order, so a fold that empties some rows and summarises others shows with the rows it leaves, the withheld rows and the rows no mod is asked for. It asks the mod's hooks for each row one at a time, in order, as a `ui_render` of the row's component with its requestId as the instance, and waits 5 s for each, Desktop's withhold timer (CODE 18.19841, chunk `c2719cf1b`). Each row is asked once; a fold that would change an earlier row after a later one arrives is not re-asked. It prints `row <n> <component> <requestId>: <state>` per row and takes `--theme`, `--settings`, `--modes`, `--size`, `--cwd`, `--no-shader` and `--reduced-motion`; it refuses `--tree`, `--timeline`, `--times`, `--shader`, `--frames`, `--click`, `--measure`, `--step-frames`, `--video`, `--pane`, `--props`, `--hover`, `--crop` and the action flags. Those flag errors and an error in the rows file or transcript come before Desktop is looked up; an unreadable `--theme` or `--settings`, or a `--plugin` folder with no manifest, is found after. A `--timeline` file whose `site` is `transcript` is refused too. A `Shader` theme draws its still `Svg`. Each mode's PNG holds the whole column, in bands of at most 4,096 px (`preview-<mode>-1.png`, … when taller), and `preview-<mode>.json` lists each row's `state`, frame, `wire` and box under `rows`.
  - `--rows <file>`: `[...]` or `{ "rows": [...] }`. A row is `{ "component", "requestId"?, "props" }`, with a component of `UserMessage`, `AssistantMessage`, `ToolUse`, `ToolResult` or `ToolGroup` and its props as the 2.1.332 types give them, or `{ "native", "text"? }` with `narration`, `hookNotice`, `compaction` or `queued` (a send still queued), the kinds Desktop 18.19841 never asks a mod for (`references/mounts-and-transcript.md` section 2a). A row without a requestId takes `row-<index>`; one requestId serves one row per component. A row that names both a component and a native kind is refused, and so is a `ToolGroup` whose `props.calls` is not a list of objects.
  - `--from-jsonl <session.jsonl> [--last <n>]`: builds the rows from a session transcript with the rules of `scripts/transcript-rows.mjs`, then keeps the last `n` rows (rows, not turns; 30 by default, 1 to 500). A prompt asks `UserMessage` (`origin` `composer`, `isExpanded` true); text asks `AssistantMessage`, `isFirstOfReply` on the first after each prompt; each tool call asks `ToolUse` with its result's output and error; a lone finished call also asks `ToolResult`; a run of two or more calls asks one `ToolGroup` after the run, as `group:<first id>`. A queued command in a saved transcript was delivered, so when its text is a prompt (it holds no `tool_result` block and is not engine-written) it asks `UserMessage` like one, as `references/mounts-and-transcript.md` section 2a gives a delivered queued send; whether Desktop rebuilds a user item from that record, and with which `origin`, is UNVERIFIED. Narrations, hook rows, compactions and a queued command whose text is no prompt, or that has none, are native rows. A hook row after one tool call or more takes no row and does not count toward `--last`, as Desktop's roll-up table rolls a plain `hook_notice` item into the tool run before it (CODE 18.19841, chunk `c5da7eb42`); `scripts/transcript-rows.mjs` still counts it as `hookRow`. That a saved hook record becomes such an item is UNVERIFIED, as that chunk builds them from other records, and a notice with a warning or a recap stands alone there, which a saved record does not tell apart (UNVERIFIED). Text and prompt rows take `<record uuid>-<block index>` as requestId, which is not Desktop's own item id (UNVERIFIED), so a mod that reads the id's format can answer otherwise in the app.
  - Row states: `drawn` (any tree but an `engine` node with ref 0, a string included: drawn in Desktop's row frame by the app's builder, with the answer's props when it rewrote them and the native row in a slot where the tree's first `engine` node sits), `native` (an unhooked session or an `engine` node with ref 0; the row's own props, since Desktop applies rewritten props only to a drawn row), `withheld` (the native row with "…" as its text, in a `data-engine-withheld` wrapper) and `not asked` (a native-only kind). A row is unanswered when no answer comes within 5 s, the CLI refuses the ask, the answer holds no tree, or Desktop's wire validator refuses the tree, a string root included (CODE 18.19841, `Pt` in chunk `c5539b346`): each reaches Desktop's answer store as no answer (CODE, same chunk), so the row keeps its own props, not those the answer rewrote. An unanswered `AssistantMessage`, `UserMessage` or `ToolResult` is `withheld` when an earlier answered row of the same component said it was hooked, and `native` otherwise; an unanswered `ToolUse` or `ToolGroup` is always `native`, as their rows have no withheld state (CODE 18.19841, `withEngineMessageRow`, `withEngineToolRow` and the group footer in chunk `c2719cf1b`). Desktop gives up on a component at its second unanswered row while no answer of it has been accepted, and after an accepted answer that says it is not hooked: it asks none of its later rows, which stay `native` with their own props and `not asked: …` as the reason (CODE 18.19841, `ci` and `xi` in chunk `c5539b346`). Desktop asks again once the mod invalidates a row of that component (`Ri`, same chunk), or when its store drops the session's marks (`ki` and `Mi`, triggers not traced); the preview models neither. The preview still asks those rows of the mod and drops their answers. That Desktop knows a component is hooked from the answers of the rows before is INF: rows that mount before any answer, as a reopened session's do, stay native. The printed `row` line and `live.rows` give each row's state and, for an unanswered one, why; the page then checks every answered tree, a native one included, with the wire validator and the props the row draws with, and settles the rows from those answers, so `rows` in `preview-<mode>.json` holds the state drawn, with a `WIRE_TREE_REFUSED` diagnostic for a refused tree, and a row whose state that changed is printed again with `after the page's wire check`. The wrappers, the 5 s timer, the "…" text, the slot named after the `engine` node's ref and the drawn test are CODE 18.19841 (`withEngineMessageRow` in chunk `c2719cf1b`, whose drawn test is `t.type!=="engine"||t.ref!==0`, from chunk `c5539b346`). How an unanswered row looks in the app is UNVERIFIED; `references/mounts-and-transcript.md` section 2a lists the screenshots that would settle it. To hide a row, answer an empty `Box`. That a `ToolResult` tree of its own draws although the spec has `onlyRewrites` (which there only decides whether rewritten props apply) is INF from that chunk, and the `ToolUse` row, which shows an `engine` root's native row in place rather than in a slot, is drawn here as a message row is. The frame is Desktop's `eS` (no height limit) for user and assistant rows and `gS`, the 70vh frame, for `ToolResult` (CODE 18.19841); `ToolGroup` takes the 70vh frame and draws after its native group line (CODE 5.11492); the `ToolUse` frame was not traced. A `ToolResult` frame that holds an `engine` node and no ink is hidden, and a `ToolGroup` frame without ink is hidden.
  - Native rows are plain stand-ins (a bubble, prose, a tool line, a muted line), never Desktop's own components, which need the app's providers, as its `Markdown` leaf did (HARNESS 6.28899.6); their heights differ from the app's. Each sits in a wrapper with Desktop's `display: contents`, as the app writes it, so a wrapper draws no box. A gap between rows therefore comes from the list around them, and an empty frame that is not hidden takes a gap of its own. On the preview page, whose list gap is its own 20 px, such a frame drew a double gap (a stub CLI, not a real mod); that Desktop shows the same is INF, since its transcript list gap was not traced.
  - Privacy: `--from-jsonl` reads only the session file named. Each row's text goes to the mod's hooks in the local `claude -p`, to the page on `127.0.0.1`, and into the PNGs. The JSON reports list rows by id, state and box, and their diagnostics and `live` record can quote text the mod drew or sent. Read the PNGs and reports before sharing them.
- `--theme <file>`: the `$.theme.set` argument (`colors`, `backdrop` still ground or scene, `overrideColorScheme`, `style`), plus an optional `backdropTree` `Svg`. Merged over `--plugin`'s theme when both are given.
- `--settings user`: this computer's Desktop look: mode, interface font, contrast, language, and the palette the app keeps for the active mod theme. It reads a fixed list of keys and never the account ids or tokens in the same files.
- `--modes light,dark`, `--size 1628x1348`; when a theme sets `overrideColorScheme` to `light` or `dark` and `--modes` is omitted, that mode is used. Without `--shots` it serves `http://127.0.0.1:4173/preview.html` for the browser pane.
- `--timeline <file>`: `{ "site", "frames": [{ "t", "tree"?, "theme"? }] }`, `t` in ms on the mod's clock. A frame gives only what changed; the rest carries over. It saves `frame-<n>-<mode>.png`, a report per frame, and `frames.json` with each frame's hash and the clocks read back.
- `--times 0,250,500`: frames of the `--plugin`, `--tree` and `--theme` given, at those times.
- `--reduced-motion`: draws with `prefers-reduced-motion: reduce`. Without it the preview sets `no-preference`, never the computer's setting.
- `--video`: joins each mode's frames into `video-<mode>.mp4`, each frame held until the next one's `t`, with `ffmpeg` from the PATH. Without `ffmpeg` it says so and keeps the PNGs.
- `--shader <mod>` (or `--plugin <mod>` on a `Shader` theme), with optional `--frames 0,30,60`, `--click x,y,tMs[,holdMs[,upX,upY]]` or `--measure <ms>`: plays the `Shader` in Desktop's own worker, steps deterministic frames, simulates a press/release and computes `shader.click.pointer`, or measures real-clock `msPerFrame`, `fps`, `sharpness`, `rests` and `stops` beside `claude plugin validate`'s static estimate.

### Diagnostics and wire check in `preview-<mode>.json`

Read `preview-<mode>.json` (and stdout's `diagnostics <mode>:` line) on every run before looking at pixels:

- `wire`: runs the installed Desktop's own `ui_render` validator and per-node schema check when the locator finds them, and counts the tree against the size limits read in 6.28899.6: `< 2,000` nodes including strings, `Select` options and `Markdown` pressable links, depth `< 32`, `< 262,144` chars, nesting `<= 66` (CODE 6.28899.6). When a validator ran, its answer decides what draws, and those figures only warn. On 18.19841.1.0 the locator finds the mod validator (function `Pt` in chunk `c5539b346`), whose own bounds are wider, so a tree past the 6.28899.6 figures can still draw (CODE 18.19841). Its diagnostics:
  - `WIRE_TREE_REFUSED` (error): a validator ran and refused the tree though it is within the 6.28899.6 figures, for example a `div`, `span` or `b` node (CODE 18.19841). Desktop would clear the site; on `--site transcript` it takes the row as unanswered.
  - `TREE_LIMIT_EXCEEDED`: the tree is past the 6.28899.6 figures (CODE 6.28899.6). A warning when the installed validator accepted it; an error when it refused it; an error saying only the 6.28899.6 limits were counted when no validator ran, since whether the installed Desktop draws it is then unknown.
  - `WIRE_NODE_DEGRADED` (warn): Desktop degrades a node to a fragment, for example an `Svg` with no `alt`, with children or with a prop its schema does not list, or `> 500` `Select` options (CODE 18.19841). An empty or whitespace-only `alt` does not degrade there: the schema reads `alt` as a trimmed string with no minimum length. It can appear together with a `TREE_LIMIT_EXCEEDED` warning, when the validator accepted a tree past the 6.28899.6 figures and degraded one of its nodes.
  - `report.drawn`: present only when the validator refused the tree. The site is then drawn empty, as Desktop clears it (CODE 18.19841). On `--site transcript` a refused row is unanswered instead, as the row states above say.
  - `report.wire.unavailable`: a string saying why no validator ran, also on `--site theme` without a tree. The run then prints it, counts only the 6.28899.6 figures and draws the tree as given, so a tree Desktop refuses can still draw here. On 18.19841.1.0 the locator finds the validator, so it does not appear there (HARNESS 18.19841).
  The refusal rules of Desktop 18.19841.1.0 for a mod's `ui.render` tree (CODE 18.19841, function `Pt` in chunk `c5539b346`, read from code): it refuses a tree with more than 160,000 entries counted through `children` (nodes and strings), more than 35 levels below the top node, with a node object used twice, or with a `div`, `span` or `b` node anywhere; then the schema's `safeParse` runs, where the generic node is any `type` with `children` and a node that fails its own type's schema degrades to a fragment (an `Svg` `source` of 1 to 131,072 characters, a required `alt` string with no minimum length, a `Link` `href` up to 2,048, at most 500 `Select` options; `Svg` and `Client` are strict objects, so a node, `props` or `client` key their schema does not list degrades them, and so does any `children` on them); last, it refuses the tree when its props or the tree measure past 2,280,000 written units or props past depth 99, or when one child of a top `Box` (or a top node of another type) measures past 262,144 characters of text (strings and text props such as labels and `alt`, not an `Svg` `source`; function `ft`).
  A Client module's render answer (function `Nd` in chunk `c2719cf1b`, called from `De`; CODE 18.19841, read from code) has its own, other rules, which do not apply to a mod's `ui.render` tree: the answer is refused above 262,144 characters; a size pre-check (`Md`) refuses past 20,000 objects with a `type` key, 32 typed levels below the top node or nesting 98; its schema's generic node is `Box` or `Text` only, with a Button, Input or Select `key` of 1 to 256 characters and a `Select` option `value` up to 16,384. Last, a composition check (`Dd`) runs only when the tree holds at least one `Box` with a `blur` prop; with none it returns `"none"` and refuses nothing. With one, it refuses the tree when any node is an `engine` node or carries `onHostPress` or `menu`, when there are more than four blur Boxes, when a blur is not a number from 0 to 4, sits inside another blur or has no absolute `Box` as itself or a child, when content under a blur is not a `Box`, `Text` or non-interactive `Svg` or has `overflow` hidden, when a blur or its content scrolls across or has a hover display, and in the `AskUserQuestion`, `BesidePrompt` and `Theme` sites at all.
- `diagnostics`: automated DOM and theme checks after layout: `TOUCHING_BUTTONS` (buttons `< 2 px` apart on one row), `HORIZONTAL_OVERFLOW` (element spilling past the site width), `ACCIDENTAL_MONO_GRID` (multi-space text triggering Desktop's mono grid rule), `TRANSPARENT_PANE_HOVER_CARD` (dock hover card with alpha-0 fill), `UNLIFTED_HOVER_CARD` (scoped hover card not lifted on band/rail), `ZERO_SIZE_ELEMENT`, `LOW_CONTRAST_TEXT`, `GLASS_TINT_UNSUITED` (Desktop dropped `glass.tint` because its luminance missed `>= 0.179` in light or `<= 0.179` in dark), `INVALID_STILL_GROUND`, `BACKDROP_SCENE_REFUSED` (`> 131,072` chars or disallowed SVG content), `THEME_STYLE_INVALID`, `THEME_STYLE_CONTRAST_REFUSAL` (a `ThemeStyle` rule fell under 3:1 contrast and reverted to app colors), and `LEAF_NOT_DRAWN` (`Code` and `Markdown` nodes the preview did not draw, listed in `leaves` by type and key: the PNG shows their source text, whose size moves `region`, the crop and what follows it, and no other check judges it, so ask the person for a screenshot).

For states that depend on mocked turns, token usage or advancing `mock.clock` (`claude -p` starts with an empty transcript), write a test of the mod and draw it with `--test`: take `const clock = mock.clock(on)`, walk `await clock.advance(ms)`, `await $.turn.start({ text, turnId })`, `await $.turn.complete({ answer, durationMs, isAborted: false, turnId, reason: 'answer' })`, and `on('agent.list', () => ({ value: [agent] }))`, and mount the site at each step you want drawn. Each trigger that changes a mounted site draws it again, but a mount's own picture shows its last state, so the state before the first trigger is drawn only by a mount of its own that the test unmounts before that trigger. For agent, workflow and session mocks, take real-shaped payloads from `references/agents-and-sessions.md`. To step one site through time with every animation paused at each frame's `t`, save the same trees as a timeline, `{ site, frames }`, for `--timeline`.

In a frame, every animation is paused at its time before the shot: SMIL with `pauseAnimations` and `setCurrentTime` in each Svg, CSS with `getAnimations` and `currentTime`, in the page and in every frame, the sandboxed ones too. A clock that reads back another time fails the shot. A tree that differs from the one before is a redraw, and a redraw restarts every animation (`references/themes.md`), so the Svg clock counts from the tree's last change. In single-shot mode a theme's scene uses Desktop's still site so two runs give identical bytes; under `--times` or `--timeline` without `--reduced-motion` it uses Desktop's moving site when the scene is accepted, so scene animations step too (CODE, HARNESS 6.28899.6).

An Svg without `isInteractive` is an image, and no script can pause an image's clock. In a frame the preview redraws each one as a sandboxed document of the same box, which is not the app's own path. At a still state it gave the same bytes as the app's image, in light and dark (HARNESS). `--reduced-motion` reached every frame, and it changes only what the scene's own CSS or the app does with that setting. An interactive Svg with no `width` drew 300 px wide, the default width of the frame it sits in (HARNESS). A timeline frame shows no `Shader`.

Each run reads the app's `ion-dist.asar` into a cache under the system temp folder, reuses the located bundle index across runs while the build and locator match, and refuses a cache inside a Git work tree. Never copy that cache, or anything from it, into a repository or a mod. It finds every piece by stable strings; when a Desktop update moves one, it fails with that piece's name. Verified on the Microsoft Store install of Desktop 6.28899.6 on Windows. The macOS path, a non-Store install and Linux are not verified; pass `--asar <path>`.

What it proves is HARNESS, never OBS. On 6.28899.6 it reproduced the owner's captures where they could judge: Input 183 px, Buttons 28 px with the same rest and hover fills, and a real band card of 40 px. The chat panel spans the window, with the reading column at `--transcript-measure`, 768 px, and the theme's glass tints and blurs that column and fades out toward the sides. With no sidebar and no session panel drawn, the scene shows on both sides, where the app would cover part of it. It does not draw the window chrome, `Client` frame modules, sound playback, the Code tab's `@builtin` band button, display scaling above 1, or the app's live shader restart/composer-box driver. Nor does it draw formatted `Code` or `Markdown`: Desktop's DOM builder puts their source text in place, and a lazy component of the app replaces it (CODE 6.28899.6). The two share that component (CODE). Mounted on the preview page for a `Markdown` node, it asked for the app's feature-flag provider, and with a stand-in for it, for a `QueryClient` provider (HARNESS 6.28899.6), so the preview supplies neither and reports `LEAF_NOT_DRAWN`.

### Triggers a test can fire

A test raises a trigger by calling it on `$`, and the mod's hooks hear it as they would in a session. Nothing sits beneath the plugins in a test: each trigger needs a hook of the test's own that answers for the engine, or the call fails with `no implementation for <event>`. The test registers every hook before its first `$` call, one plain hook per event (matcher hooks may join it); loading the mod raises nothing, not even `session.start` (OBS 2.1.333). Examples of a mount, a theme and a transcript row effect: `references/api-behaviour.md`, Firing a session trigger.

| Trigger | How a test raises it (OBS 2.1.333) | What the mod receives (OBS 2.1.333) | What Desktop delivers, and where the effect shows |
|---|---|---|---|
| Compaction, `session.compact` | `$.session.compact({ trigger, instructions, messages })`, with at least one message `{ role, text, toolUses: [] }` and a hook such as `(_, e) => ({ messages: e.messages })`. The kit adds no `trigger` the test leaves out | the fields given | A mod's own `$.session.compact()` is refused as headless (`references/traps.md` row 13). Desktop draws its own compaction line and never asks a mod for it (`references/mounts-and-transcript.md` section 2a). The effect shows where the mod draws from its state, or in the theme it sets |
| `classic.PreCompact`, `classic.PostCompact` | `$.classic.PostCompact({ trigger, compact_summary })`, hook `() => ({})`: the test writes any summary | the fields, plus `session_id`, an empty `transcript_path`, `cwd` and `hook_event_name` from the kit | Not traced |
| `turn.start` | `$.turn.start({ text, turnId })`, hook `(_, e) => ({ turnId: e.turnId })` | `{ text, turnId }` | A site whose render read the changed atom is asked again (rule 18; DOC 2.1.332, types); the band or pane shows it |
| `turn.step` | `for await (const c of $.turn.step(e))`, chunks `{ kind: 'text', index, text }`. It returns a stream with no `result`, contrary to the types, and runs only when read | the fields given | Not traced |
| `turn.complete` | `$.turn.complete({ answer, durationMs, isAborted, turnId, reason })`, hook `(_, e) => ({ text: e.answer })` | the fields given | A returned `{ text }` that differs from the answer shows beneath it (DOC, `references/api-behaviour.md`); how Desktop draws it is not traced |
| `tool.call` | `$.tool.call({ tool, command })`, hook `() => ({ result: {} })` | the fields, plus a `tool_use_id` (`toolu_…`) from the kit | Desktop asks `ToolUse` for the call's row, then `ToolResult` (CODE 18.19841, `references/mounts-and-transcript.md` section 2a); raise those rows with `$.ui.render` |
| `session.measure` | `$.session.measure({ context, rateLimits, changed })`, hook `(_, e) => ({ changed: e.changed })`; the mod's `$.session.usage({})` is answered by the test's `on('session.usage', () => ({ value: { … } }))` | the fields given | Desktop asks no site again for it: the mod invalidates, or writes an atom a render read (INF, `references/engine-behaviour.md`) |
| `session.start` | `$.session.start({ cwd, surface, isInteractive })`, hook `(_, e) => ({ cwd: e.cwd })` | the fields given | Desktop asks every site again on session start (CODE, `references/engine-behaviour.md`) |
| `session.end` | `$.session.end({ reason, sessionId, resume })`, hook `(_, e) => ({ sessionId: e.sessionId })` | the fields given | Not traced |
| `/clear` | Two calls, with the hooks above: `$.session.end({ reason: 'clear', … })`, then `$.classic.SessionStart({ source: 'clear' })`. That a session raises this pair and no `session.start` is DOC 2.1.332 (types: `session.start` never fires on `/clear`, and `clear` is how a hook sees one) | each call's fields | Not traced |
| `agent.spawn` | `$.agent.spawn(e)`, hook returning `{ model }` or `{ deny }` | the fields given | Desktop asks `AgentRow` for the agent's row (CODE 18.19841, section 2a); the preview has no `AgentRow` site, so a step of it shows its mounts only |
| A transcript row, `ui.render` | `$.ui.render({ surface, component, requestId, props })` returns the mod's tree | the fields given | The row in the conversation (CODE 18.19841, `references/mounts-and-transcript.md` section 2a); the preview draws it in the step's transcript column. The kit returns the same `engine` node whether the mod passed the row on or rewrote its props |
| The mod's `$.theme.set` or `$.theme.clear` | Not a trigger: the test answers it with `on('theme.set', () => ({ value: { isDrawn: true, requestId: 'theme' } }))`. With no such hook the mod's call throws `no implementation for theme.set` | the answer's `value` | Desktop asks `Theme` as `theme` and as `backdrop` (CODE 18.19841, chunks `c2719cf1b` and `c2dc8748c`); the path from `$.theme.set` to that ask was not traced |
| `ui.pointer` | Cannot: the test's `$.ui` has no `pointer` | — | Use `--pointer` with `--plugin` |

The preview adds no conversation, model content or compaction summary of its own: a trigger carries only what the test writes. A test cannot raise `ui.pointer`, and the rows with "Not traced" say nothing of how Desktop answers; settle those, and every painted look, with a screenshot of the app.

## Probe mod

When a mod's work rests on a payload shape nobody has seen (an event's fields, a transcript row's `requestId`, a drawing's props), record the real one before designing on the types' word. `scripts/probe/` is a mod of its own (`mod-kit-probe`) that does only that. It hooks every event with `on('*')`, the `store.*` events of other mods included, and every `ui.render` drawing of any plugin, and for each keeps the event name or component, how often it came, and the shape of its payload: keys and value types, never a value. It skips only the dispatches its own hooks cause, by `next.origin`, so its own saves are not recorded. A drawing also keeps up to six distinct `requestId`s and the surfaces it was asked on. It always answers `next(e)`, so it changes nothing, and it never waits on its record or its save: each hook answers at once and the save to `$.store` runs beside the dispatch, so it costs other hooks and drawings no time. `claude plugin validate` lists its `on('*')` hook as `gating hook without .catch: *`; that line is a fact, not a warning (DOC, `reference.md` 2.1.332). A probe hook that fails is skipped and the dispatch runs on, which is right for an observer, so the probe has no `.catch`. A new name, shape, id or surface is saved at once and the rest every 25 hits, so the last few counts may be lost when the session ends. Its bounds: a shape is cut at 600 characters, 4 levels and 30 keys per object, 12 distinct shapes per name, 300 names, and the whole record at 200,000 characters; what does not fit is counted (`other`, `dropped`), not kept. Keys are recorded, so look at a capture before sharing it: a key that comes from the person's data is a value. (DOC 2.1.332, engine types, for what the hooks do; UNVERIFIED: the load below, whether `on('*')` hears another plugin's `store.*` dispatches, and whether a save that finishes after the hook returned lands.)

Load it beside the mod under test; both folders are read as `--plugin-dir` folders:

```bash
claude --plugin-dir ./my-mod --plugin-dir "<plugin root>/scripts/probe"
```

Where no flag can be given (a session Desktop starts), add both absolute paths to `CLAUDE_CODE_PLUGIN_DIRS`, after any path already there and separated by the platform's path-list separator, in the process environment or the `env` block of the user's `~/.claude/settings.json`. Set `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` beside it, as the Live check's step 1 does. Use the session as usual, so the rows you want drawn do come: a narration, a tool call, a subagent. Then read it:

```bash
node "<plugin root>/scripts/probe/read.mjs" find <claude config folder>
node "<plugin root>/scripts/probe/read.mjs" summary <file that find marked probe>
node "<plugin root>/scripts/probe/read.mjs" dump <any mod's store file> [--shapes]
```

`find` lists the `.json` files under a folder, three levels down, and marks the one with a probe record; it stops after 200 files and prints a last line saying so, so run it again on a deeper folder. `summary` prints each event and drawing with its count and shapes. `dump` prints a store file whole, to see what a mod kept or lost, or with `--shapes` as one shape per top-level key. Any other flag is refused with exit 2. The reader only reads. `$.store` is "a JSON file of the plugin's own under the user's Claude Code configuration directory" (DOC, the 2.1.332 types); its file name and layout are UNVERIFIED, which is why `find` and `summary` look for the record at any depth.

Remove it after: drop its folder from the `--plugin-dir` flags or from `CLAUDE_CODE_PLUGIN_DIRS`, and delete the store file that `find` marked once the capture is read; the engine keeps a store between sessions, so the record stays until then. Never leave the probe loaded beside a mod you ship measurements on: it hears every event and costs a hook on each.

## Verification

Run for each changed mod: `claude plugin validate <mod>`, `claude plugin test <mod>`, and `tsc -p <mod>` once the engine, or the stand-in copy below, has put the mod's types in place. `/reload-plugins` reads a local mod again from its folder, so a change shows without a version bump (OBS 2.1.330). That holds for a mod loaded from a folder. One installed from a marketplace runs its cached copy until its version is bumped and updated (`references/themes.md`, Setting the theme). The test kit's `expect` has no `toBeCloseTo`. `validate` reports it only as a `TS2339` warning, and the test then fails (OBS 2.1.330).

What building one theme taught about these checks (OBS 2.1.330 unless marked):

- Mock what the mod calls. A theme needed `session.start`, `settings.read` answering `{ value: { language } }`, `command.register` and `ui.log`. Without the `ui.log` mock the test fails with "no implementation for ui.log".
- The test kit cannot raise `ui.pointer`. Test the pure function the hook calls. To get the x and y the app would send, run the Desktop preview with `--shader <mod> --click x,y,tMs[,holdMs[,upX,upY]] --shots <dir>`. Its report's `shader.click.pointer` holds `{type: "click", x, y}`, the release point in 1/64 steps of the stage, or none and why. The app sends a click only for a release within 400 ms and 8 px of the press (CODE 6.28899.6; the gap between clicks and a press over the app's controls are not modelled). Pass that x and y to the pure function, as Loom's `threadAt`.
- Type a test's body as `TestBody`. `validate` rejected `Parameters<typeof test>`.
- `tsc` needs the types the engine writes for the mod. It lays them in `.claude-plugin/types/` each time an interactive session hot-reloads a mod from a folder being written in: this session's mods folder, a `--plugin-dir` or a `CLAUDE_CODE_PLUGIN_DIRS` folder (DOC, `reference.md`). No command lays them without a live session: a `claude -p` run never writes in a `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` folder, and neither do `claude plugin validate`, `test` or `details` (OBS 2.1.333: each left `.claude-plugin/` holding only `plugin.json`). The Desktop preview copies the mod to a temporary folder and runs `claude -p --plugin-dir <copy>` (CODE, `preview.mjs`), so it can never lay types in the mod folder and is no probe of what `-p` does there. The cheapest stand-in keeps everything outside the mod folder, as `reference.md` says for a mod the session does not hot-reload: copy the `types/claude-code.d.ts` that the bundled `plugin-authoring` skill carries, from the build that will load the mod (the bundled-skills folder can hold several hashed copies, so check that the file's first line, `// Written by Claude Code <version>.`, names the version `claude --version` prints), to `<scratch>/.claude-plugin/types/claude-code/index.d.ts`, write the `tsconfig.json` shown in that file's header to `<scratch>` and point its `include` at the mod's sources, then run `tsc --noEmit -p <scratch>` (OBS 2.1.333 with the copy inside the mod: `tsc -p` resolved `claude-code` and reported only the mod's own errors; without the copy it failed with TS2307; the scratch layout is UNVERIFIED). The copy stands in only for a mod whose `plugin.json` lists no `dependencies` and that does not narrow on MCP tools: the engine also lays `claude-code-tools/`, `claude-code-mcp/` and one entry per dependency, which the copy lacks, so such a mod gets false TS2307 or TS2339 errors. Never leave the copied types or that `tsconfig.json` in the mod folder, where they would ship stale and replace the one the engine lays. Report `tsc` as not run when neither the engine nor the copy has put the types there.
- Search every `validate` run for `error TS`. It printed type errors and still ended with "Validation passed". In a shader file, vector arithmetic and `mix` are typed as `number`, so wrap the result in `vec2(...)` or `vec4(...)`.
- `claude plugin test` does not read the shader. It passed with 19 tests while `validate` refused the shader for a name declared twice. Run `validate` after every shader edit.
- Run `tsc` with `--noEmit`. A plain run wrote six `.js` files beside the sources, and they doubled the counts of a color check.
- Keep the function that builds a scene free of `$`. Then `node --experimental-strip-types` can import it in a scratch script, and one run draws every variant in light and dark and prints a contrast table. On Windows the import takes a `file:///` URL.
- Play and measure a `Shader` with `--plugin <mod>` (or `--shader <mod>`), `--frames`, `--click` and `--measure` in the Desktop preview (`preview-<mode>.json` holds `shader.frost`, `shader.frames`, `shader.click.pointer` and `shader.runtime`). The preview driver does not reproduce the app's live restart/cooldown or composer-box polling, so still verify in the real app.
- After an update, list the events, `$` calls and components of the old and new `claude-code.d.ts` with the TypeScript compiler and compare the two lists. 2.1.317 to 2.1.330 went from 147 to 167 events and from 88 to 102 calls.
- To preview a theme outside the app, run `preview.mjs --plugin <mod> --shots <dir>` (or `--theme <file> --site theme`). It draws the conversation specimen (`UserMessage`, `ToolUse`, `AssistantMessage` prose, link and code block), `colors`, still ground or `Backdrop`, `glass`, `Shader` and `ThemeStyle` with the app's own code, and flags 3:1 `ThemeStyle` contrast refusals and unsuited `glass.tint` luminance in `diagnostics`. A bare Svg rendered alone lacks the chat panels and the glass, so it misleads: a blind critic of such frames never converged in four rounds.
- Computer use cannot drive Claude's own window, so only the person's screenshot verifies a look. The Desktop preview narrows what to ask for; it never replaces that screenshot.

Then check by hand what no check reads:

- [ ] Every row of Buttons has a gap; every wrapping row has a `rowGap`.
- [ ] No vertical numeric margin where a step fits.
- [ ] Every main action has a `variant`; every `.map` child has a `key`.
- [ ] No `Progress`, no hover `scope`, no `label` plus look-carrying children.
- [ ] Narrow width: nothing cut without "…", nothing pushed out.
- [ ] Empty, zero, loading and error states draw.
- [ ] Text reads in English and in the catalog's other languages; no plugin id in toasts.
- [ ] Nothing repeats what the session panel, footer or composer already show.
- [ ] The module passes the static reading rules (`references/doc-only.md`, create).

A look is verified only by a screenshot of the real surface: Desktop light, Desktop dark, terminal. The test kit returns the tree, a `Client` module's included, as plain data with step names as written, and paints no cells or pixels on either surface (DOC, OBS 2.1.332); it drops Svg and Text keys. A passing test does not prove a `Client` module runs on Desktop: a JSX-factory shadow there still fails ([Client](references/desktop-elements.md#client)). No route draws the terminal without a screenshot, so read its rows and cells from the step names in the Spacing steps table above. Say plainly which of the three was not seen. The `mod-auditor` agent of this plugin runs this list over a mod's source and reports; it never edits.

### Live check in the app

Only the person can run this, since computer use cannot drive Claude's window. Give them these steps whole, and ask for each shot by its surface.

1. **Load the mod from its folder.** In a terminal: `claude --plugin-dir <mod folder>`. In a session Desktop starts, add the folder's absolute path to `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of `~/.claude/settings.json`, after any path already there, separated by the platform's path-list separator (`;` on Windows, `:` elsewhere). Set `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` beside it, so the long-lived Desktop session watches the folder, then start a new session (DOC, `reference.md` 2.1.332). That `env` block is read by every later session, terminal and Desktop alike, until step 7 takes the entries out (INF). To record payloads in the same run, add the probe mod's folder the same way (Probe mod, above).
2. **Reload after each edit.** With the watch switch, a save reloads the mod in a Desktop session (DOC 2.1.332). Without it, start a new session after each edit, or fall back to `/reload-plugins`: Desktop 18.19841 lists the command (chunk `c5cd1b4dc`) and holds a builder of a `reload_plugins` control request (chunk `shared-3`), CODE 18.19841, though the link between the two was not traced; that it re-reads a `CLAUDE_CODE_PLUGIN_DIRS` folder in a Desktop session is UNVERIFIED. In a terminal, `/reload-plugins` re-reads a mod loaded from a folder (OBS 2.1.330).
3. **Make the rows come.** A transcript row draws only when its event happens. Paste the prompt below that raises it.
4. **Capture the surface the mod draws on, and nothing else.** A shot of the terminal, the wrong pane or the whole window proves nothing about a site (INF, from records of live checks whose first captures showed the terminal or a pane instead of the chat).

| Site | Capture |
|---|---|
| Transcript row (`AssistantMessage`, `ToolUse`) | The chat column, scrolled so the row and the reply or tool call it sits under both show |
| `Pane`, dock seat | The pane's tile beside the chat, its title row included |
| `Pane`, rail seat | The pane's section in the session panel on the right |
| `AbovePrompt` band | The band above the composer, with the composer's top edge |
| `SessionMode` footer chip | The composer's footer with the chip and the model name beside it, the chip on and off |
| Hover card | The same surface with the pointer on the anchor and the card open |

5. **Take each shot in each mode**: Desktop in light, Desktop in dark, and the terminal when the mod draws there.
6. **Record what was not seen**: a site, a mode or a surface with no shot stays UNVERIFIED.
7. **Unload after the check.** Remove the mod's and the probe's paths from `CLAUDE_CODE_PLUGIN_DIRS`, remove `CLAUDE_CODE_PLUGIN_DIR_WATCH` if this check added it, and delete the probe's store file as Probe mod, above, says.

Paste-ready prompts. Each names its tool, because a prompt that only asked for "a workflow" ran three Agent calls and no Workflow (INF, from records of a live check). That these three prompts raise their tool on every build is UNVERIFIED: check the `ToolUse` row each one should draw before reading the capture.

A subagent (`agent.spawn`, the Agent tool's `ToolUse` row; Agent tool input, DOC 2.1.332 types):

```text
Use the Agent tool once to start one Explore subagent. Its task: list the top-level files of this folder and stop. Wait for it, then reply with its answer in one line. Do not use any other tool.
```

A Workflow run (`agent.spawn` with `workflow`, the "Running workflow" row; Workflow tool input, DOC 2.1.332 types; row label CODE 18.19841):

```text
Call the Workflow tool now, not the Agent tool. Pass it a script whose meta names the workflow "live-check" with one phase, "Check", and whose body runs two agent() calls in that phase, each told to reply with one word and stop. When the run ends, reply with its run id and both answers.
```

A child session (`start_session`, Desktop's Code tab only; CODE 18.19841, `references/agents-and-sessions.md`):

```text
Call the start_session tool once to start a child session titled "Live check child" with the prompt "Reply with one word and stop." Then reply with the tool's text exactly.
```

Without a press on a mod's button just before, `start_session` shows a card instead of starting the session (CODE 18.19841): ask the person to start it from the card. What each payload holds, and the probe's reader for it: Probe mod, above, and `references/agents-and-sessions.md`.

## Reference files

| File | Read it when |
|---|---|
| `references/doc-only.md` | you need what Anthropic's mods pages add to the bundled skill, a troubleshooting message, or where a page and a measurement disagree |
| `references/desktop-tokens.md` | you need a size, color, radius, shadow or motion value, or the theme-key map |
| `references/desktop-elements.md` | you need to know what DOM and CSS an element and prop become on Desktop, and the limits |
| `references/desktop-sites.md` | you draw in the band, a pane, the footer, a toast, a status line or the transcript |
| `references/harness-measurements.md` | you need the px, ink or box a tree really gets on Desktop |
| `references/native-components.md` | you want the index of what Desktop already shows natively, by topic, or the native control or surface to imitate: rows, meters, tooltips, menus, dialogs, toasts |
| `references/native-catalog.md` | the rest of the native kit: Badge, tabs, tables, cards, icons, pickers, ring and shadow rules |
| `references/codetab-surfaces.md` | what sits beside a mod in the Code tab: code fences, diffs, sidebar rows, banners, loading and empty states |
| `references/native-screens.md` | what native controls and shipped mods measure on a real screen (4.16336 and 5.11492) |
| `references/native-forms.md` | the field recipe and its states, the date picker, Counter, Spinner, ring and popover constants |
| `references/composer-and-pr.md` | attachment chips, queued messages, the slash popup, PR chips and rows, key caps |
| `references/engine-behaviour.md` | when a site is re-asked, tree limits, hover-card and focus behaviour, `hotkey`, the Select popup, `prompt.suggest` and `prompt.fill` |
| `references/api-behaviour.md` | what the types promise about events, state and reload, meter data, limits, language, and what the test kit cannot prove |
| `references/mounts-and-transcript.md` | where the engine is mounted, how transcript rows are framed, withheld and refused, which transcript rows reach a mod (section 2a) and what an empty answer does to a tool header and a tool group |
| `references/agents-and-sessions.md` | you track subagents, Workflow runs or other sessions: trimmed payloads of `agent.spawn`, `$.agent.list()`, a peer's `session.receive`, the Workflow result and its `journal.jsonl`, an agent that answers only through StructuredOutput, and the `start_session` result text |
| `references/terminal.md` | the terminal side: elements, themes, framing, the CLI's own glyph and hint conventions |
| `references/recipes.md` | you build a meter, tooltip, section, row, card, toggle, field, footer chip, empty state |
| `references/traps.md` | something does not draw as the types promise, or before choosing an approach |
| `references/themes.md` | you build or review a theme: setting it so it shows, the backdrop hook, motion across redraws, light and dark, links under glass, shaders, what restarts or rests one, what its cost is made of, sound, recipes for contrast, palettes, glass and texture |
