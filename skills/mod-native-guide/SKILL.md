---
name: mod-native-guide
description: Measured design rules for Claude Code mods, so what a mod draws looks native on Desktop and in the terminal, plus what Anthropic's mods pages say that the bundled plugin-authoring skill does not. Use when you design, build, restyle, audit or maintain anything a mod draws (ui.render trees for the band, a Pane, the footer chip, transcript rows, status lines, toasts, a theme's colors, backdrop, sound or style), choose its colors, spacing, type or wording, troubleshoot a mod that does not load or draw, or check whether a documented promise holds on screen. Not for the hook API itself, which the bundled plugin-authoring skill covers; this skill points to it.
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *)
---

# Mod native guide

Measured design rules, recipes, traps and checks for Claude Code mods on Desktop and terminal. Pair with bundled `plugin-authoring` (`reference.md`, `look.md`, `types/claude-code.d.ts`); when any page disagrees with the installed `claude-code.d.ts`, the installed types win.

Plugin root: `${CLAUDE_PLUGIN_ROOT}`. Wherever a reference page writes `<plugin root>` or `scripts/…`, it means this folder.
Reference pages: `${CLAUDE_SKILL_DIR}/references/`.

## Build a mod

1. **Read one start page, for your site**, and nothing else until it sends you on. Each holds the host's frame, a skeleton, the rules that decide that site's review and the check steps.

   | Building | Read |
   |---|---|
   | a band above the prompt (`AbovePrompt`) | [references/start-band.md](references/start-band.md) |
   | a pane beside the chat (`Pane`, `$.ui.open`) | [references/start-pane.md](references/start-pane.md) |
   | a theme (`$.theme.set`: colors, backdrop, style) | [references/start-theme.md](references/start-theme.md), after `look.md` of `plugin-authoring`; [references/themes.md](references/themes.md) only for a `Shader`, sound or a scene rebuilt from the session |
   | a footer chip (`SessionMode`), a status line (`$.ui.status`) or a toast (`$.ui.toast`) | [references/start-footer.md](references/start-footer.md); a pane the chip opens also [references/start-pane.md](references/start-pane.md) |
   | a line added to a reply or a tool row (`AssistantMessage`, `ToolUse`) | [references/start-transcript.md](references/start-transcript.md) |
   | any other site (a `ToolGroup` fold, `UserMessage`, `Placed`, a hook with no UI) | [references/builds-and-rules.md](references/builds-and-rules.md), then the recipe it names |

2. **Write the mod and its tests** against the bundled `plugin-authoring` types, with a `README.md` of at least 40 words in the mod folder and a `license` in `plugin.json` (or a `LICENSE` file): in a Git repository `claude plugin validate` fails without them (`README_TRIVIAL`, `LICENSE_MISSING`, CLI 2.1.341). A missing icon is only a warning.
3. **Check it in one call**, below, until it passes. It runs `claude plugin validate`, `claude plugin test` and `tsc` itself: do not run them again by hand.
4. **Look at it once** in the Desktop preview, below, and fix what the picture or a diagnostic shows.

The `mod-auditor` agent is for a person who asks for an audit or review of a mod. Building one does not need it: the check and the preview cover a build.

## Check a mod in one call

```text
node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" --json <mod dir>...
```

Runs `claude plugin validate`, `claude plugin test` (when `hooks/hooks.json` exists), the theme-color check (rule 1), the look check (rules 2, 3, 4, 6, 9, 14, 15, 16 for brand and plugin-name text, 17, the site table, and 13 deterministic theme lints under rule `themes`: `lineHeight` points, `glass.tint` luminance, removed `{ image }` ground, colliding `theme` command, hyphenated SVG ids, local `#id` hrefs, `prefers-reduced-motion`, static `<Shader>` SVGs, literal `<Shader module>`, `<= 8` `<Shader values>`, `Backdrop` plugin guard, no `await` in `tool.call`, and `Heading` with `AssistantMessage`) and `tsc` with `skipLibCheck` off (through the mod's `tsconfig.json`, or else the engine-laid or bundled types, named in `types_from`). Each check reports `pass`, `fail`, `skipped` with a reason, or `error` with a `fix_hint`; each finding carries `file`, `line`, `rule`, `value`, `message` and `fix`. In a theme, `colors` counts the palette's own raw colors as `theme_inputs`, not findings. Exit 0 nothing failed, 1 a finding, 2 a check could not run. Narrow with `--only` / `--skip validate,test,colors,look,types`; approved raw colors go in `--exceptions <json>` (its `{exceptions: [...]}` form or the same flat `{file, value, reason, by, approved}` list `--allow` takes), approved look values in `--allow <json>`; `--timeout <s>` (default 300) bounds each spawned tool. It reads source only: it never proves a look.

## Look at a mod in one call

```text
node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --plugin <mod dir> --cwd . --crop --shots <dir>
```

Starts the mod in a local `claude -p` with no model turn (0 tokens), draws the site it hooks, the pane it opens or the theme it sets with the installed Claude Desktop's own code, in light and dark. It prints one `diagnostics <mode>:` line per mode, `none` or each code with its message, and saves `<dir>/preview.png` (light and dark side by side), one PNG and one JSON report per mode. Read `preview.png` once; open a JSON report only for a diagnostic's detail. For a theme, leave out `--crop`: the backdrop fills the window, and the crop keeps only the conversation sample. For a transcript row, draw its test or a rows file instead, as [references/start-transcript.md](references/start-transcript.md) shows: this command draws one sample reply, which a row hook that passes it on leaves blank. Add `--press <key>` to press a Button first (a pane opened from the footer), `--hover <key>` to open a hover card. For states that need mocked turns, run `--test <test file> --crop --pair --shots <dir>` to save light-and-dark pair crops (`tree-<n>-pair.png`) alongside `contact-sheet.png`. A person can also run `/mod-kit:preview` directly. Other flags, the diagnostic codes and `--test` triggers: [references/desktop-preview.md](references/desktop-preview.md). The preview is HARNESS, not the app: settle a look with real light and dark Desktop and terminal screenshots ([references/verification-and-probe.md](references/verification-and-probe.md)).

## Reference files

| File | Read when |
|---|---|
| `references/start-band.md` | building a band: the one page a standard band needs |
| `references/start-pane.md` | building a dock pane: the one page a standard pane needs |
| `references/start-theme.md` | building a theme of colors and a backdrop: the one page beyond `look.md` it needs |
| `references/start-footer.md` | building a footer chip, a status line or a toast: the one page they need |
| `references/start-transcript.md` | adding a line to a reply or a tool row: the one page a standard row needs |
| `references/builds-and-rules.md` | starting any build or review: measured builds, labels, 22 rules, quick tables, theme summary |
| `references/desktop-preview.md` | running `scripts/desktop-preview/preview.mjs`, `preview-<mode>.json` diagnostics, or `--test` triggers |
| `references/verification-and-probe.md` | running `mod-check.mjs` or its parts (`validate`/`test`/`tsc`/`check-mod-colors.js`), `mod-drift.mjs`, `scripts/probe/`, or live screenshots |
| `references/doc-only.md` | checking mods docs vs `plugin-authoring`, troubleshooting errors, or doc-vs-measurement gaps |
| `references/traps.md` | host output differs from types, or before choosing a layout/hover/meter pattern |
| `references/recipes.md` | building meters, tooltips, sections, rows, cards, toggles, fields, footer chips or empty states |
| `references/desktop-tokens.md` | looking up Desktop `--cds-*` sizes, colors, radii, shadows, motion or `ThemeKey` mappings |
| `references/desktop-elements.md` | checking Desktop DOM/CSS mapping per element/prop and schema bounds |
| `references/desktop-sites.md` | drawing in the band, dock/rail pane, footer, toast, status line or transcript |
| `references/harness-measurements.md` | checking exact px, ink or box figures from Desktop's harness |
| `references/native-components.md` | checking native Desktop UI by topic or imitating rows, meters, tooltips, menus, dialogs, toasts |
| `references/native-catalog.md` | imitating Badge, tabs, tables, cards, icons, pickers, rings and shadows |
| `references/native-forms.md` | building fields/states, date picker, Counter, Spinner, ring and popover constants |
| `references/native-screens.md` | reading pixel measurements of native controls and shipped mods on real captures |
| `references/codetab-surfaces.md` | matching surrounding Code tab code fences, diffs, sidebar rows, banners and empty states |
| `references/composer-and-pr.md` | matching attachment chips, queued messages, slash popup, PR chips/rows and key caps |
| `references/engine-behaviour.md` | checking redraw triggers, tree limits, hover/focus, `hotkey`, Select popups or `prompt.fill` |
| `references/api-behaviour.md` | checking event/state/reload contracts, usage data, limits, localization and test-kit limits |
| `references/mounts-and-transcript.md` | hooking transcript rows: framing, 5 s withhold timer, unasked row kinds (2a) and tool groups |
| `references/agents-and-sessions.md` | tracking subagents, Workflow runs, `journal.jsonl`, StructuredOutput or `start_session` |
| `references/terminal.md` | building for the terminal: elements, themes, cell framing and CLI glyph conventions |
| `references/themes.md` | building or auditing themes: `$.theme.set`, backdrop, glass tint, redraw motion, `Shader`, sound, contrast |
