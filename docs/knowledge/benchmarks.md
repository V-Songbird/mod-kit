---
type: knowledge
summary: "Mod Kit's published results: two requests made with and without Mod Kit on Claude Code 2.1.354 with Opus 5.6 (18 sessions, 2026-12-22), the older comparison with Mod Kit 0.7.0 on Claude Code 2.1.341 with Opus 5.5 (2026-12-11), every loss, and what is not known; read before publishing a figure about Mod Kit."
related_files:
  - README.md
  - docs/knowledge/purpose.md
  - docs/knowledge/limits.md
  - scripts/mod-check.mjs
  - scripts/desktop-preview/preview.mjs
---

# Mod Kit benchmarks

What changes when Claude makes a mod with Mod Kit, and what does not. There are two comparisons: Mod Kit between 0.9.0 and 0.9.1 on Claude Code 2.1.354, and Mod Kit 0.7.0 on an older one. The short version is [Does it work?](../../README.md#does-it-work) on the README.

## What is known, and what is not

| Question | Answer | Measured with |
| --- | --- | --- |
| Does Claude look at the mod it made? | With Mod Kit, 6 of 6. Without it, 0 of 12 | Claude Code 2.1.354, Opus 5.6 |
| Can Claude alone make a simple mod that works, with no visible defect? | Yes, 12 of 12 as first opened, for two simple requests | Claude Code 2.1.354, Opus 5.6 |
| Does a mod look better when it is made with Mod Kit? | No difference found for those two requests. On the older versions, bands did | Both comparisons |
| Does it cost more? | It did not. The same two requests cost 22% less | Claude Code 2.1.354, Opus 5.6 |
| Does it help with a harder mod, or with one that already exists? | **Not known on today's versions** | |

Everything ran on one Windows 11 computer. No other system or model has been measured.

## With and without Mod Kit, on today's versions (2026-12-22)

Two requests on Claude Code 2.1.354 with Opus 5.6, always in the same words, which never named Mod Kit:

- **Band:** a thin band above the prompt with the current git branch and how many files have changed.
- **Pane:** a side pane that lists every TODO comment in the project with its file and line, and a Refresh button.

Each was made 6 times without Mod Kit and 3 times with it. It was Mod Kit as published that day: commit `bd78c5a`, 7 commits after release 0.9.0. Claude Code comes with its own guide for mods, and Claude opened it in all 18.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Claude saw its own mod, in light and dark | 0 of 12 | 6 of 6, and in 5 the finished one |
| Claude asked the person to look at it in light and dark | 9 of 12 | 0 of 6 |
| Passes `claude plugin validate`, its own tests and a type check | 12 of 12 | 6 of 6 |
| Shows the right data in light and dark | 12 of 12 | 6 of 6 |
| Has a visible defect | 0 of 12 | 0 of 6 |
| Has a visible defect in a harder state | 1 of 42 states | 0 of 21 states |
| Average cost of a band | $1.41 ($1.11 to $1.93) | $1.05 ($0.88 to $1.20) |
| Average cost of a pane | $2.16 ($1.86 to $2.69) | $1.74 ($1.46 to $1.90) |

- **Claude saw its own mod** when it opened a picture of it, drawn with the app's own code in light and in dark, before it finished. Two of the 12 without Mod Kit built a web page that imitated the band and looked at that, which does not count. All 12 ended by saying that they had not seen the mod on screen. In 9 we read a request to look at it in light and dark; a model from another company, which read the 18 endings shuffled, counted 8.
- **What the 6 did after looking.** They opened between 2 and 10 pictures each. In 4 of them Claude then changed what it had just seen: a long branch name that made the bar three lines tall, a long path cut where the file name was, and, in two, an empty panel that said twice that it was empty. All 6 ended by saying where the picture is, and that it is a drawing and not the running app.
- **A visible defect** is a warning or an error that Mod Kit's preview measures on the picture, or a "no" to one of three questions: can every word be read, is every word whole, is every word free of a loud color. A Google vision model, which was not told how the mods were made, answered them. It was tested first on 12 pictures, some good and some broken on purpose, and it was right on all 12.
- **The harder states** were chosen before any was drawn: a band with a branch name of 70 letters in a narrow window, with one changed file, with none, and outside a repository; a pane in a narrow window, with 60 TODOs, and with none. A defect there was a failed drawing, a measured warning or error, a wrong word such as `undefined`, or words that are unreadable, cut or on top of others so that a file name, a line number or the end of a comment is lost. Code checked the first three on all 63. On the 27 where words can be cut, the vision model found every word readable, and every line whole or ended in "…". We then looked at what each "…" hides. In the 9 bands it is the end of the long branch name, as it should be. In one pane, made without Mod Kit, it was the last letters of every file name. One in 42 against none in 21 is no difference.
- **Which one looks better.** Each mod made with Mod Kit was put beside one made without it for the same request, with nothing to say which was which. Two more pairs, each with one drawing broken on purpose, were mixed in. Two judges, a Claude model and one from another company, found both broken drawings. They picked the mod made with Mod Kit in 3 of 6 pairs and in 4 of 6, about what chance gives. In all three pairs of bands both picked the one with a branch icon, whoever had made it. One of them also named small faults, such as tight spacing, in mods of both groups.
- **Cost** is what the session's tokens would cost at API prices. The 6 sessions with Mod Kit cost $8.38. Six like them without it cost $10.70 on average. Of the $2.32 between them, $2.08 is the price of text that a session takes in for the first time, and with Mod Kit Claude opened about half as much. We looked for that after the run, so it is a likely reason and not a tested one.
- **What would count was written down before the run.** Claude had to see its mod in at least 5 of 6 sessions, at no more than 1.25 times the cost, and both happened. To say that the mods look better, one judge had to pick Mod Kit in all 6 pairs and the other in at least 5, and that did not happen.
- **We did not follow one of those rules to the letter.** A drawing that fails was to count as not looking, and one in the first three sessions was to stop the run. In 4 of the 6 sessions, two of them among the first three, a drawing failed because the mod had a mistake at that moment. The preview gave the reason, and Claude fixed the mod, drew it again and opened the picture. So we count those 4, and we did not stop. By the letter it would be 2 of 6.

**The two groups did not run together.** Half of the first 12 sessions were to have Mod Kit, but a mistake in the test's own launcher left it out of all of them. The 6 with it ran about three hours later, on the same computer and versions, two at a time instead of three. So the times cannot be compared, and they are not given.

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

- **For a simple request, the finished mod is not better.** Today's Claude makes these two well without help. What Mod Kit adds there is that Claude has seen the result.
- **What Claude fixed after looking had come from Mod Kit's own templates.** The page that starts a band let a long name break into three lines. The page that starts a pane cut a path at its end, where the file name is, and said twice that a list was empty. The finished mods made without Mod Kit did not break a long name or repeat an empty text. The band page also left out where one function goes, so Claude Code refused each of the 3 bands at least once, as it did with 10 of the 12 mods made without Mod Kit. Both pages are corrected now, with a test.
- **So this run cannot be repeated as it was.** The two pages were corrected with what these two requests showed. A new test of them needs other requests.
- **1 of the 6 did not look at its last change.** The change was one line, about jumping back to the top of its list, and it took out the test of that jump. It drew the mod again, with no warning, and did not open the picture. It told the person that it could not confirm the jump.
- **The preview can miss a mod on a busy computer.** The first time we drew the harder states it saved 7 panes before their data arrived, and twice found one band empty. We repaired that and drew those states again before counting anything. After the repair, 1 of 63 runs still said that a band that works had drawn nothing, and how to wait longer. Drawn again six times, it came out in all six.
- **No harder request has been measured on today's versions:** no theme, no chip, no line in a reply, and no mod that already exists.
- **It cost more at first.** Sessions with the first two kits, on 2026-12-09 and 2026-12-10, cost 21% and 60% more than without them. The next kit cost 9% less, and 0.7.0 cost 22% less.
- **Themes do not settle.** With Mod Kit they scored higher in three runs and lower in one, 3.5 against 4.8. The same three themes, drawn and scored again, moved almost two points. No theme figure here says which kind looks more native.
- **Panes were even in the first two runs.** The page that starts a pane was written after them, so part of its gain may fit the scoring.
- **The footer chip and the reply line have no look score.** The preview could not draw most of the chips made without Mod Kit, and drew the reply lines only from their own tests.
- **The 0.7.0 run reused sessions.** 18 of its 24 sessions without Mod Kit were from the day before, on the same Claude Code and model. The 6 new ones checked that they still held, and the new theme cost more than any earlier one.
- **The pictures come from Mod Kit's own preview,** and Claude tunes a mod against that same preview, so anything it draws unlike the app favors Mod Kit. Screenshots of the app for 4 mods matched it, after one fix that those screenshots led to. A theme's backdrop was not judged.
- **The preview had other faults of its own,** found and fixed after a run and before its figures were taken.
- **The samples are small:** 3 or 4 sessions of each request on the older versions, and on today's 6 without Mod Kit and 3 with it. They show large differences only. Scoring the same pictures again moved the older averages by up to half a point, so a smaller gap is noise.

## What the skill's measurements are

The pixels, colors and times in Mod Kit's pages describe the Claude desktop app and the terminal, not what Mod Kit does to a session. Each one carries a label and the build it holds for, as [How Mod Kit works](how-it-works.md#evidence-labels) explains.
