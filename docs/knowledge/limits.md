---
type: knowledge
summary: "Every current limit of Mod Kit and what it means for you: Claude Code only, build-pinned measurements, unverified labels, what only screenshots prove, why the terminal look has no preview, what the Desktop preview omits, and what the source-only checks and audit cannot judge."
related_files:
  - README.md
  - skills/mod-native-guide/SKILL.md
  - agents/mod-auditor.md
---

# Mod Kit limits

This page lists every current limit of Mod Kit and what it means for you. The README names the four that matter most, under [Good to know](../../README.md#good-to-know).

## Overview

| Limit | What it means for you |
| --- | --- |
| Claude Code only | Mod Kit ships one package, for Claude Code, because mods are a Claude Code feature. |
| Measurements belong to a named build | Every pixel, color and behavior holds for the Claude Desktop and Claude Code build its label names ([evidence labels](how-it-works.md#evidence-labels)). On a newer build, treat a value as likely rather than certain until re-checked. |
| Unverified rules rest on inference or an unseen claim | A rule labelled `UNVERIFIED` is inferred, or stated and never seen where a look rests on it. Do not ship a look that depends on it without a screenshot. |
| Screenshots settle how a mod looks | Check the desktop app in light and dark, and the terminal, with real screenshots before shipping. |
| The terminal look has no preview | No script draws a mod in the terminal. The test kit returns the tree a mod built, with its step names as written, and never the cells the terminal paints (`DOC` and `OBS`, engine 2.1.332). A headless terminal capture would need a native pseudo-terminal and a signed-in session (`INF`). Check terminal spacing—such as the rows between messages and the cells between tabs—in a terminal screenshot, and read step names against the [spacing steps table](../../skills/mod-native-guide/references/builds-and-rules.md#spacing-steps-harness-for-desktop-code-for-the-terminal). |
| The audit reads source files only | `mod-auditor` never runs or renders a mod, so it lists visual checks for screenshots rather than judging how the mod looks. |

## Desktop preview (`preview.mjs` and `/mod-kit:preview`)

- **Desktop only, not the full app.** Requires Node.js 22.4 or later and an installed Chromium browser, plus `ffmpeg` when exporting video ([how it works](how-it-works.md#what-mod-kit-ships)).
- **Omitted surfaces and features.** Skips the outer window, `Client` frames, sound and display scaling. A cell beside the prompt (`BesidePrompt`) is named, with its `Client` modules, and not drawn. `Code` and `Markdown` leaves are shown as source text and reported as `LEAF_NOT_DRAWN`.
- **Test-trigger limits (`--test`).** A mod test can raise compactions, turns, tool calls, agent starts and session starts and ends, but not a pointer click on a theme's backdrop. A `/clear` is two calls the test makes. What the real app does with `/clear`, a turn's streamed steps, a session's end or classic compaction hooks was not traced. The test writes every message and summary, since the preview ships none. Its pictures omit a theme's scene and the agent row, draw the app's compaction line as a plain stand-in, and show a chat row the mod passed on the same way as one whose text it rewrote. Real screenshots still settle how each effect looks.

## Static source checks (`mod-check.mjs` and `/mod-kit:check`)

Requires Node.js 22.4 or later; a clean report never proves how a mod looks.

- **Pattern-based look checks.** The look check matches source patterns, so it can miss a shape written another way. It covers rules 2, 3, 4, 6, 9, 14, 15, 16 (for brand and plugin-name text), 17, the site table, and 13 deterministic theme lints.
- **Theme-color checks (`check-mod-colors.js`).** Resolves painting props passed as literals or via local constants, object lookups, ternary or logical expressions, and local relative imports, plus raw color literals anywhere. It does not trace values computed at runtime or returned by function calls. It reads `ThemeKey` from the engine types in `.claude-plugin/types/` (laid when Claude Code first loads a mod), a file passed with `--types`, or the bundled `plugin-authoring` skill's types.
- **Type checks (`tsc`).** Requires `tsc` on `PATH`. A mod with no `tsconfig.json` is checked through a temporary one using engine-laid, `--types`, or bundled types. It skips only when the mod has no TypeScript sources; if TypeScript sources exist and neither a `tsconfig.json` nor engine or bundled types are found, it fails closed with exit 2 and a `fix_hint`.
- **Validate and test checks.** Both require `claude` on `PATH`, and `claude plugin test` runs the mod's own code and tests. The validate check reports each error `claude plugin validate` prints as a finding, with the file or field and line it names; warnings alone do not fail it.
