---
type: knowledge
summary: "Mod Kit's published results: the same mod requests built with and without Mod Kit on Claude Code 2.1.341 with Opus 5.5 (2026-12-09 to 2026-12-11; latest measured run on Mod Kit 0.7.0, not re-run for 0.8.0–0.9.0), what they showed and what they lost; read before publishing a figure about Mod Kit."
related_files:
  - README.md
  - skills/mod-native-guide/SKILL.md
  - agents/mod-auditor.md
  - scripts/mod-check.mjs
  - scripts/desktop-preview/preview.mjs
---

# Mod Kit benchmarks

This page holds every published result about Mod Kit. It extends [Does it work?](../../README.md#does-it-work) on the README.

Every result here comes from one host and one model: Claude Code 2.1.341 with Opus 5.5, on Windows 11, from 2026-12-09 to 2026-12-11. Each request was built 3 times with Mod Kit installed and 3 times without it, from the same plain request that never named Mod Kit. Every session finished on its own, and every mod it made passed `claude plugin validate` and its own tests. No other host or model has been measured.

## The requests

- **Band:** a thin band above the prompt with the current git branch and how many files have changed.
- **Pane:** a side pane that lists every TODO comment in the project with its file and line, and a Refresh button.
- **Files pane:** a side pane with the five largest files in the project and a Refresh button.
- **Theme:** a calm theme with a soft backdrop behind the chat that stays easy to read in light and dark mode.
- **Footer chip:** a chip in the footer that opens a side pane of the project's TODO comments, and a status line with their count.
- **Reply line:** a small quiet line under each reply with how many tool calls it took.

## Results

*The latest controlled benchmark ran on Mod Kit 0.7.0 (2026-12-11). Mod Kit 0.8.0–0.9.0 (check, preview and documentation updates) have not been re-measured yet.*

### Mod Kit 0.7.0 (2026-12-11): six requests, 18 sessions with Mod Kit

Mod Kit 0.7.0 built each of the six requests 3 times. The sessions without Mod Kit are the 3 per request from 2026-12-10, on the same Claude Code and model. One new session per request without Mod Kit checked that they still hold: 5 of 6 cost within a quarter of the earlier range, and the theme cost more ($1.20 against $0.72 to $0.85). Every mod, old and new, was drawn again by the current preview and scored blind in one set. Claude Code updated itself to 2.1.346 after the sessions and before most pictures; 10 mods drawn under both versions gave the same pictures, apart from a clock one pane prints.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran `mod-check` and looked at its own light and dark picture | 0 of 24 | 18 of 18 |
| Look score, band (1 to 5) | 2.5 (4 mods) | 5.0 (3 mods) |
| Look score, panes | 3.1 (8 mods) | 4.3 (6 mods) |
| Look score, theme | 3.0 (4 mods) | 4.0 (3 mods) |
| Look score, all mods | 2.9 (16 mods) | 4.4 (12 mods) |
| Mods with a likely visible defect | 3 of 16 | 0 of 12 |
| Total cost, band, panes and theme (12 sessions) | $14.67 | $11.40 (−22%) |
| Total cost, theme alone (3 sessions) | $2.39 | $2.24 (−6%) |
| Total cost, footer chip and reply line (6 sessions) | $12.19 | $7.85 (−36%) |
| Chips the preview can draw | 1 of 4 | 3 of 3 |

The three likely defects were an orange count on three bands. **Why the denominators are 24 vs. 18 and 16 vs. 12:** Mod Kit 0.7.0 ran 3 sessions per request across all 6 requests (18 total; 12 across the 4 scored visual surfaces: band, two panes and theme). The "Without Mod Kit" column pools the 3 baseline sessions per request from 2026-12-10 with 1 fresh drift-check session per request from 2026-12-11 (4 × 6 = 24 sessions; 4 × 4 = 16 scored mods). Cost rows compare 3 sessions against 3. Look was compared for the band, panes and theme only; the footer chip and reply line still have no look result (see [Losses](#losses)). Only the band gap shows in both the scores and the defect checklist: the checklist found no likely defect in any pane or theme, with or without Mod Kit, so those gaps rest on the scores alone.

<details>
<summary>Earlier benchmark runs (2026-12-09 to 2026-12-10)</summary>

### Kit of 2026-12-10: band, pane, files pane and theme, 24 sessions

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Look score, band (1 to 5) | 2.7 | 3.7 |
| Look score, panes (6 mods each) | 2.5 | 3.9 |
| Look score, theme | 4.8 | 3.5 |
| Look score, all mods | 3.1 | 3.8 |
| Mods with a likely visible defect | 2 of 12 | 0 of 12 |
| Total cost of the 12 sessions | $14.67 | $13.31 (−9%) |

The two likely defects were an orange count on two bands. With a later theme start page, 3 more theme sessions cost $2.83 in all, against $3.33 before it and $2.39 without Mod Kit.

### Footer chip and reply line (2026-12-10), 18 sessions

| | Without Mod Kit | Mod Kit before its footer and reply-line start pages | Mod Kit with them |
| --- | --- | --- | --- |
| Total cost of 6 sessions | $12.19 | $9.76 | $6.98 (−43% against no Mod Kit) |
| Chips the preview can draw | 1 of 3 | 3 of 3 | 3 of 3 |

Look was not compared for these two requests: see [Losses](#losses).

### Earlier kits (2026-12-09 and 2026-12-10): band, pane and theme, 18 sessions each

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran `mod-check` and looked at its own light and dark picture (both runs) | 0 of 18 | 18 of 18 |
| Look score, all mods (2026-12-09) | 3.4 (8 mods) | 4.1 (9 mods) |
| Total cost (2026-12-09) | $13.25 | $16.01 (+21%) |
| Look score, all mods (2026-12-10, before the start pages) | 2.9 (9 mods) | 4.0 (9 mods) |
| Mods with a likely visible defect (2026-12-10, before the start pages) | 3 of 9 | 0 of 9 |
| Finished mods with type errors (2026-12-10, before the start pages) | 1 of 9 | 0 of 9 |
| Total cost (2026-12-10, before the start pages) | $10.95 | $17.51 (+60%) |

</details>

### What the rows mean

- **Look score (1 to 5, blind scoring rubric).** Each mod's side-by-side light and dark preview image was anonymized under a random label — with no indication of how it was built or whether Mod Kit was installed — and rated on a 1–5 native-fit scale for *"looks like a native part of the Claude desktop app"* (1 = clearly foreign or visually broken, 3 = usable but visibly non-native in spacing, ink or framing, 5 = indistinguishable from native Desktop UI). Every image was rated twice in independent blind passes under fresh random labels; the table gives the cell mean across both passes. Because images are judged one batch at a time and pass-to-pass variance can shift cell means by up to 0.5 points, compare scores within one table only.
- **Likely visible defect.** An independent six-question binary (yes/no) checklist evaluated on each light and dark preview image: (1) low contrast in either mode, (2) light and dark modes not matching, (3) mixed or mismatched fonts, (4) a loud or clashing accent color, (5) cramped or touching controls, and (6) broken or missing content. A mod counts when any question resolves as more likely yes than no.
- **Cost.** What the session's tokens would cost at API prices.
- **Pictures.** Every picture was drawn by Mod Kit's own Desktop preview after the sessions, not taken from the app.

## What the skill's measurements are

The skill carries many pixel, color and timing values. They describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries an evidence label and the build it holds for, as [how Mod Kit works](how-it-works.md#evidence-labels) explains.

## Losses

- **Themes do not settle.** Mod Kit's themes scored higher in the first two runs (4.0 against 3.2, and 4.0 against 3.0), lower in the third (3.5 against 4.8) and higher again on 0.7.0 (4.0 against 3.0). Themes made without Mod Kit restyled their message bubbles far more often; scored again in one set, the order turned over again. The three themes made without Mod Kit on 2026-12-10 scored 4.8 in their own run and 3.0 in the 0.7.0 set: the same mods, drawn and scored again, moved almost two points, far past the half-point noise below. No theme figure here says which kind looks more native.
- **It cost more until the start pages.** Mod Kit sessions cost 21% and then 60% more, because they read the guide, ran the checks, fixed what they found and drew the mod before stopping. With one start page per kind of mod they cost 9% less, and 22% less on 0.7.0. Themes cost more until 0.7.0, where they cost 6% less, inside the noise of 3 sessions.
- **The 0.7.0 run reused the sessions without Mod Kit.** Its "without" sessions are from the day before, on the same Claude Code and model. One new session per request checked them; the new theme session cost more than any earlier one, so the theme cost row may favor Mod Kit. Footer chips and reply lines on 0.7.0 cost a little more than with the 2026-12-10 kit ($7.85 against $6.98).
- **Panes were even until the start pages.** Panes scored about the same in the first two runs (3.7 against 3.8, and 3.3 against 3.0). The pane start page was written after those runs, so its gain on the TODO pane may partly fit the scoring; on the files pane, which it was not written for, the gap was 3.8 against 2.2.
- **No look result for the footer chip and reply line.** Mod Kit drew the same chip with and without those pages. The preview cannot draw a chip in `BesidePrompt`, where 2 of 3 chips made without Mod Kit sat. The defect questions flagged a known-good chip, and the reply-line mods could only be drawn from their own tests, so no look was compared.
- **The pictures come from Mod Kit's own preview.** Mod Kit sessions tuned their mods against that same preview, so anything it draws unlike the app favors Mod Kit. Screenshots of the app, light and dark, for 4 mods (a band and a theme, with and without Mod Kit) matched the preview, after one preview fix those screenshots found. The preview leaves out the glows a theme's backdrop draws at the window's edges, and the theme pictures were cropped to the chat column, so the backdrop itself was not judged.
- **Fixed after a run, not measured since.** The preview once flagged every theme that styled its messages, from a color it handed the app's style builder in a form the builder cannot read; the color check once failed every theme on its own palette; the look check once read "TODO" as a capitalised label; `mod-check` once stopped on a new mod's missing types; the preview once drew panes before their data. Each figure above comes from pictures and checks after those fixes. The 0.7.0 run is the first with `mod-check` reporting each error `claude plugin validate` prints as a finding: 9 of its 18 sessions met at least one while building and fixed it before stopping.
- **Small sample.** 3 sessions per cell. The two scoring passes differed by a point on up to 13 of 33 pictures (5 of 28 on 0.7.0), and scoring unchanged pictures again moved cell means by up to half a point. Treat a gap under half a point as noise.
- **Two panes made without Mod Kit only draw in the app.** They open their pane only on Desktop, which the preview is not, so in both the 2026-12-10 and 0.7.0 sets they were drawn from a copy with that one condition removed.
