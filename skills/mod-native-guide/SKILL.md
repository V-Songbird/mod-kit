---
name: mod-native-guide
description: Measured design rules for Claude Code mods, so what a mod draws looks native on Desktop and in the terminal, plus what Anthropic's mods pages say that the bundled plugin-authoring skill does not. Use when you design, build, restyle, audit or maintain anything a mod draws (ui.render trees for the band, a Pane, the footer chip, transcript rows, status lines, toasts, a theme's colors, backdrop, sound or style), choose its colors, spacing, type or wording, troubleshoot a mod that does not load or draw, or check whether a documented promise holds on screen. Not for the hook API itself, which the bundled plugin-authoring skill covers; this skill points to it.
---

# Mod native guide

Measured design rules, recipes, traps and checks for Claude Code mods on Desktop and terminal. Pair with bundled `plugin-authoring` (`reference.md`, `look.md`, `types/claude-code.d.ts`); when any page disagrees with the installed `claude-code.d.ts`, the installed types win.

## Workflow

1. **Core rules:** Read [references/builds-and-rules.md](references/builds-and-rules.md) first (measured builds, labels `OBS > HARNESS > CODE > DOC > MOD > INF > UNVERIFIED`, 22 review rules, spacing steps, text roles, safe `ThemeKey`s).
2. **Native twins:** Check [references/native-components.md](references/native-components.md); never duplicate native UI.
3. **One site:** `AbovePrompt` band, `Pane` (dock/rail), `SessionMode` chip, `$.ui.status`, `$.ui.toast`, transcript row (`AssistantMessage`/`ToolUse`), or `$.theme.set`.
4. **Recipes & traps:** Start from [references/recipes.md](references/recipes.md) and [references/traps.md](references/traps.md). Use steps (`xs`–`xl`), `ThemeKey`s, text roles, explicit Button `columnGap`, and `$.state` atoms.
5. **Verify:** Run `claude plugin validate`, `claude plugin test`, `scripts/check-mod-colors.js`, `scripts/desktop-preview/preview.mjs` ([references/desktop-preview.md](references/desktop-preview.md)), and `mod-auditor`. Settle visuals with real light/dark Desktop and terminal screenshots ([references/verification-and-probe.md](references/verification-and-probe.md)).

## Reference files

| File | Read when |
|---|---|
| `references/builds-and-rules.md` | starting any build or review: measured builds, labels, 22 rules, quick tables, theme summary |
| `references/desktop-preview.md` | running `scripts/desktop-preview/preview.mjs`, `preview-<mode>.json` diagnostics, or `--test` triggers |
| `references/verification-and-probe.md` | running `validate`/`test`/`tsc`/`check-mod-colors.js`/`mod-drift.mjs`, `scripts/probe/`, or live screenshots |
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
