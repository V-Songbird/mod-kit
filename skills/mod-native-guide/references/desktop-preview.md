# Desktop preview and test triggers

## Desktop preview

`scripts/desktop-preview/preview.mjs` renders a live mod folder, a saved tree, a test file, or a theme using the Claude Desktop app installed on your machine—its own `ui_render` wire validator, DOM builder, site CSS, shapers, theme applier, glass, `Shader` worker, `ThemeStyle` engine, and stylesheets—on a loopback page (`127.0.0.1`), saving PNGs and JSON diagnostic reports with zero model tokens. Resolve `<plugin root>` via `${CLAUDE_PLUGIN_ROOT}` (or `../../../` from this file).

### Prerequisites and OS support

- **Node.js 22.4 or later** (built-in `WebSocket`).
- **Chromium-family browser:** Microsoft Edge, Chrome, or Chromium on `PATH` (override with `PREVIEW_BROWSER`).
- **Claude Desktop (`ion-dist.asar`):** extracted into a temp cache outside any Git work tree (refuses any `--cache` inside a Git repo; never copy extracted files into a repo).
  - **Windows (verified):** Microsoft Store installs of Claude Desktop are discovered automatically. Pass `--asar <path to ion-dist.asar>` for non-Store installs.
  - **macOS (auto-detected, unverified):** checks `/Applications/Claude.app/Contents/Resources/ion-dist.asar`; pass `--asar <path>` for other locations.
  - **Linux / custom installs:** pass `--asar <path to ion-dist.asar>`.
- **Claude Code:** `--plugin` and `--test` use the copy that runs the session (`CLAUDE_CODE_EXECPATH`, OBS 2.1.354), so they work in the app with no `claude` on `PATH`; anywhere else, the one on `PATH`.
- **Optional:** `ffmpeg` on `PATH` for `--video`.
- **Preflight check:** run `node "<plugin root>/scripts/desktop-preview/preview.mjs" --preflight` (add `--json` for structured output; exits `0` ready, `1` blocked) to verify Desktop archive, cache, that this build's drawing code can be read (`renderer`; the first time it copies it, as the first picture would), browser, Claude CLI, and `ffmpeg`.

### Common commands

```bash
# Every place a mod draws, and its theme (0 model tokens):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --cwd . --crop --shots <dir>

# One state (open the pane from its chip, filter it, hover a button):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --cwd . --press git-toggle --input search=auth --hover Refresh --crop --shots <dir>

# Every tree and session trigger mounted by a test file (0 model tokens):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --test ./my-mod/hooks/agents.test.tsx --crop --pair --shots <dir>

# Saved tree JSON:
node "<plugin root>/scripts/desktop-preview/preview.mjs" --tree tree.json --site band --crop --shots <dir>

# Transcript row sequence (0 model tokens):
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --site transcript --from-jsonl <session.jsonl> --last 30 --shots <dir>
node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin ./my-mod --site transcript --rows rows.json --shots <dir>
```

### What a run looks at, and what it says

`--plugin` alone asks the mod for the band, the footer, a sample reply and tool row, the cell beside the prompt, each open pane, each pane whose hook names a fixed id, and its theme. It never presses a button by itself, because a press does what the mod wired to it. A flag that names one place (`--site`, `--pane`, `--props`, `--hover`) or plays one (`--timeline`, `--times`, `--step-frames`, `--frames`, `--click`, `--measure`) draws that one alone.

| Line | What it means |
|---|---|
| `looked at band` | It is drawn, and in the picture. `as it draws before anything opens it` marks a pane that was still closed: the `next:` line names the buttons that may open it, and a press does whatever the mod wired to it |
| `FAILED band: its hook threw …`, `FAILED the mod did not load: …` | The app shows this place as if the mod were not there. The engine answers a failed hook as if the mod had passed the ask on, and only its debug log tells the two apart, so the run reads that log (OBS 2.1.354) |
| `nothing to see in footer: …` | The mod was asked and drew nothing this time, drew an empty tree, or left the sample row as it was |
| `not looked at: CodeBlock: …` | The mod draws there and this run cannot, with the reason |
| `next: …` | The flags that show what this run did not |
| `status line, read as text: "…"`, `toast, …` | Text the app draws itself, so no picture shows it |
| `the mod logged: …` | What the mod's own `$.ui.log` said, the first five lines. The bundled `make-colors.js` uses it to say why it set no theme |
| `diagnostics light footer: none` | What the page measured of that place in that mode; codes below |
| `NOTHING TO LOOK AT, so no picture was saved: …` | No place drew anything |

`preview.png` has one row per place, light beside dark; `preview-2.png` starts when a row would take it past 2,000 px. Each place is also saved alone with its JSON report: the first as `preview-<mode>`, the others as `place-<site>-<id>-<mode>`. A theme with a backdrop comes first and is never cropped. A run first removes the pictures and reports an earlier run left in that folder, so none of them passes for this one's. Exit 1 means a hook failed, the mod did not load, there was nothing to look at, a picture or report is missing, or a diagnostic is an `error`: Desktop refused what the mod gave it. `--json` carries the same as `places`, `not_looked_at`, `failures`, `mod_log` and `next`.

### Modes and flags

| Flag | Behavior |
|---|---|
| `--plugin <dir>` | Copies the mod to a temp folder, runs `claude -p` over `stream-json` with `--setting-sources project` and no user message (0 turns, 0 tokens), attaches as `desktop` and runs `session.start` / `session.attach` (`CODE`/`HARNESS`, CLI 2.1.331+, Desktop 6.28899.6+). Note: `session.start` carries `surface: null, isInteractive: false` (`HARNESS` 2.1.341), so panes gated on `e.surface === 'desktop'` or `e.isInteractive` will not auto-open (`start-pane.md` opens unconditionally). |
| `--cwd <dir>`, `--pane <id>`, `--props <json\|file>` | `--cwd` is the project folder the mod runs in; without it the mod runs in an empty one, so a mod that reads the project draws nothing or its empty state. `--pane` picks one pane, and `--props` overrides the site's input props. |
| `--settle <ms>`, `--no-shader` | Asks again every 250 ms until the drawing stays the same for 500 ms, or for as long as the session took to start. It also waits while a `$.process.run` of the mod runs (OBS 2.1.354), while a place has drawn nothing, and while one says something like "Loading…". The limit is 3 s, up to 12 s on a busy computer, or `--settle`, at most 60 s (`0` takes the first draw). A `next:` line says when the mod may still be loading. Recorded in `report.live.settle`. `--no-shader` renders a `Shader` theme's still SVG. |
| `--press <key>`, `--input <k=v>`, `--submit <k[=v]>`, `--select <k=v>`, `--pointer <x,y>` | Repeatable in `argv` order with `--plugin`; drives real hooks (`ui_press`, `ui_input`, `ui_select`, `ui_message`) before capture. Add `--step-frames` to save `frame-0000`, `frame-0001`, … across steps. Actions and outputs record under `report.live`. |
| `--site <site>` | `pane` (dock, default for `--tree`), `rail` (317 px session rail, `liftsHoverCards: true`), `band` (`AbovePrompt`, `liftsHoverCards: true`), `footer` (`SessionMode`), `message` (`AssistantMessage`), `tool` (`ToolUse`), `theme` (conversation specimen), `transcript`, or `beside` (`BesidePrompt`: `--plugin` only; reports `hooked`/`drawn by` and any `Client` modules and draws no PNG; `CODE` 18.57950). |
| `--hover <key\|text\|selector>` | Moves the pointer onto the target, waits for the 60 ms change to end, and measures `hoverCards` and `buttons` again. A Button's key or text works, and so does the key of a Box that lights or opens a card. A miss exits `1` and lists what in this drawing reacts to the pointer. |
| `--crop [padPx]` | Crops each PNG to the rendered site (plus open popovers and dock pane header) with `padPx` padding (default `24`). |
| `--shots <dir>`, `--modes <list>`, `--size <WxH>` | Captures each mode (default `light,dark`, `1628x1348`; respects `overrideColorScheme` when `--modes` is omitted) and exits. Without `--shots`, serves `http://127.0.0.1:4173/preview.html`. |
| `--tree <file>`, `--theme <file>`, `--settings user` | Renders saved tree JSON, merges a `$.theme.set` JSON over `--plugin`, or mirrors local Desktop settings (mode, font, contrast, language, active theme palette—never account ids or tokens). |
| `--timeline <file>`, `--times <ms,...>`, `--reduced-motion`, `--video` | Pauses all CSS and SMIL animations at exact frame timestamps (`t` ms), writes `frame-<n>-<mode>.png` + `frames.json`, and joins frames into `video-<mode>.mp4`, 10 minutes at most, with `--video` (needs `ffmpeg`, `--shots` and `--timeline`, `--times` or `--step-frames` with a step). None of them works with `--site beside`. `--reduced-motion` sets `prefers-reduced-motion: reduce`. Non-interactive SVGs are drawn in sandboxed frames during timeline capture so clocks can pause, and so is a theme's scene, as Desktop's player shows it (`HARNESS`); timeline frames omit `Shader`. Every frame's report is judged: a code in some frames is named with the first one, and a frame Desktop refuses fails the run. |
| `--shader <mod>` | Plays a `Shader` in Desktop's own worker; supports `--frames <n,...>`, `--click <x,y,tMs[,holdMs[,upX,upY]]>`, or `--measure <ms>` (real-clock `msPerFrame`, `fps`, `sharpness`, `rests`, `stops` alongside `claude plugin validate`). With `--plugin` the three play the mod's own `Shader`, and fail when it draws none. |
| `--preflight`, `--json` | `--preflight` checks local prerequisites (exit `0`/`1`). `--json` emits one structured JSON result on stdout (or `{ ok: false, error: { code, message, fix_hint } }`). A wrong command exits `2`. |

Dock panes drawn under `--plugin` include a plain stand-in header (title from `$.ui.open`, close `×`, hairline: 44 px tall, `#e0e0e0` light / `#353535` dark, 14 px primary title at 20 px inset; `OBS` 5.11492, omitting the expand icon).

### Stateful test capture (`--test`)

`--test <file> --shots <dir>` runs one `*.test.ts(x)` file in a temp copy of the mod (retaining its folder name) via `claude plugin test` with zero model turns, rendering every desktop mount and session trigger in light and dark in one browser session (`CODE` `preview.mjs`, `HARNESS` 18.19841 / CLI 2.1.333).

- **Outputs:** cleans prior `tree-*`, `contact-sheet*`, and `trees.json` in `--shots`; writes `tree-<n>-<mode>.png/.json`, `trees.json` (metadata, diagnostics, steps, unrendered mounts), `contact-sheet.html` + `contact-sheet.png` (banded at <= 4,096 px height), and—with `--pair`—side-by-side `tree-<n>-pair.png` per multi-mode non-transcript item.
- **Mounts:** each mount is captured at its final state (at unmount or test end; unmount before a trigger if you want the pre-trigger state captured separately). `Pane` maps to `pane` or `rail` (`placement: 'rail'`, or `widget` with `anchoredEdges: []`); `AbovePrompt` -> `band`, `SessionMode` -> `footer`, `AssistantMessage` -> `message`, `ToolUse` -> `tool`. Non-desktop or unsupported mounts (`BesidePrompt`, etc.) are listed as not drawn.
- **Steps (triggers):** wraps `$.session.{compact,start,end,measure}`, `$.turn.{start,step,complete}`, `$.tool.call`, `$.agent.spawn`, `$.classic.*`, and `$.ui.render`, plus `$.theme.set`/`clear` calls (`OBS` 2.1.333). Each step captures changed mounted trees, theme specimens (scene noted, not drawn), and cumulative transcript columns (un-cropped). Note: the test kit returns ref `1` for both passed-through rows and unhooked components (`OBS` 2.1.341), so unhooked rows render as pass-through rather than `native` (noted in step output).
- **Timeouts & cleanup:** tests hitting `timeoutMs` (5,000 ms default) snapshot open mounts 500 ms before expiry. Failed tests still save captured trees and exit `1`. Runs past 300 s or interrupted by `SIGINT`/`SIGTERM`/`SIGHUP`/`SIGQUIT` terminate the child tree (`taskkill` on Windows, or only the child when that takes over 3 s; process group on POSIX; `SIGKILL` skips cleanup). Test trees come from the test kit (which drops `Svg`/`Text` keys).
- **Allowed companion flags:** `--pair`, `--theme`, `--settings`, `--modes`, `--size`, `--crop`, `--hover`, `--reduced-motion`, `--json` (incompatible with `--plugin`, `--tree`, `--site`, `--timeline`, `--times`, `--shader`, `--rows`, `--from-jsonl`, `--last`, and action flags).

### Transcript sequence mode (`--site transcript`)

Use `--plugin <dir> --site transcript` with either `--rows <file>` or `--from-jsonl <session.jsonl> [--last <n>]` (default `30`, `1..500` rows) to render a full conversation column in order (`CODE` 18.19841).

- **Inputs:**
  - `--rows <file>`: array or `{ "rows": [...] }` of `{ component, requestId?, props }` (`UserMessage`, `AssistantMessage`, `ToolUse`, `ToolResult`, `ToolGroup`) or `{ native, text? }` (`narration`, `hookNotice`, `compaction`, `queued`—rows Desktop never asks mods for; `mounts-and-transcript.md` section 2a).
  - `--from-jsonl <session.jsonl>`: converts saved transcript records using `scripts/transcript-rows.mjs` rules (prompts -> `UserMessage`, text -> `AssistantMessage`, tool calls -> `ToolUse` + lone `ToolResult` or batched `ToolGroup` as `group:<first id>`; plain hook notices after tool runs roll up and do not count toward `--last`, `CODE` 18.19841). Synthetic `requestId`s (`<uuid>-<block>`) may differ from Desktop's internal ids (`UNVERIFIED`).
- **Row states (`CODE` 18.19841 / 18.57950):**
  - `drawn`: any valid tree except `{ type: 'engine', ref: 0 }` (rendered in Desktop's frame: no height limit for a reply, `70vh` for `ToolUse`, `ToolResult` and `ToolGroup`, `CODE` 19.39161; empty `ToolResult`/`ToolGroup` frames with no ink hide). Returning `next(e)` reaches the wire as ref `1` (`OBS` 2.1.341) and renders as `drawn` in the native slot. Hide a row by returning an empty `Box`.
  - `native`: unhooked component or `{ type: 'engine', ref: 0 }`, keeping original props.
  - `withheld`: `UserMessage`, `AssistantMessage`, or `ToolResult` that timed out (`5 s`), errored, or failed wire validation after an earlier hooked row (`data-engine-withheld`, text replaced with `"…"`). `ToolUse` and `ToolGroup` have no withheld state and fall back to `native`. After two consecutive unanswered rows with no prior accepted answer, Desktop stops querying that component until invalidated (`CODE` 18.19841).
  - `not asked`: native-only row kinds (`narration`, `hookNotice`, `compaction`, `queued`).
- **Stand-ins & privacy:** native rows render as plain stand-ins (heights differ from Desktop's React providers). `--from-jsonl` reads only the named file, sending row text to local `claude -p`, `127.0.0.1`, PNGs (banded at <= 4,096 px, or at the window's height when a row holds an interactive `Svg`, which the browser paints only while it is in sight), and `preview-<mode>.json`; review outputs before sharing.

### Diagnostics and wire check in `preview-<mode>.json`

#### Wire validation (`report.wire`)

Runs the installed Desktop's own `ui_render` validator (`Pt` on 18.19841, `DW` on 18.57950; located on 18.19841, 18.57950, and 19.9903; `HARNESS`) and also checks the tighter 6.28899.6 soft limits (`< 2,000` nodes, depth `< 32`, `< 262,144` chars, nesting `<= 66`; `CODE` 6.28899.6).

- `WIRE_TREE_REFUSED` (error): Desktop's validator rejected the tree (e.g., `div`/`span`/`b` nodes, duplicate node reference, `> 160,000` entries, depth `> 35`, serialized size `> 2,280,000`, prop depth `> 99`, or child text `> 262,144` chars; `CODE` 18.19841). Desktop clears the site (`report.drawn: false`) or treats transcript rows as unanswered.
- `TREE_LIMIT_EXCEEDED` (warn/error): exceeds 6.28899.6 soft limits (warn when the installed validator accepted it; error when refused or when `report.wire.unavailable` says no validator ran).
- `WIRE_NODE_DEGRADED` (error): Desktop does not draw a node and keeps only its children (e.g., `Svg` missing `alt`, having `children`, or extra props; `> 500` `Select` options; `Link` `href > 2,048`; `Svg` `source > 131,072`; `CODE` 18.19841).
- Note: `Client` module renders enforce separate bounds (`Nd`/`Md`/`Dd`, `CODE` 18.19841): `<= 262,144` chars, `<= 20,000` typed nodes, depth `<= 32`, generic nodes limited to `Box`/`Text`, and strict `blur` composition rules (max 4 blur Boxes, `0..4`, not nested, banned in `AskUserQuestion`/`BesidePrompt`/`Theme`).

#### Layout, contrast, and theme diagnostics (`report.diagnostics`)

| Code | Meaning |
|---|---|
| `STYLESHEET_LOAD_FAILED` | Extracted Desktop stylesheet(s) failed to load (`sheets` / `report.failedSheets`); layout/tokens may be incomplete |
| `TOUCHING_BUTTONS` | Adjacent buttons `< 2 px` apart on one row |
| `HORIZONTAL_OVERFLOW` | Element spills past site width |
| `ACCIDENTAL_MONO_GRID` | Multi-space text triggered Desktop's mono-grid rule |
| `TRANSPARENT_PANE_HOVER_CARD` | Dock hover card has alpha-0 background |
| `UNLIFTED_HOVER_CARD` | Scoped hover card failed to lift on band/rail |
| `ZERO_SIZE_ELEMENT` | Rendered element collapsed to 0 width or height |
| `LOW_CONTRAST_TEXT` | Text contrast failed threshold against rendered background |
| `GLASS_TINT_UNSUITED` | Desktop dropped `glass.tint` (luminance `< 0.179` light or `> 0.179` dark) |
| `INVALID_STILL_GROUND` | Rejected `backdrop` still ground value |
| `BACKDROP_SCENE_REFUSED` | (error) Desktop leaves the scene out, always or wherever nothing may move, as with reduced motion. The message says which limit it is past in Desktop's own words (`paints 300 > 256`), or that the markup is too long once Desktop has written it out again |
| `SCENE_NEAR_LIMIT` | Desktop still draws the scene, but one `Svg` is at 85% or more of what it takes: 131,072 characters once Desktop has written it out again, or 256 patterns, masks, clip paths and markers. Simplify it before it grows (`HARNESS` 20.3155.2) |
| `SCENE_HELD_STILL` | The scene has motion, but Desktop never plays it. The message names the first piece that its player does not take |
| `THEME_STYLE_INVALID` | Rejected `ThemeStyle` schema/rule |
| `THEME_STYLE_CONTRAST_REFUSAL` | `ThemeStyle` rule fell under 3:1 contrast and reverted to app colors (`themeStyle.refused` names offending rules; `CODE` 18.57950) |
| `LEAF_NOT_DRAWN` | `Code` or `Markdown` leaf shown as raw source text (`leaves` lists type/key); verify formatting in real Desktop |
| `CLIENT_NOT_DRAWN` | A `Client` module's place in the PNG is empty (the message names its key and module); look at it in real Desktop |
| `PICTURE_NOT_DRAWN` | (error) The source of an `Svg` or an `Image` is refused, so only its `alt` is in its place, in Desktop too. The message names each one and the reason, with the line and column where its XML breaks |
| `SVG_NOT_LOADED` | An `Svg` with `isInteractive` did not load within 10 s, so its place in the PNG is empty |
| `MORE_BELOW` | The drawing is taller than its place or runs past the window's end, where a person scrolls, so the PNG lacks the rest. When a taller window shows more, the message names that `--size` |
| `CUT_AT_TOP` | (error) `--size` is too short for the place, so its top is above the PNG; the message names a height that fits |

### What the preview proves (and omits)

Preview output is always `HARNESS`, never `OBS`. On Desktop 6.28899.6 it matched live captures on control heights (28 px buttons, 183 px input, 40 px band card, 768 px reading column `--transcript-measure` with frosted glass fade). It does **not** render the sidebar, session panel chrome, window frame, `Client` modules, sound, `@builtin` band buttons, display scaling above 1×, live shader restart/composer-box drivers, or formatted `Code`/`Markdown` leaves (which require Desktop's internal React providers, `HARNESS` 6.28899.6). Confirm final appearance with real Desktop (light and dark) and terminal screenshots.

### Triggers a test can fire

In a test (`claude plugin test`), calling a trigger on `$` invokes the mod's hooks. Because no live engine runs underneath, register one plain stub hook per trigger before calling it (otherwise it throws `no implementation for <event>`). Loading a mod fires no hooks automatically, not even `session.start` (`OBS` 2.1.333). See `api-behaviour.md` for full examples.

| Trigger | How a test raises it (`OBS` 2.1.333) | What the mod receives (`OBS` 2.1.333) | Desktop behavior & where the effect shows |
|---|---|---|---|
| `session.compact` | `$.session.compact({ trigger, instructions, messages })` with >= 1 message `{ role, text, toolUses: [] }` + stub `(_, e) => ({ messages: e.messages })` | Fields given | Mod's own `$.session.compact()` is refused as headless (`traps.md` row 13). Desktop draws its own compaction line (`mounts-and-transcript.md` 2a); effect shows in mod state or theme |
| `classic.PreCompact` / `PostCompact` | `$.classic.PostCompact({ trigger, compact_summary })` + stub `() => ({})` | Fields + `session_id`, empty `transcript_path`, `cwd`, `hook_event_name` | Not traced |
| `turn.start` | `$.turn.start({ text, turnId })` + stub `(_, e) => ({ turnId: e.turnId })` | `{ text, turnId }` | Re-renders sites subscribed to changed atoms (`DOC` 2.1.332) |
| `turn.step` | `for await (const c of $.turn.step(e))` (chunks `{ kind: 'text', index, text }`; stream has no `result` and runs only when iterated) | Fields given | Not traced |
| `turn.complete` | `$.turn.complete({ answer, durationMs, isAborted, turnId, reason })` + stub `(_, e) => ({ text: e.answer })` | Fields given | Different returned `{ text }` appends beneath answer (`DOC`); exact Desktop framing not traced |
| `tool.call` | `$.tool.call({ tool, command })` + stub `() => ({ result: {} })` | Fields + `tool_use_id` (`toolu_…`) | Desktop asks `ToolUse` then `ToolResult` (`CODE` 18.19841); raise rows with `$.ui.render` |
| `session.measure` | `$.session.measure({ context, rateLimits, changed })` + stub `(_, e) => ({ changed: e.changed })` (answer `$.session.usage` with `on('session.usage', ...)`) | Fields given | Desktop does not auto-redraw; mod invalidates or writes a subscribed atom (`INF`) |
| `session.start` | `$.session.start({ cwd, surface, isInteractive })` + stub `(_, e) => ({ cwd: e.cwd })` | Fields given | Desktop re-asks every site (`CODE`, `engine-behaviour.md`) |
| `session.end` | `$.session.end({ reason, sessionId, resume })` + stub `(_, e) => ({ sessionId: e.sessionId })` | Fields given | Not traced |
| `/clear` | Call `$.session.end({ reason: 'clear', … })`, then `$.classic.SessionStart({ source: 'clear' })` (`session.start` never fires on `/clear`, `DOC` 2.1.332) | Each call's fields | Not traced |
| `agent.spawn` | `$.agent.spawn(e)` + stub returning `{ model }` or `{ deny }` | Fields given | Desktop asks `AgentRow` (`CODE` 18.19841); preview has no `AgentRow` site, showing mounts only |
| `ui.render` (transcript) | `$.ui.render({ surface, component, requestId, props })` | Fields given | Drawn in the step's transcript column (`CODE` 18.19841); test kit returns the same `engine` node for pass-through vs prop rewrites |
| `$.theme.set` / `clear` | Not a trigger: stub with `on('theme.set', () => ({ value: { isDrawn: true, requestId: 'theme' } }))` | Stub's `value` | Desktop asks `Theme` (`theme` and `backdrop`, `CODE` 18.19841) |
| `ui.pointer` | Unsupported (`$.ui` has no `pointer` in tests) | — | Use `--pointer` with `--plugin` |

The preview synthesizes no conversation, model output, or compaction summary of its own; settle untraced behaviors and final visuals with real Desktop screenshots.
