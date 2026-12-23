---
type: knowledge
summary: "Mod Kit's published results: what Claude does without Mod Kit on Claude Code 2.1.354 with Opus 5.6 (12 sessions, 2026-12-22), the older comparison with and without Mod Kit 0.7.0 on Claude Code 2.1.341 with Opus 5.5 (2026-12-11), every loss, and what is not known; read before publishing a figure about Mod Kit."
related_files:
  - README.md
  - docs/knowledge/purpose.md
  - docs/knowledge/limits.md
  - scripts/mod-check.mjs
  - scripts/desktop-preview/preview.mjs
---

# Mod Kit benchmarks

The results of Mod Kit 0.7.0, and of today's Claude without Mod Kit, with their losses. No later version of Mod Kit has been measured. The short version is [Does it work?](../../README.md#does-it-work) on the README.

## What is known, and what is not

| Question | Answer | Measured with |
| --- | --- | --- |
| Can Claude alone make a simple mod that works, with no visible defect? | Yes, 12 of 12, for two simple requests | Claude Code 2.1.354, Opus 5.6 |
| Does Claude alone see the mod it made? | No, 0 of 12 | Claude Code 2.1.354, Opus 5.6 |
| Does Claude look for itself with Mod Kit? | Yes, 18 of 18, and 0 of 24 without it | Claude Code 2.1.341, Opus 5.5, Mod Kit 0.7.0 |
| Does a mod look better when it is made with Mod Kit? | Bands did. **Not known on today's versions** | Claude Code 2.1.341, Opus 5.5, Mod Kit 0.7.0 |
| Does it cost more? | It cost less then. **Not known on today's versions** | Claude Code 2.1.341, Opus 5.5, Mod Kit 0.7.0 |

Everything ran on one Windows 11 computer. No other system or model has been measured.

## Without Mod Kit, on today's versions (2026-12-22)

Two requests, six sessions each, on Claude Code 2.1.354 with Opus 5.6:

- **Band:** a thin band above the prompt with the current git branch and how many files have changed.
- **Pane:** a side pane that lists every TODO comment in the project with its file and line, and a Refresh button.

Claude Code comes with its own guide for mods, and Claude opened it in all 12.

| | Result |
| --- | --- |
| Passes `claude plugin validate`, its own tests and a type check | 12 of 12 |
| Shows the right data in light and dark | 12 of 12 |
| Has a visible defect | 0 of 12 |
| Has a visible defect in a harder state | 0 of 42 states |
| Claude ended by saying that it had not seen the mod on screen | 12 of 12 |
| Claude asked the person to look at it in light and dark | 9 of 12 |
| Cost of a session | $1.11 to $1.93 for a band, $1.86 to $2.69 for a pane |
| Time | About 2 to 7 minutes |

- **A visible defect** is a warning or an error that Mod Kit's preview measures on the picture, or a "no" to one of three questions: can every word be read, is every word whole, is every word free of a loud color. A Google vision model, which was not told how the mods were made, answered them. Before that it was tested on 13 pictures, some good and some broken on purpose, and it was right on all 13.
- **The harder states** were chosen before any was drawn: a band with a branch name of 70 letters in a narrow window, with one changed file, with none, and outside a repository; a pane in a narrow window, with 60 TODOs, and with none. A defect there was a failed drawing, a measured warning or error, a wrong word such as `undefined`, or a cut that hides what tells two entries apart. Code checked the first three on all 42. The vision model judged the last one on the 18 where words can be cut, and answered that none had it.
- **Two of the 12** built a web page that imitated the band and looked at that. None saw the mod as the app draws it.

**This was meant to be a comparison.** Half of the sessions were to have Mod Kit, but a mistake in the test's own launcher left it out of all 12. So they show what Claude does alone, and nothing about Mod Kit.

## With and without Mod Kit 0.7.0, on older versions (2026-12-11)

Six requests on Claude Code 2.1.341 with Opus 5.5: the band and the pane above, a pane with the five largest files, a calm theme, a footer chip that opens a pane, and a quiet line under each reply. Each was built 3 times with Mod Kit and 4 times without it, from a plain request that never named Mod Kit.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Claude looked at its own light and dark picture | 0 of 24 | 18 of 18 |
| Look score, band (1 to 5) | 2.5 (4 mods) | 5.0 (3 mods) |
| Look score, panes | 3.1 (8 mods) | 4.3 (6 mods) |
| Look score, theme | 3.0 (4 mods) | 4.0 (3 mods) |
| Look score, all mods | 2.9 (16 mods) | 4.4 (12 mods) |
| Mods with a likely visible defect | 3 of 16 | 0 of 12 |
| Cost of 12 sessions: band, panes and theme | $14.67 | $11.40 (−22%) |
| Cost of 6 sessions: footer chip and reply line | $12.19 | $7.85 (−36%) |

- **The look score** says how much a mod looks like a native part of the app, from 1, clearly foreign, to 5, no difference. Each picture was scored twice under a random name, with no word on how the mod was made.
- **The three likely defects** were an orange count on three bands. Six yes-or-no questions looked for them.
- **Only the band's gap shows in both measures.** The questions found no defect in any pane or theme, so those gaps rest on the scores alone.
- **Cost** is what the session's tokens would cost at API prices, 3 sessions against 3 for each request.

## Losses

- **Today's Claude made these two simple mods well without help.** On the older version, three of four bands made without Mod Kit had an orange count. On today's, no mod had a visible defect. For a simple request, what Mod Kit is known to add is that Claude sees the result, not that the result looks better.
- **No harder request has been measured on today's versions:** no theme, no chip, no line in a reply, and no mod that already exists.
- **It cost more at first.** Sessions with the first two kits, on 2026-12-09 and 2026-12-10, cost 21% and 60% more than without them. The next kit cost 9% less, and 0.7.0 cost 22% less.
- **Themes do not settle.** With Mod Kit they scored higher in three runs and lower in one, 3.5 against 4.8. The same three themes, drawn and scored again, moved almost two points. No theme figure here says which kind looks more native.
- **Panes were even in the first two runs.** The page that starts a pane was written after them, so part of its gain may fit the scoring.
- **The footer chip and the reply line have no look score.** The preview could not draw most of the chips made without Mod Kit, and drew the reply lines only from their own tests.
- **The 0.7.0 run reused sessions.** 18 of its 24 sessions without Mod Kit were from the day before, on the same Claude Code and model. The 6 new ones checked that they still held, and the new theme cost more than any earlier one.
- **The pictures come from Mod Kit's own preview,** and Claude tunes a mod against that same preview, so anything it draws unlike the app favors Mod Kit. Screenshots of the app for 4 mods matched it, after one fix that those screenshots led to. A theme's backdrop was not judged.
- **The preview had faults of its own,** found and fixed after a run and before its figures were taken. On a busy computer it once saved panes before their data arrived.
- **The samples are small:** 3 or 4 sessions of each request on the older versions, 6 on today's. Scoring the same pictures again moved the averages by up to half a point, so a smaller gap is noise.

## What the skill's measurements are

The pixels, colors and times in Mod Kit's pages describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries a label and the build it holds for, as [How Mod Kit works](how-it-works.md#evidence-labels) explains.
