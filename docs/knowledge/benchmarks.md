---
type: knowledge
summary: "Mod Kit's published measurements: two batches of 18 headless sessions (3 mods, with and without Mod Kit, 3 each) on Claude Code 2.1.341, before and after the fixes they prompted, what they showed, what they lost and how they were run; read before publishing a figure about Mod Kit."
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

### 2026-12-10: 18 sessions after the fixes, Claude Code 2.1.341, Opus 5.5

The same 18 sessions as the first batch below, run again on Mod Kit with every fix listed under [Losses](#losses). Every session ended on its own and every mod passed `claude plugin validate` and its own tests. This time every pane was drawn live by the Desktop preview, on the same 3 TODOs, so all 18 mods have a score.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran the guide, `mod-check` and the Desktop preview | 0 of 9 | 9 of 9, unprompted |
| First `mod-check` run stopped for missing types | | 0 of 9 (first batch: 9 of 9) |
| Wrote its own `tsconfig.json` to run `tsc` | 4 of 9 | 0 of 9 (first batch: 9 of 9) |
| Finished mods with type errors | 1 of 9 (40 errors) | 0 of 9 |
| Themes the preview flags for a refused style rule | 3 of 3 | 0 of 3 |
| Blind look score, band (1 to 5, mean of two passes) | 2.8 | 4.5 |
| Blind look score, pane | 3.5 | 3.7 |
| Blind look score, theme | 3.0 | 4.0 |
| Blind look score, all mods | 3.1 | 4.1 |
| Mods with a likely defect, Gemini checklist (any defect above 50%) | 4 of 9 (5 defects) | 0 of 9 |
| Expected defects per mod, Gemini checklist (sum of the 8 probabilities) | 1.90 | 1.69 |
| Median cost per session: band, pane, theme | $1.13, $1.74, $0.88 | $2.27, $1.74, $1.41 |
| Median minutes per session: band, pane, theme | 2.5, 3.9, 2.0 | 3.0, 4.0, 2.5 |
| Total cost of the 9 sessions | $10.95 | $17.51 (+60%) |

The two review passes gave the same mod different scores in 3 of 18 cases. Mod Kit scored higher on bands and themes in both passes, and panes came out about even (tied in one pass). The lowest scores without Mod Kit were two bands that set the branch in a monospace font beside an orange count, three themes whose heading lost its weight, and one pane that listed escaped source and its own regex as TODOs. A first review of this batch is not counted: the script that joins the light and dark pictures cropped one theme's dark half shorter than its light half, and the reviewer marked that mod down for it. The script now crops both halves with one box, and the review was run again on the corrected pictures.

**A second, deterministic judge.** Gemini's `gemini-decision-1`, through `gemini-api decide`, answered 8 yes-or-no questions per picture about concrete defects (low contrast in each mode, the modes not matching, mixed fonts, a loud accent color, cramped items, broken content, and one question per task), at its highest image resolution. It returns a calibrated probability for each answer, and three runs on the same picture gave the same values to 4 decimals. It picked out the known defects (broken content 0.93 on the pane that listed its regex, against 0.19 on a clean pane). Its findings without Mod Kit: an orange count on two bands, broken content and unclear rows on one pane, and low dark-mode contrast on one theme. On the first batch it found likely defects in 3 of 8 mods without Mod Kit and 1 of 9 with it. Asked instead for one 1-to-5 rating per picture, the same model rated every picture between 3.2 and 4.1, gave the broken pane a 36% chance of the top score, and showed no difference between the arms, so that rating is not used.

The Mod Kit sessions cost more for three reasons the logs show: they fixed the type errors `mod-check` now finds (the first check found some in 8 of 9), 2 of 9 also started Mod Kit's `mod-auditor` agent, and they drew the mod before stopping. The arm without Mod Kit also cost less than in the first batch ($10.95 against $13.25).

The prediction was written before the batch:

- **Held:** Mod Kit runs its guide, check and preview in 9 of 9 sessions, and the other arm in 0 of 9.
- **Held:** at most 2 of 9 Mod Kit sessions write their own `tsconfig.json`. None did.
- **Held:** the first `mod-check` run never stops for missing types in 8 or more of 9. It never did.
- **Refuted:** Mod Kit's cost premium falls below 15%. It rose to 60%.
- **Held:** Mod Kit's bands score above the other arm's (4.5 against 2.8), and fewer of its themes get the refused-style flag (0 of 3 against 3 of 3).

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
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit after the fixes (2026-12-10) | 4.1 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-10) | 3.1 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit (2026-12-09) | 3.9 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-09) | 3.7 (8 mods) |

## What the skill's measurements are

The skill carries many pixel, color and timing values. They describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries an evidence label and the build it holds for, as [how Mod Kit works](how-it-works.md#evidence-labels) explains.

## Losses

- **It costs more and takes longer.** The Mod Kit sessions cost 21% more in all in the first batch and 60% more in the second, and took longer on most tasks, because they read the guide, ran the checks, fixed what the checks found and drew the mod before stopping. The fixes made the checks find more, not less.
- **In the first batch it won bands only.** Bands made with Mod Kit scored higher in both passes. Panes made without it scored a little higher in both passes, and themes came out about even. After the fixes Mod Kit scored higher on bands and themes and about even on panes, but the arm without it also scored more than half a point lower than in the first batch on the same prompts, so part of the gap is run-to-run spread.
- **Its preview flag gave no way out.** The refused-style flag named no rule, so the Mod Kit session that kept it spent many turns hunting the cause and never found it. Fixed after the batch: the flag now names the refused rules, and says that over a backdrop Desktop judges text against its frosted glass. On the four flagged themes it names `UserMessage` and `ToolUse` in all four, `AssistantMessage` in three and the message colors in two.
- **Its color check failed every theme.** All 6 themes, with and without Mod Kit, failed the color check of `mod-check`. The findings were the palette's own colors and the `make-colors.js` helper copied from Claude Code, which a theme needs. One Mod Kit session said so in its answer and left the colors as they were. Fixed after the batch: in a theme those colors are listed as theme input, not failures, and the helper is not read. All 6 themes now pass.
- **Its look check flagged the word TODO.** It read "TODO" in 5 of the 6 panes as a label in capitals. Fixed after the batch: code markers and acronyms such as TODO and JSON pass.
- **Its color check needed types a new mod lacks.** A mod no session has loaded has no engine types, so every Mod Kit session spent extra turns finding them and passing `--types`. Its type check was skipped too, so in all 9 sessions the agent wrote its own `tsconfig.json` and ran `tsc` by hand. Fixed after the batch: `mod-check` takes the bundled `plugin-authoring` types itself for both checks and names them.
- **Its preview drew panes before their data.** A live pane was drawn while it was still scanning, and one pane's own test failed in the preview's copy, which renamed the mod folder. Fixed after the batch: the preview waits for the tree to settle, and the copy keeps the folder's name.
- **The pictures come from Mod Kit's own preview.** Every picture judged, in both arms, was drawn after the sessions by Mod Kit's Desktop preview, which runs Desktop's renderer code in a headless browser; none is a screenshot of the app. The Mod Kit sessions had tuned their mods against that same preview, so if it draws anything unlike the app, the look scores favor Mod Kit. The type errors (from `tsc`) do not depend on the preview; the refused-style flag comes from Desktop's style code, but no screenshot has confirmed it either. Screenshots of the app for a few mods from each arm would settle it.
- **Small sample.** 3 sessions per cell. The two passes of the Claude reviewer gave the same mod different scores in 6 of 17 cases in the first batch and 3 of 18 in the second, and re-reviewing unchanged pictures moved some scores by a point. Treat a gap under half a point as noise. The Gemini checklist is deterministic, but its gap in expected defects (1.69 against 1.90) is small; its clearest signal is the count of likely defects.

An earlier batch of the same 18 sessions is not counted. It ran with a fixed list of allowed commands, and that list refused Mod Kit's guide and agent in all 9 Mod Kit sessions, so it measured Mod Kit installed but unusable.
