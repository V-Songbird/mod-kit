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

| Limit | What it means for you |
| --- | --- |
| Claude Code only | Mod Kit has one package, for Claude Code, because mods are a Claude Code feature. |
| Measurements belong to a named build | Every pixel, color and behavior holds for the Claude Desktop and Claude Code build its label names ([evidence labels](how-it-works.md#evidence-labels)). On a newer build, treat a value as likely rather than certain until re-checked. |
| Unverified rules rest on inference or an unseen claim | A rule labelled `UNVERIFIED` is inferred, or stated and never seen where a look rests on it. Do not ship a look that depends on it without a screenshot. |
| Screenshots settle how a mod looks | Check the desktop app in light and dark, and the terminal, with real screenshots before shipping. |
| The terminal look has no preview | No script draws a mod in the terminal. The test kit returns the tree a mod built, with its step names as written, and never the cells the terminal paints (`DOC` and `OBS`, engine 2.1.332). A headless terminal capture would need a native pseudo-terminal and a signed-in session (`INF`). Check terminal spacing, such as the rows between messages and the cells between tabs, in a terminal screenshot, and read step names against the [spacing steps table](../../skills/mod-native-guide/references/builds-and-rules.md#spacing-steps-harness-for-desktop-code-for-the-terminal). |
| The Desktop preview is not the full app | It draws Desktop only. Running the preview needs Node.js 22.4 or later and an installed Chromium browser, plus `ffmpeg` when exporting video ([how it works](how-it-works.md#what-you-can-do)). It skips the outer window, `Client` frames, sound and display scaling. A cell beside the prompt (`BesidePrompt`) is named, with its `Client` modules, and not drawn. It shows `Code` and `Markdown` as source text and reports `LEAF_NOT_DRAWN`. |
| A test cannot fire everything a session does | A test of the mod raises compactions, turns, tool calls, agent starts and session starts and ends, but not a pointer click on a theme's backdrop. A `/clear` is two calls the test makes. What the app does with a `/clear`, a turn's streamed steps, a session's end or the classic compaction hooks was not traced. The test writes every message and summary, since the preview ships none. Its pictures leave out a theme's scene and the agent row, draw the app's compaction line as a plain stand-in, and show a chat row the mod passed on the same way as one whose text it rewrote. A screenshot still settles how each effect looks. |
| `mod-check` and `/mod-kit:check` read source, by pattern | They need Node.js 22.4 or later. The look check matches patterns, so it can miss a shape written another way and covers only the rules it names (2, 3, 4, 6, 9, 14, 15, 16 for brand and plugin-name text, 17, the site table, and 13 deterministic theme lints). The colors check reads painting props given a literal or resolved through local constants, object lookups, ternary or logical expressions, and local relative imports, plus raw color literals anywhere; it does not trace values computed at runtime or returned by function calls. It reads the engine's types, which Claude Code lays in a mod's `.claude-plugin/types/` the first time a session loads the mod, or a file passed with `--types`, or else the types of the bundled `plugin-authoring` skill. The types check needs `tsc` on `PATH`; a mod with no `tsconfig.json` is checked through a temporary one using the engine-laid, `--types`, or bundled types. It skips only when the mod has no TypeScript sources; when TypeScript sources exist and neither a `tsconfig.json` nor engine or bundled types are found, it fails closed with an error (exit 2) and a fix. The validate and test checks need `claude` on `PATH`, and `claude plugin test` runs the mod's own code and tests. The validate check reports each error `claude plugin validate` prints as a finding, with the file or field and the line it names; warnings alone do not fail it. A clean report never proves a look. |
| The audit reads source files only | `mod-auditor` never runs or renders a mod, so it lists visual checks for screenshots rather than judging how the mod looks. |
