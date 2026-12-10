---
type: knowledge
summary: "Mod Kit's published measurements: four batches of headless sessions (18, 18 and 24 on band, pane and theme, plus a held-out pane in the third, with and without Mod Kit; 18 on a footer chip and a transcript row against the kit before their start pages) on Claude Code 2.1.341, before and after the fixes they prompted, what they showed, what they lost and how they were run; read before publishing a figure about Mod Kit."
related_files:
  - README.md
  - skills/mod-native-guide/SKILL.md
  - skills/mod-native-guide/references/start-band.md
  - skills/mod-native-guide/references/start-pane.md
  - skills/mod-native-guide/references/start-footer.md
  - skills/mod-native-guide/references/start-transcript.md
  - agents/mod-auditor.md
  - scripts/mod-check.mjs
  - scripts/check-mod-colors.js
  - scripts/desktop-preview/preview.mjs
---

# Mod Kit benchmarks

This page holds every published measurement of Mod Kit. It extends [Does it work?](../../README.md#does-it-work) on the README.

**Correction, 2026-12-10.** Both batches first reported that the Desktop preview flagged a refused style rule on 3 of 3 themes made without Mod Kit. Screenshots of the app proved that flag false: a theme the preview flagged drew its message bubble and reply card in Desktop exactly as the theme asked. The preview handed Desktop's style builder one color in a form the builder cannot read, so every theme with message styles was flagged and drawn without them. With that fixed, none of the 12 themes is flagged, and the theme pictures of both batches were drawn and judged again. The tables below give the corrected figures. The themes without Mod Kit painted their own message styles in all 6 sessions, the Mod Kit themes in 1 of 6.

## Batches

### 2026-12-10, fourth batch: 18 sessions on a footer chip and a transcript row, Claude Code 2.1.341, Opus 5.5

No earlier prompt reached the sites without a start page, so the skill still sent a footer chip, a status line, a toast or a transcript row to `builds-and-rules.md` and then a recipe. The skill then gained `start-footer.md` (the chip, the status line and the toast) and `start-transcript.md` (a line under a reply or a tool row), each with a skeleton checked in a scratch mod with `mod-check` and the preview. Two new prompts ran 3 times in each of three arms: without Mod Kit, Mod Kit before those two pages (an export of commit 1c989e3, the control), and the same export with the two pages and their routes added (only those 5 files differ). `chip` asked for "a chip in the footer that opens a side pane listing the TODO comments in this project, and a status line with how many there are", on the 3-TODO folder. `rows` asked for "under each reply in the conversation, a small quiet line with how many tool calls Claude made for it", in an empty folder; the transcript skeleton counts a call's duration by `tool_use_id`, so a count per reply was not in it. Every session ended on its own, and every mod passed `claude plugin validate` and its own tests.

| | Without Mod Kit | Mod Kit before | Mod Kit with the two pages |
| --- | --- | --- | --- |
| Read `builds-and-rules.md` or `recipes.md` | | 6 of 6 | 0 of 6 |
| Read `mounts-and-transcript.md` (`rows`) | | 3 of 3 | 0 of 3 |
| Median guide read: `chip`, `rows` | | 22 KB, 72 KB | 15 KB, 8 KB |
| Started `mod-auditor` | 0 of 6 | 0 of 6 | 0 of 6 |
| Median pictures opened | 0 | 2 | 2 |
| Median turns: `chip`, `rows` | 54, 49 | 51, 50 | 42, 37 |
| Total cost: `chip`, `rows` (3 each) | $6.34, $5.85 | $4.27, $5.49 | $3.65, $3.33 |
| Total cost of the 6 sessions | $12.19 | $9.76 | $6.98 (−28% on the control, −43% without Mod Kit) |
| Chips the preview can draw | 1 of 3 | 3 of 3 | 3 of 3 |
| Pictures with a likely defect, Gemini checklist (void: see below) | 3 of 5 | 5 of 9 | 5 of 9 |

Each `chip` session with the new pages read `start-footer.md` and `start-pane.md` once each, and each `rows` session read `start-transcript.md` once. The control's `chip` sessions skipped `builds-and-rules.md` and read `start-pane.md` and `recipes.md` (one of them 3 times); its `rows` sessions read `builds-and-rules.md` and `mounts-and-transcript.md`, two of them also `desktop-sites.md` and `api-behaviour.md`. Both Mod Kit arms drew the same chip, the new one from `start-footer.md`'s skeleton and the control from recipe 15, which that skeleton follows: the 6 chip pictures are identical to the byte, and so are 5 of the 6 panes they open; the sixth differs only in its summary's wording ("3 TODO comments in 3 files"). 2 of 3 chips without Mod Kit were drawn in `BesidePrompt` through a `Client` module, which the preview does not draw. The `rows` mods counted calls in different ways (from `tool.call`, from `session.append`, from `turn.complete`), so no one set of rows shows all of them; each was drawn from its own test, at the transcript column with the most drawn rows, or for one mod at the mount where its test shows the line. The Gemini checklist's chip questions are not valid: on the skeleton's own chip, checked by hand, they flagged "not like the footer's items" (0.55) and low contrast in dark mode (0.52), as they flagged every Mod Kit chip (0.55 and 0.59). Its `rows` flags (low contrast and an accent color, 0.53 to 0.71, in 2 mods of each arm) were judged on pictures that differ by test, not by look. No Claude blind review was run, for the same reasons. No session's tool calls named the scratch mods the pages were checked on, the mod-works mods or the other arm's kit, and none had a permission denied.

The prediction was written before the batch:

- **Held:** `builds-and-rules.md` or `recipes.md` read in at most 1 of 6 sessions with the pages, in at least 4 of 6 without them. 0 and 6.
- **Held:** `mounts-and-transcript.md` and `desktop-preview.md` each read in at most 1 of 3 `rows` sessions with the pages. 0 and 0.
- **Held in part:** median guide read at most 18 KB on `chip` and 12 KB on `rows` with the pages (15 and 8), and at least 30 KB on each without them. `rows` read 72 KB without them; `chip` read 22 KB, since its sessions went to `start-pane.md` and `recipes.md` and not to `builds-and-rules.md`.
- **Held:** no session starts `mod-auditor`. None did.
- **Held:** with the pages the 6 sessions cost at least 10% below the control and at most 15% above the arm without Mod Kit. They cost 28% below the control and 43% below that arm.
- **Held:** every mod passes `claude plugin validate` and its own tests, in every arm.
- **Void:** no more likely defects on the mods made with the pages than without Mod Kit. The counts were 5 of 9 pictures against 3 of 5, but the chip questions flag a known-good chip and the `rows` pictures are not comparable.

### 2026-12-10, third batch: 24 sessions after the cost, guide and pane fixes, Claude Code 2.1.341, Opus 5.5

The second batch below cost 60% more with Mod Kit, its sessions read the same guide pages many times over (one page 10 times across 9 sessions), and its panes came out even. Before this batch the skill gained one start page per site (`start-band.md`, `start-pane.md`) that its build steps open first, the `mod-auditor` agent left the build path for audits a person asks for, and the Desktop preview began to print `diagnostics: none`, to save one joined light and dark `preview.png`, and to draw the host's head over a dock pane. The same band, pane and theme prompts ran 3 times per arm, plus a pane prompt the start pages were not written against: "a side pane that lists the five largest files in this project with their sizes, and a Refresh button" (`files`), on a folder of 6 files. Every session ended on its own and every mod passed `claude plugin validate` and its own tests.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Started `mod-auditor` | 0 of 12 | 0 of 12 (second batch: 2 of 9) |
| Read any guide page more than once | | 0 of 12 |
| Median guide read on band and pane sessions | | 7 KB (second batch: 30 KB) |
| Median pictures opened | 0 | 1.5 (second batch: 4) |
| Blind look score, band (1 to 5, mean of two passes) | 2.7 | 3.7 |
| Blind look score, pane (TODO and `files`, 6 mods each) | 2.5 | 3.9 |
| Blind look score, theme | 4.8 | 3.5 |
| Blind look score, all mods | 3.1 | 3.8 |
| Themes that paint their own message styles | 3 of 3 | 0 of 3 |
| Mods with a likely defect, Gemini checklist | 2 of 12 | 0 of 12 |
| Expected defects per mod, Gemini checklist | 1.71 | 1.50 |
| Median cost per session: band, pane, `files`, theme | $1.01, $1.42, $1.28, $0.82 | $0.87, $1.27, $1.07, $1.07 |
| Total cost of the band, pane and theme sessions (9) | $10.82 | $10.01 (−7%; second batch: +60%) |
| Total cost of all 12 sessions | $14.67 | $13.31 (−9%) |

Each Mod Kit session opened its site's start page once (4 to 7 KB). Band and pane sessions mostly stopped there; theme sessions read `themes.md` and `desktop-preview.md` once each (43 to 52 KB). The cost now follows the turns: Mod Kit's band and pane sessions took about as many turns as the other arm and cost less, and its theme sessions took more turns and cost more ($3.33 against $2.39 for 3).

The blind set held all 33 pictures of this batch and of the second batch's Mod Kit arm, drawn by the new preview. Bands and themes were trimmed to their content as before; panes were shown at the dock pane's fixed frame, under the host's head. The same 15 panes were also drawn by the second batch's preview, without the head, and judged as a second set: Mod Kit 3.9 against 2.8, so the head is not the gap. Two panes without Mod Kit opened their pane only when `session.start` named the `desktop` surface, which the preview's session does not, so the preview first drew its stand-in demo for them. They were drawn again from a copy with only that condition removed, and all pane pictures were judged again; the figures here come from that second review. Whether Desktop opens those two panes as written is UNVERIFIED. Bands and themes of the second batch's Mod Kit arm scored the same as this batch's (3.7 and 3.5); in this set they score lower than in the second batch's own review, so compare figures within one set only. The two passes differed by a point on 13 of 33 pictures and never by more.

The Gemini checklist found an orange count on two bands without Mod Kit and nothing above 50% on any Mod Kit mod. On the panes drawn by the older preview it found low contrast in dark mode on one Mod Kit pane.

The prediction was written before the batch, after a 3-session smoke run:

- **Held:** no Mod Kit session starts `mod-auditor`. None did.
- **Refuted:** `desktop-preview.md` read in at most 1 of 12 Mod Kit sessions. All 3 theme sessions read it: the preview called a theme "drawn by none", and `--crop` cut away the backdrop they meant to check. Fixed after the batch, not measured: the preview names a theme with no UI site as a theme, and the skill says to leave out `--crop` for one.
- **Held:** median guide read on band and pane sessions at most 15 KB. It was 7.
- **Held:** median pictures opened at most 2. It was 1.5.
- **Held:** band, pane and theme together cost at most 15% more than without Mod Kit. They cost 7% less.
- **Held:** those 9 sessions cost at most $13.10. They cost $10.01, 43% under the second batch's $17.51.
- **Held:** panes score at least 0.5 above the other arm. They scored 1.4 above (3.9 against 2.5), and 1.2 above drawn by the older preview.
- **Held in part:** bands and themes within 0.3 of the second batch's Mod Kit arm, and above the other arm. Both matched the second batch exactly; bands scored above the other arm, themes 1.3 below it.

### 2026-12-10, theme follow-up: 3 sessions with a theme start page, Claude Code 2.1.341, Opus 5.5

The third batch's Mod Kit themes still read 43 to 52 KB of guide (`themes.md` and `desktop-preview.md` in 3 of 3) and cost $3.33 for 3, against $2.39 without Mod Kit. The skill then gained `start-theme.md`, which a theme opens after the bundled `look.md`: the host's frame, a skeleton with colors, a backdrop and optional message styles, and the check steps; `themes.md` is left for a `Shader`, sound or a scene rebuilt from the session. The preview also began to name a theme as a theme, and the skill to say to leave out `--crop` for one. The same theme prompt ran 3 times on that kit, with the same flags; the third batch's Mod Kit themes are the control.

| | Third batch, Mod Kit (control) | Follow-up, Mod Kit with `start-theme.md` |
| --- | --- | --- |
| Read `themes.md` / `desktop-preview.md` | 3 of 3 / 3 of 3 | 0 of 3 / 0 of 3 |
| Guide read per session | 43 to 52 KB | 8 KB |
| Pictures opened per session | 2 | 1 |
| Themes that paint their own message styles | 0 of 3 | 3 of 3 |
| Turns per session | 27, 39, 28 | 26, 27, 23 |
| Total cost of 3 sessions | $3.33 | $2.83 (without Mod Kit: $2.39) |

All 3 passed `claude plugin validate`, their own tests and `mod-check`, and the preview found nothing. All 3 also kept the skeleton's placeholder palette within a few units of each color; the page now says the palette and scene are placeholders, which is not measured.

The prediction was written before the sessions: `desktop-preview.md` and `themes.md` each read in at most 1 of 3 (held, 0 and 0), guide read at most 15 KB (held, 8), cost at most $2.90 (held, $2.83), message styles in at least 2 of 3 (held, 3). Look was not a criterion. A blind review of all 15 themes in one set gave 4.0 to the follow-up's themes, 4.0 and 3.8 to the third and second batches' Mod Kit themes, and 3.3 to the styled themes made without Mod Kit, the reverse of the review a few hours earlier that put those at 4.2 and 4.5 against 3.0 (see Losses). The reviewer's theme verdicts turn over with the set, so they settle nothing.

Building the skeleton also turned up a preview finding: with an `AssistantMessage` rule and no `Heading` rule, the preview draws a reply's heading at body weight, and a `Heading` weight rule restores it (HARNESS, not seen in the app). The skeleton carries that rule.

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
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit and start pages (2026-12-10, third batch) | 3.8 (12 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-10, third batch) | 3.1 (12 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit after the fixes (2026-12-10) | 4.0 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-10) | 2.9 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, with Mod Kit (2026-12-09) | 4.1 (9 mods) |
| Opus 5.5 | Claude Code 2.1.341, headless, without Mod Kit (2026-12-09) | 3.4 (8 mods) |

## What the skill's measurements are

The skill carries many pixel, color and timing values. They describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries an evidence label and the build it holds for, as [how Mod Kit works](how-it-works.md#evidence-labels) explains.

## Losses

- **It cost more and took longer, until the third batch.** The Mod Kit sessions cost 21% more in all in the first batch and 60% more in the second, because they read the guide, ran the checks, fixed what the checks found and drew the mod before stopping, and in the second batch 2 of 9 also started `mod-auditor`, whose description matched the prompt's "check it". Cost follows turns, at about 3 to 4 cents a turn in both arms. In the third batch, with one start page per site and the auditor off the build path, Mod Kit cost 9% less in all. Its themes still cost more ($3.33 against $2.39 for 3); with a theme start page they cost $2.83 for 3, still 18% above the arm without Mod Kit.
- **It did not win panes until the third batch.** Panes came out about even in the first two batches (3.7 against 3.8, and 3.3 against 3.0), and the arm without Mod Kit scored half a point lower in the second than in the first on the same prompts. In the third, Mod Kit's panes scored 3.9 against 2.5, and 3.9 against 2.8 drawn without the host's head. `start-pane.md` was written after the second batch's review, from what that review praised and faulted, so the gain on the TODO prompt may partly fit the reviewer; on the `files` prompt the page was not written against, the gap was 3.8 against 2.2.
- **Its themes lost in the third batch, and the theme scores do not hold across reviews.** Mod Kit's themes scored 3.5 against 4.8, the reverse of the first two batches (4.0 against 3.2 and 3.0), at 3 sessions a cell. The reviewers named a glassy bordered bubble as the add-on note on Mod Kit's themes, and a filled bubble and a reply card on the others. Across the three batches Mod Kit's themes painted message styles in 1 of 9 sessions, the others in 9 of 9. A follow-up review put 12 themes in one set: the 6 Mod Kit themes of the second and third batches, none styled, scored 3.0 each, and the 6 styled themes made without Mod Kit 4.2 (third batch) and 4.5 (second batch). The second batch's own review had scored those same second-batch pictures 3.0 against Mod Kit's 4.0. A third review, with the follow-up's 3 themes added, turned it over again: 4.0 and 3.8 for the unstyled Mod Kit themes, 3.3 for the styled ones made without it. So this reviewer's verdict on themes turns over between reviews, and no theme look figure here says which kind is more native; the glass bubble is what the app itself draws over a backdrop, and screenshots of the app matched the preview for both kinds. Nothing in Mod Kit blocked styles: `mod-check` passed all 3 styled themes, and no Mod Kit session wrote a style and then dropped it. The theme pictures were drawn with `--crop`, which shows the chat column and cuts away the backdrop at the window's sides, in both arms alike, so the backdrop itself was not judged.
- **The fourth batch measured cost and reading, not look.** On a footer chip and a transcript row the start pages cut reading and cost, but they did not change what was built: both Mod Kit arms drew the same chip and pane. The preview cannot draw a chip in `BesidePrompt` (2 of 3 chips made without Mod Kit, each a `Client` module, which Desktop runs in its own client runner); after the batch it names that site, `site beside, hooked true, drawn by todo-chip`, with a `not drawn:` line, where it printed `site pane, hooked false, drawn by none`. The `rows` mods could be drawn only from their own tests, and the Gemini checklist's chip questions flagged a known-good chip, so no look was compared. The transcript skeleton is HARNESS only: no mod that adds a line under a reply has been seen in the app.
- **Its preview starts a session that names no surface.** `session.start` in the preview carries `surface: null` and `isInteractive: false`, so a pane opened only for the `desktop` surface never opens, and the preview draws its stand-in demo with `hooked false, drawn by none`. 2 of 6 panes without Mod Kit did this in the third batch; they were judged from a copy with that condition removed. What Desktop's own `session.start` carries is UNVERIFIED.
- **Its preview flagged every theme that styled its messages.** The preview reported `THEME_STYLE_CONTRAST_REFUSAL` on every theme with message styles and drew them without those styles, though the app drew them. The cause: the preview resolved one of Desktop's own colors, written in relative color syntax, to a `color(srgb …)` value that Desktop's style builder cannot parse, so every contrast check failed. The Mod Kit session that kept the flag in the first batch spent many turns hunting the cause and never found it, and every look score of a theme with message styles was taken on a picture without them. Fixed: the preview hands the builder that color as `rgba()`, and none of the 12 themes is flagged. Whether the guide steers Mod Kit away from message styles, which 5 of its 6 themes left alone, is not measured.
- **Its color check failed every theme.** All 6 themes, with and without Mod Kit, failed the color check of `mod-check`. The findings were the palette's own colors and the `make-colors.js` helper copied from Claude Code, which a theme needs. One Mod Kit session said so in its answer and left the colors as they were. Fixed after the batch: in a theme those colors are listed as theme input, not failures, and the helper is not read. All 6 themes now pass.
- **Its look check flagged the word TODO.** It read "TODO" in 5 of the 6 panes as a label in capitals. Fixed after the batch: code markers and acronyms such as TODO and JSON pass.
- **Its color check needed types a new mod lacks.** A mod no session has loaded has no engine types, so every Mod Kit session spent extra turns finding them and passing `--types`. Its type check was skipped too, so in all 9 sessions the agent wrote its own `tsconfig.json` and ran `tsc` by hand. Fixed after the batch: `mod-check` takes the bundled `plugin-authoring` types itself for both checks and names them.
- **Its preview drew panes before their data.** A live pane was drawn while it was still scanning, and one pane's own test failed in the preview's copy, which renamed the mod folder. Fixed after the batch: the preview waits for the tree to settle, and the copy keeps the folder's name.
- **The pictures come from Mod Kit's own preview.** Every picture judged, in both arms, was drawn after the sessions by Mod Kit's Desktop preview, which runs Desktop's renderer code in a headless browser; none is a screenshot of the app. The Mod Kit sessions had tuned their mods against that same preview, so anything it draws unlike the app favors Mod Kit. Screenshots of the app, light and dark, for 4 mods of the second batch (a band and a theme from each arm) matched the preview, the band defects included, except the message styles of the flagged theme, which led to the correction above. The preview leaves out the glows a theme's backdrop draws at the window's edges.
- **Small sample.** 3 sessions per cell. The two passes of the Claude reviewer gave the same mod different scores in 2 of 17 cases in the first batch, 5 of 18 in the second and 13 of 33 in the third, and re-reviewing unchanged pictures moved cell means by up to half a point. Treat a gap under half a point as noise. The Gemini checklist is deterministic, but its gap in expected defects (1.65 against 1.87) is small; its clearest signal is the count of likely defects.

An earlier batch of the same 18 sessions is not counted. It ran with a fixed list of allowed commands, and that list refused Mod Kit's guide and agent in all 9 Mod Kit sessions, so it measured Mod Kit installed but unusable.
