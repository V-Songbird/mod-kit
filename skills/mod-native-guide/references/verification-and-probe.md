# Verification, live check and probe mod

## Probe mod

When a mod's work rests on a payload shape nobody has seen (an event's fields, a transcript row's `requestId`, a drawing's props), record the real one before designing on the types' word. `scripts/probe/` is a mod of its own (`mod-kit-probe`) that does only that. It hooks every event with `on('*')`, the `store.*` events of other mods included, and every `ui.render` drawing of any plugin, and for each keeps the event name or component, how often it came, and the shape of its payload: keys and value types, never a value. It skips only the dispatches its own hooks cause, by `next.origin`, so its own saves are not recorded. A drawing also keeps up to six distinct `requestId`s and the surfaces it was asked on. It always answers `next(e)`, so it changes nothing, and it never waits on its record or its save: each hook answers at once and the save to `$.store` runs beside the dispatch, so it costs other hooks and drawings no time. `claude plugin validate` lists its `on('*')` hook as `gating hook without .catch: *`; that line is a fact, not a warning (DOC, `reference.md` 2.1.332). A probe hook that fails is skipped and the dispatch runs on, which is right for an observer, so the probe has no `.catch`. A new name, shape, id or surface is saved at once and the rest every 25 hits, so the last few counts may be lost when the session ends. Its bounds: a shape is cut at 600 characters, 4 levels and 30 keys per object, 12 distinct shapes per name, 300 names, and the whole record at 200,000 characters; what does not fit is counted (`other`, `dropped`), not kept. Keys are recorded, so look at a capture before sharing it: a key that comes from the person's data is a value. (DOC 2.1.332, engine types, for what the hooks do; UNVERIFIED: the load below, whether `on('*')` hears another plugin's `store.*` dispatches, and whether a save that finishes after the hook returned lands.)

Load it beside the mod under test; both folders are read as `--plugin-dir` folders:

```bash
claude --plugin-dir ./my-mod --plugin-dir "<plugin root>/scripts/probe"
```

Where no flag can be given (a session Desktop starts), add both absolute paths to `CLAUDE_CODE_PLUGIN_DIRS`, after any path already there and separated by the platform's path-list separator, in the process environment or the `env` block of the user's `settings.json` in `<claude config folder>`. Set `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` beside it, as the Live check's step 1 does. Use the session as usual, so the rows you want drawn do come: a narration, a tool call, a subagent. Then read it:

```bash
node "<plugin root>/scripts/probe/read.mjs" find <claude config folder>
node "<plugin root>/scripts/probe/read.mjs" summary <file that find marked probe>
node "<plugin root>/scripts/probe/read.mjs" dump <any mod's store file> [--shapes]
```

`find` lists the `.json` files under a folder, three levels down, and marks the one with a probe record; it stops after 200 files and prints a last line saying so, so run it again on a deeper folder. `summary` prints each event and drawing with its count and shapes. `dump` prints a store file whole, to see what a mod kept or lost, or with `--shapes` as one shape per top-level key. Any other flag is refused with exit 2. The reader only reads. `$.store` is "a JSON file of the plugin's own under the user's Claude Code configuration directory" (DOC, the 2.1.332 types); its file name and layout are UNVERIFIED, which is why `find` and `summary` look for the record at any depth.

Remove it after: drop its folder from the `--plugin-dir` flags or from `CLAUDE_CODE_PLUGIN_DIRS`, and delete the store file that `find` marked once the capture is read; the engine keeps a store between sessions, so the record stays until then. Never leave the probe loaded beside a mod you ship measurements on: it hears every event and costs a hook on each.

## Verification

Run for each changed mod: `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`. It runs `claude plugin validate <mod>`, `claude plugin test <mod>`, `check-mod-colors.js` (which reads `ThemeKey` from the mod's engine-laid `.claude-plugin/types/claude-code/index.d.ts`, or `--types <claude-code.d.ts>`, or else the bundled `plugin-authoring` skill's `types/claude-code.d.ts` that the CLI unpacked last under `<temp>/claude/bundled-skills/`, named in the check's `types_from`), the look check and `tsc -p <mod> --skipLibCheck false --noEmit`, once the engine, or the stand-in copy below, has put the mod's types in place; a check that cannot run says why and how to fix it. `tsc` with `skipLibCheck` off also checks the mod's own `types/index.d.ts`, which the engine-laid `tsconfig.json` skips; errors inside `.claude-plugin/types/` are left out, since they are not the mod's to fix. `validate` prints its errors first, under `✘ Found N error(s):`, one `❯ <file or field>: [line N: ]<message>` line each, ahead of long warning and plugin-directory sections; mod-check turns those lines into findings with rule `validate`, since the last lines of the output it keeps hold none of them (OBS 2.1.341: a `types/index.d.ts` with an `import` failed as `types: line 1: \`import\` reaches outside the file`). `/reload-plugins` reads a local mod again from its folder, so a change shows without a version bump (OBS 2.1.330). That holds for a mod loaded from a folder. One installed from a marketplace runs its cached copy until its version is bumped and updated (`themes.md`, Setting the theme). The test kit's `expect` has no `toBeCloseTo`. `validate` reports it only as a `TS2339` warning, and the test then fails (OBS 2.1.330).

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
- After an update, run `node "<plugin root>/scripts/mod-drift.mjs" run` (against a baseline created with `snapshot --out <file>`, or run `snapshot` and `compare <old.json> <new.json>`, then `stale <report.json>` to find affected reference lines; `--help` lists all subcommands; or compare old and new `claude-code.d.ts` with the TypeScript compiler). 2.1.317 to 2.1.330 went from 147 to 167 events and from 88 to 102 calls.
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
- [ ] The module passes the static reading rules (`doc-only.md`, create).

A look is verified only by a screenshot of the real surface: Desktop light, Desktop dark, terminal. The test kit returns the tree, a `Client` module's included, as plain data with step names as written, and paints no cells or pixels on either surface (DOC, OBS 2.1.332); it drops Svg and Text keys. A passing test does not prove a `Client` module runs on Desktop: a JSX-factory shadow there still fails ([Client](desktop-elements.md#client)). No route draws the terminal without a screenshot, so read its rows and cells from the step names in the [Spacing steps table](builds-and-rules.md#spacing-steps-harness-for-desktop-code-for-the-terminal). Say plainly which of the three was not seen. The `mod-auditor` agent of this plugin runs this list over a mod's source and reports; it never edits.

### Live check in the app

Only the person can run this, since computer use cannot drive Claude's window. Give them these steps whole, and ask for each shot by its surface.

1. **Load the mod from its folder.** In a terminal: `claude --plugin-dir <mod folder>`. In a session Desktop starts, add the folder's absolute path to `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of the user's `settings.json` in `<claude config folder>`, after any path already there, separated by the platform's path-list separator (`;` on Windows, `:` elsewhere). Set `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` beside it, so the long-lived Desktop session watches the folder, then start a new session (DOC, `reference.md` 2.1.332). That `env` block is read by every later session, terminal and Desktop alike, until step 7 takes the entries out (INF). To record payloads in the same run, add the probe mod's folder the same way (Probe mod, above).
2. **Reload after each edit.** With the watch switch, a save reloads the mod in a Desktop session (DOC 2.1.332). Without it, start a new session after each edit, or fall back to `/reload-plugins`: Desktop 18.19841 lists the command and holds a builder of a `reload_plugins` control request, CODE 18.19841, though the link between the two was not traced; that it re-reads a `CLAUDE_CODE_PLUGIN_DIRS` folder in a Desktop session is UNVERIFIED. In a terminal, `/reload-plugins` re-reads a mod loaded from a folder (OBS 2.1.330).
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

A child session (`start_session`, Desktop's Code tab only; CODE 18.19841, `agents-and-sessions.md`):

```text
Call the start_session tool once to start a child session titled "Live check child" with the prompt "Reply with one word and stop." Then reply with the tool's text exactly.
```

Without a press on a mod's button just before, `start_session` shows a card instead of starting the session (CODE 18.19841): ask the person to start it from the card. What each payload holds, and the probe's reader for it: Probe mod, above, and `agents-and-sessions.md`.
