---
type: knowledge
summary: "Mod Kit's published measurements: one batch of 18 headless sessions (3 mods, with and without Mod Kit, 3 each) on Claude Code 2.1.341, what it showed, what it lost and how it was run; read before publishing a figure about Mod Kit."
related_files:
  - README.md
  - skills/mod-native-guide/SKILL.md
  - scripts/mod-check.mjs
  - scripts/check-mod-colors.js
  - scripts/desktop-preview/preview.mjs
---

# Mod Kit benchmarks

This page holds every published measurement of Mod Kit. It extends [Does it work?](../../README.md#does-it-work) on the README.

## Batches

### 2026-12-09: 18 sessions, Claude Code 2.1.341, Opus 5.5

Three mods, each built 3 times with Mod Kit and 3 times without it, by `claude -p --model opus` from the same plain request. The request never names Mod Kit. Every session ended on its own (exit 0) and every mod passed `claude plugin validate` and its own tests.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran the measured-look guide | 0 of 9 | 9 of 9, unprompted |
| Checked the mod with `mod-check` | 0 of 9 | 9 of 9, unprompted |
| Drew the mod in the Desktop preview and opened the light and dark pictures | 0 of 9 | 9 of 9, unprompted |
| Themes the preview flags for a refused style rule | 3 of 3 | 1 of 3 |
| Blind look score, band (1 to 5, mean of two passes) | 3.5 | 4.3 |
| Blind look score, pane | 4.0 (2 mods) | 3.7 |
| Blind look score, theme | 3.7 | 3.8 |
| Blind look score, all mods | 3.7 (8 mods) | 3.9 (9 mods) |
| Median cost per session: band, pane, theme | $1.19, $1.77, $1.54 | $1.35, $1.95, $1.50 |
| Median minutes per session: band, pane, theme | 2.6, 3.7, 2.8 | 3.2, 5.2, 4.5 |
| Total cost of the 9 sessions | $13.25 | $16.01 (+21%) |

What the rows mean:

- **Refused style rule.** The Desktop preview runs Desktop's own style builder on each finished theme and reports `THEME_STYLE_CONTRAST_REFUSAL` when it drops a `theme.style` rule for text under 3:1 contrast. The one Mod Kit theme that kept the flag tried raw colors at 14:1 contrast and still got it. Desktop's code explains why: over a backdrop it judges text against its frosted-glass grounds, not the rule's own background (CODE 18.57950). No screenshot has confirmed it yet, so read the row as "the preview flags it", not "the app refuses it".
- **Blind look score.** A reviewer agent saw each mod's light and dark render under a random name, with no word of how it was made, and scored "looks like a native part of the Claude desktop app" from 1 to 5. It did this twice, with new names the second time, and the table gives the mean of both. Bands and themes are the Desktop preview of the finished mod. Panes are drawn from the mod's own tests, since a live pane is still scanning when the preview draws it, so each pane shows the data its own tests chose. One pane made without Mod Kit has no score, because its test failed in the preview's copy of the mod, so the pane row compares 2 mods with 3. Two Mod Kit bands render alike from different code: both follow the guide's rule for band ink.
- **Cost.** `total_cost_usd` from each session's result: what the tokens would cost at API prices. The sessions ran on a subscription.

How it was run:

- **Tasks.** The prompts asked for "a thin band above the prompt that shows the current git branch and how many files have changed", "a side pane that lists every TODO comment in this project with its file and line, and a Refresh button", and "a calm theme with a soft backdrop behind the chat that stays easy to read in light and dark mode". Each prompt added: look like it belongs in the Claude desktop app in light and dark mode, finish it, and check it before you stop. The band's folder was a git repo with 2 changed files. The pane's folder held 3 TODOs, in a `.ts`, a `.py` and a `.md` file. The theme's folder was empty.
- **Isolation.** `--setting-sources project --strict-mcp-config --no-session-persistence`, so no user settings, hooks, MCP servers or user plugins loaded. Both arms had the same built-in plugins, `plugin-authoring` among them. The Mod Kit arm added `--plugin-dir` with this repository.
- **Permissions.** `--permission-mode auto` in both arms.
- **Machine.** One Windows 11 machine, 3 sessions at a time, interleaved by repetition, task and arm.
- **Scoring.** Every finished mod went through `claude plugin validate`, `claude plugin test`, `mod-check.mjs --only colors,look` and the Desktop preview on Desktop 18.57950.

The prediction was written before the batch:

- **Held:** Mod Kit runs its guide in at least 8 of 9 sessions, and its check or preview in at least 3. It did in 9 of 9.
- **Held:** Mod Kit costs at most 25% more per task. It cost +13% on bands, +10% on panes and −3% on themes.
- **Not settled:** Mod Kit's mean look score is at least 0.3 above the other arm's on bands and panes together. It was +0.37 on the first pass and +0.23 on the second.
- **Not settled:** themes within 0.3 of each other. They were 0.33 apart on the first pass, in Mod Kit's favor, and 0 apart on the second.

### Claude Code results

| Model | Setup | Mean blind look score (1 to 5) |
| --- | --- | --- |
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit | 3.9 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit | 3.7 (8 mods) |

## What the skill's measurements are

The skill carries many pixel, color and timing values. They describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries an evidence label and the build it holds for, as [how Mod Kit works](how-it-works.md#evidence-labels) explains.

## Losses

- **It costs more and takes longer.** The Mod Kit sessions cost 21% more in all, and took longer on every task, because they read the guide, ran the checks and drew the mod before stopping.
- **It won bands only.** Bands made with Mod Kit scored higher in both passes. Panes made without it scored a little higher in both passes, and themes came out about even.
- **Its preview flag gave no way out.** The refused-style flag named no rule, so the Mod Kit session that kept it spent many turns hunting the cause and never found it. Fixed after the batch: the flag now names the refused rules, and says that over a backdrop Desktop judges text against its frosted glass. On the four flagged themes it names `UserMessage` and `ToolUse` in all four, `AssistantMessage` in three and the message colors in two.
- **Its color check failed every theme.** All 6 themes, with and without Mod Kit, failed the color check of `mod-check`. The findings were the palette's own colors and the `make-colors.js` helper copied from Claude Code, which a theme needs. One Mod Kit session said so in its answer and left the colors as they were. Fixed after the batch: in a theme those colors are listed as theme input, not failures, and the helper is not read. All 6 themes now pass.
- **Its look check flagged the word TODO.** It read "TODO" in 5 of the 6 panes as a label in capitals. Fixed after the batch: code markers and acronyms such as TODO and JSON pass.
- **Its color check needed types a new mod lacks.** A mod no session has loaded has no engine types, so every Mod Kit session spent extra turns finding them and passing `--types`. Its type check was skipped too, so in all 9 sessions the agent wrote its own `tsconfig.json` and ran `tsc` by hand. Fixed after the batch: `mod-check` takes the bundled `plugin-authoring` types itself for both checks and names them.
- **Its preview drew panes before their data.** A live pane was drawn while it was still scanning, and one pane's own test failed in the preview's copy, which renamed the mod folder. Fixed after the batch: the preview waits for the tree to settle, and the copy keeps the folder's name.
- **Small sample.** 3 sessions per cell and one reviewer model. The two passes gave the same mod different scores in 6 of 17 cases. Treat a gap under half a point as noise.

An earlier batch of the same 18 sessions is not counted. It ran with a fixed list of allowed commands, and that list refused Mod Kit's guide and agent in all 9 Mod Kit sessions, so it measured Mod Kit installed but unusable.
