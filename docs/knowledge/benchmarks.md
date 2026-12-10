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

**Correction, 2026-12-10.** Both batches first reported that the Desktop preview flagged a refused style rule on 3 of 3 themes made without Mod Kit. Screenshots of the app proved that flag false: a theme the preview flagged drew its message bubble and reply card in Desktop exactly as the theme asked. The preview handed Desktop's style builder one color in a form the builder cannot read, so every theme with message styles was flagged and drawn without them. With that fixed, none of the 12 themes is flagged, and the theme pictures of both batches were drawn and judged again. The tables below give the corrected figures. The themes without Mod Kit painted their own message styles in all 6 sessions, the Mod Kit themes in 1 of 6.

## Batches

### 2026-12-10: 18 sessions after the fixes, Claude Code 2.1.341, Opus 5.5

The same 18 sessions as the first batch below, run again on Mod Kit with every fix listed under [Losses](#losses). Every session ended on its own and every mod passed `claude plugin validate` and its own tests. This time every pane was drawn live by the Desktop preview, on the same 3 TODOs, so all 18 mods have a score.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran the guide, `mod-check` and the Desktop preview | 0 of 9 | 9 of 9, unprompted |
| First `mod-check` run stopped for missing types | | 0 of 9 (first batch: 9 of 9) |
| Wrote its own `tsconfig.json` to run `tsc` | 4 of 9 | 0 of 9 (first batch: 9 of 9) |
| Finished mods with type errors | 1 of 9 (40 errors) | 0 of 9 |
| Themes that paint their own message styles | 3 of 3 | 0 of 3 |
| Blind look score, band (1 to 5, mean of two passes) | 2.8 | 4.7 |
| Blind look score, pane | 3.0 | 3.3 |
| Blind look score, theme | 3.0 | 4.0 |
| Blind look score, all mods | 2.9 | 4.0 |
| Mods with a likely defect, Gemini checklist (any defect above 50%) | 3 of 9 (4 defects) | 0 of 9 |
| Expected defects per mod, Gemini checklist (sum of the 8 probabilities) | 1.87 | 1.65 |
| Median cost per session: band, pane, theme | $1.13, $1.74, $0.88 | $2.27, $1.74, $1.41 |
| Median minutes per session: band, pane, theme | 2.5, 3.9, 2.0 | 3.0, 4.0, 2.5 |
| Total cost of the 9 sessions | $10.95 | $17.51 (+60%) |

The two review passes gave the same mod different scores in 5 of 18 cases. Mod Kit scored higher on bands and themes in both passes, and panes came out about even. The lowest scores without Mod Kit were two bands that set the branch in a monospace font beside an orange count, three themes whose heading lost its weight and whose reply card nearly vanished in dark mode, and one pane that listed escaped source and its own regex as TODOs. Two earlier reviews of this batch are not counted. In the first, the script that joins the light and dark pictures cropped one theme's dark half shorter than its light half; it now crops both halves with one box. The second saw the themes without their message styles, from the flag fault in the correction above. The counted review saw all 18 corrected pictures; on the 12 band and pane pictures, which did not change, its cell means moved by up to 0.5 from the second review.

**A second, deterministic judge.** Gemini's `gemini-decision-1`, through `gemini-api decide`, answered 8 yes-or-no questions per picture about concrete defects (low contrast in each mode, the modes not matching, mixed fonts, a loud accent color, cramped items, broken content, and one question per task), at its highest image resolution. It returns a calibrated probability for each answer, and three runs on the same picture gave the same values to 4 decimals. It picked out the known defects (broken content 0.93 on the pane that listed its regex, against 0.19 on a clean pane). Its findings without Mod Kit: an orange count on two bands, and broken content and unclear rows on one pane. On the first batch it found likely defects in 2 of 8 mods without Mod Kit and 1 of 9 with it. Before the theme pictures were corrected it had also found low contrast on one theme in each batch; on the corrected pictures it finds no likely defect on any theme. Asked instead for one 1-to-5 rating per picture, the same model rated every picture between 3.2 and 4.1, gave the broken pane a 36% chance of the top score, and showed no difference between the arms, so that rating is not used.

The Mod Kit sessions cost more for three reasons the logs show: they fixed the type errors `mod-check` now finds (the first check found some in 8 of 9), 2 of 9 also started Mod Kit's `mod-auditor` agent, and they drew the mod before stopping. The arm without Mod Kit also cost less than in the first batch ($10.95 against $13.25).

The prediction was written before the batch:

- **Held:** Mod Kit runs its guide, check and preview in 9 of 9 sessions, and the other arm in 0 of 9.
- **Held:** at most 2 of 9 Mod Kit sessions write their own `tsconfig.json`. None did.
- **Held:** the first `mod-check` run never stops for missing types in 8 or more of 9. It never did.
- **Refuted:** Mod Kit's cost premium falls below 15%. It rose to 60%.
- **Held in part:** Mod Kit's bands score above the other arm's (4.7 against 2.8). The second half, fewer of its themes get the refused-style flag, is void: the flag was the preview's fault.

### 2026-12-09: 18 sessions, Claude Code 2.1.341, Opus 5.5

Three mods, each built 3 times with Mod Kit and 3 times without it, by `claude -p --model opus` from the same plain request. The request never names Mod Kit. Every session ended on its own (exit 0) and every mod passed `claude plugin validate` and its own tests.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran the measured-look guide | 0 of 9 | 9 of 9, unprompted |
| Checked the mod with `mod-check` | 0 of 9 | 9 of 9, unprompted |
| Drew the mod in the Desktop preview and opened the light and dark pictures | 0 of 9 | 9 of 9, unprompted |
| Themes that paint their own message styles | 3 of 3 | 1 of 3 |
| Blind look score, band (1 to 5, mean of two passes) | 3.3 | 4.7 |
| Blind look score, pane | 3.8 (2 mods) | 3.7 |
| Blind look score, theme | 3.2 | 4.0 |
| Blind look score, all mods | 3.4 (8 mods) | 4.1 (9 mods) |
| Median cost per session: band, pane, theme | $1.19, $1.77, $1.54 | $1.35, $1.95, $1.50 |
| Median minutes per session: band, pane, theme | 2.6, 3.7, 2.8 | 3.2, 5.2, 4.5 |
| Total cost of the 9 sessions | $13.25 | $16.01 (+21%) |

What the rows mean:

- **Message styles.** A theme can restyle the user's bubble, the reply and tool rows through `theme.style`. The row counts themes that set a background on them.
- **Blind look score.** A reviewer agent saw each mod's light and dark render under a random name, with no word of how it was made, and scored "looks like a native part of the Claude desktop app" from 1 to 5. It did this twice and the table gives the mean of both. The counted review is the one run on the corrected theme pictures; the first review of this batch, on pictures that drew no message styles, gave 3.7 against 3.8 on themes and 3.7 against 3.9 on all mods. Bands and themes are the Desktop preview of the finished mod. Panes are drawn from the mod's own tests, since a live pane is still scanning when the preview draws it, so each pane shows the data its own tests chose. One pane made without Mod Kit has no score, because its test failed in the preview's copy of the mod, so the pane row compares 2 mods with 3. Two Mod Kit bands render alike from different code: both follow the guide's rule for band ink.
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
- **Not settled:** Mod Kit's mean look score is at least 0.3 above the other arm's on bands and panes together. It was +0.37 on the first pass and +0.23 on the second of the first review.
- **Refuted:** themes within 0.3 of each other. On the corrected pictures Mod Kit's themes scored 0.83 higher.

### Claude Code results

| Model | Setup | Mean blind look score (1 to 5) |
| --- | --- | --- |
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit after the fixes (2026-12-10) | 4.0 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-10) | 2.9 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit (2026-12-09) | 4.1 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-09) | 3.4 (8 mods) |

## What the skill's measurements are

The skill carries many pixel, color and timing values. They describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries an evidence label and the build it holds for, as [how Mod Kit works](how-it-works.md#evidence-labels) explains.

## Losses

- **It costs more and takes longer.** The Mod Kit sessions cost 21% more in all in the first batch and 60% more in the second, and took longer on most tasks, because they read the guide, ran the checks, fixed what the checks found and drew the mod before stopping. The fixes made the checks find more, not less.
- **It does not win panes.** Panes came out about even in both batches (3.7 against 3.8, and 3.3 against 3.0). Mod Kit scored higher on bands and themes in both. The arm without it scored half a point lower in the second batch than in the first on the same prompts, so part of the gap is run-to-run spread.
- **Its preview flagged every theme that styled its messages.** The preview reported `THEME_STYLE_CONTRAST_REFUSAL` on every theme with message styles and drew them without those styles, though the app drew them. The cause: the preview resolved one of Desktop's own colors, written in relative color syntax, to a `color(srgb …)` value that Desktop's style builder cannot parse, so every contrast check failed. The Mod Kit session that kept the flag in the first batch spent many turns hunting the cause and never found it, and every look score of a theme with message styles was taken on a picture without them. Fixed: the preview hands the builder that color as `rgba()`, and none of the 12 themes is flagged. Whether the guide steers Mod Kit away from message styles, which 5 of its 6 themes left alone, is not measured.
- **Its color check failed every theme.** All 6 themes, with and without Mod Kit, failed the color check of `mod-check`. The findings were the palette's own colors and the `make-colors.js` helper copied from Claude Code, which a theme needs. One Mod Kit session said so in its answer and left the colors as they were. Fixed after the batch: in a theme those colors are listed as theme input, not failures, and the helper is not read. All 6 themes now pass.
- **Its look check flagged the word TODO.** It read "TODO" in 5 of the 6 panes as a label in capitals. Fixed after the batch: code markers and acronyms such as TODO and JSON pass.
- **Its color check needed types a new mod lacks.** A mod no session has loaded has no engine types, so every Mod Kit session spent extra turns finding them and passing `--types`. Its type check was skipped too, so in all 9 sessions the agent wrote its own `tsconfig.json` and ran `tsc` by hand. Fixed after the batch: `mod-check` takes the bundled `plugin-authoring` types itself for both checks and names them.
- **Its preview drew panes before their data.** A live pane was drawn while it was still scanning, and one pane's own test failed in the preview's copy, which renamed the mod folder. Fixed after the batch: the preview waits for the tree to settle, and the copy keeps the folder's name.
- **The pictures come from Mod Kit's own preview.** Every picture judged, in both arms, was drawn after the sessions by Mod Kit's Desktop preview, which runs Desktop's renderer code in a headless browser; none is a screenshot of the app. The Mod Kit sessions had tuned their mods against that same preview, so anything it draws unlike the app favors Mod Kit. Screenshots of the app, light and dark, for 4 mods of the second batch (a band and a theme from each arm) matched the preview, the band defects included, except the message styles of the flagged theme, which led to the correction above. The preview leaves out the glows a theme's backdrop draws at the window's edges.
- **Small sample.** 3 sessions per cell. The two passes of the Claude reviewer gave the same mod different scores in 2 of 17 cases in the first batch and 5 of 18 in the second, and re-reviewing unchanged pictures moved cell means by up to half a point. Treat a gap under half a point as noise. The Gemini checklist is deterministic, but its gap in expected defects (1.65 against 1.87) is small; its clearest signal is the count of likely defects.

An earlier batch of the same 18 sessions is not counted. It ran with a fixed list of allowed commands, and that list refused Mod Kit's guide and agent in all 9 Mod Kit sessions, so it measured Mod Kit installed but unusable.
