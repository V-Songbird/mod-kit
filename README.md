<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit" width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit" width="900" />
  <p><strong>Ask Claude for a custom panel, bar or theme. Get one that looks like it was always part of Claude.</strong></p>
  <p>Claude Code only · <a href="#install"><strong>Install</strong></a> · <a href="#what-to-say">What to say</a> · <a href="#see-it-on-real-mods">See it on real mods</a> · <a href="#why-not-just-ask-claude">Why not just ask Claude?</a> · <a href="#does-it-work">Does it work?</a> · <a href="#learn-more">Learn more</a></p>
</div>

## What does it do?

Claude Code lets you add your own panels, status bars and themes to it. These are called **mods**. You can ask Claude to write one for you, but without help it guesses: buttons touch, text disappears in dark mode and panels spill out of their space.

Mod Kit gives Claude what it needs to stop guessing:

- **Claude's real colors, spacing and controls**, measured from the app itself, so your mod fits in light and dark mode.
- **A preview on your own computer** that draws your mod the way the Claude desktop app does, in light and dark, before you load it.
- **One command that checks everything** and tells you, in plain words, what to fix.

<p align="center"><img src="assets/preview-usage-ribbon.png" alt="Mod Kit preview of the usage-ribbon mod with sample data, light and dark: usage meters for the 7-day and 5-hour windows, a cache timer and an effort control." width="900"></p>
<p align="center"><img src="assets/preview-decision-guard.png" alt="Mod Kit preview of the decision-guard mod with sample data, light and dark: a band that says a decision will change billing, that it was answered in under 5 seconds, with the buttons Wait while you read and Continue." width="900"></p>

*Two real mods built with Mod Kit, drawn with sample data by Mod Kit's own preview, which uses the Claude desktop app's own styles, in light and dark mode.*

## Install

You need Claude Code 2.1.323 or later. For the checks and the optional preview, you also need [Node.js](https://nodejs.org) 22.4 or later; the preview also needs Microsoft Edge, Chrome or Chromium.

1. Open Claude Code.
2. Type these two lines, one at a time:

   ```text
   /plugin marketplace add V-Songbird/mod-kit
   /plugin install mod-kit@mod-kit
   ```

3. Start a new session.

To check that it worked, run `claude plugin list` in a terminal. The list names `mod-kit`. To get a new version, follow [Update](docs/knowledge/install.md#update).

## What to say

Just ask Claude, in your own words. Mod Kit steps in by itself.

- **"Make a status bar that shows my open pull requests."** Claude builds the mod with the app's real colors and spacing.
- **"Make `my-mod` match Claude in light and dark mode."** Claude restyles a panel, bar or theme you already have.
- **"Show me what `my-mod` looks like."** Claude draws it in light and dark mode on your computer; the drawing itself spends no tokens.
- **"Why do my mod's buttons touch?"** Claude finds the cause and fixes it.

Or check or preview a mod yourself:

```text
/mod-kit:check my-mod
/mod-kit:preview my-mod
```

`/mod-kit:check` runs five source checks in one call (`scripts/mod-check.mjs`) and explains each finding in plain words:

```text
my-mod	FAIL
  validate	pass	652 ms
  test	pass	243 ms
  colors	pass	56 ms
  look	fail (1)	6 ms
    hooks/register.tsx:10	rule 3	gap key="actions"	gap: Buttons side by side with no gap touch on Desktop	fix: Give the row Box columnGap="xs"
  types	pass	2500 ms
```

`/mod-kit:preview` draws the mod (or a `*.test.tsx` file) in Claude Desktop's light and dark modes on your computer and explains any layout or contrast diagnostic. Mod Kit has no settings.

## See it on real mods

Six mods in the [mod-works](https://github.com/V-Songbird/mod-works) catalog were built and checked with Mod Kit. Try any of them:

```text
/plugin marketplace add V-Songbird/mod-works
/plugin install git-pane@mod-works
```

| Mod | What you get |
| --- | --- |
| [`usage-ribbon`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) | A slim bar above the prompt: how much usage you have left, when it resets, and whether the cache is warm. |
| [`git-pane`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) | A side panel with your branch, your changes and the commit graph. |
| [`agents-pane`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) | A side panel that shows what each helper agent is doing, with a pixel-art crew and a replay. |
| [`loom`](https://github.com/V-Songbird/mod-works/tree/main/loom) | A theme that weaves a cloth behind the app while Claude works, with soft sound. |
| [`decision-guard`](https://github.com/V-Songbird/mod-works/tree/main/decision-guard) | Holds a too-fast "yes" to an important question and asks once more. |
| [`task-note-keeper`](https://github.com/V-Songbird/mod-works/tree/main/task-note-keeper) | Reminds Claude to update your task note after a long stretch of edits. No screen of its own. |

How each one was built, and the app quirks they uncovered: [Built with Mod Kit](docs/knowledge/examples.md).

## Why not just ask Claude?

You can. Claude Code ships a short guide to the mod API, and Claude can write a mod from it. Mod Kit adds what that guide does not have:

| | Claude alone | With Mod Kit |
| --- | --- | --- |
| Colors and spacing | Picked from general knowledge | Measured from the Claude app, light and dark |
| Known app quirks | Found one by one, on screen | 22 rules and a list of traps, each with its evidence |
| See the result | Load the mod and look | Local preview in light and dark; the drawing spends no tokens |
| Check the result | Run each tool by hand | One command, one report with file, line and fix |
| Review | Ask for one | A read-only 10-point audit agent |

<p align="center"><img src="assets/comparison.png" alt="Real Claude Desktop light and dark preview renders of a git-branch band: without Mod Kit on top with raw hex colors, nested border, touching buttons (0 px gap), low dark-mode contrast (1.48:1) and orange changed-files text (2.53:1) triggering 4 preview diagnostics; with Mod Kit on the bottom using ThemeKeys, native host row and 8 px button spacing with 0 diagnostics." width="860"></p>

*Real renders from Mod Kit's Desktop preview (light and dark) on the benchmark's git-branch band request: guessed raw styling, orange count and touching buttons (top) vs. Mod Kit's band recipe using ThemeKeys and measured spacing (bottom).*

**Already have a theme pack or a status line plugin?** Those are finished mods. Mod Kit is for making your own, with the app's measured colors, a light and dark preview and one command that checks a mod.

## Does it work?

We asked Claude for the same six mods with and without Mod Kit, from plain requests that never named Mod Kit (Mod Kit 0.7.0, Claude Code 2.1.341, Opus 5.5):

| Metric (Mod Kit 0.7.0) | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran `mod-check` and inspected its light & dark preview | 0 of 24 | 18 of 18 |
| Blind native-look score (1 to 5, 4 scored surfaces) | 2.9 (band 2.5 · panes 3.1 · theme 3.0) | 4.4 (band 5.0 · panes 4.3 · theme 4.0\*) |
| Likely visible defects (fixed 6-question checklist) | 3 of 16 | 0 of 12 |
| Session cost (3 sessions per request in each arm) | $14.67 (4 core) · $12.19 (chip + reply) | $11.40 (−22%) · $7.85 (−36%) |

**Why the denominators are 16 vs 12 (and 24 vs 18):** Mod Kit 0.7.0 ran 3 sessions per request across all 6 requests (18 total; 12 across the 4 visual surfaces scored for look and defects: band, two panes, theme). The "Without Mod Kit" column pools the 3 baseline sessions per request from 2026-12-10 with 1 fresh drift-check session per request from 2026-12-11 (4 × 6 = 24 sessions; 4 × 4 = 16 scored mods). Cost rows compare 3 sessions against 3.

\*Themes did not settle across runs (higher in 3 of 4 runs, lower in 1). The 3 likely defects were an orange count on three bands. It's a small sample, and the pictures come from Mod Kit's own preview (live app screenshots for 4 mods matched it). [Mod Kit benchmarks](docs/knowledge/benchmarks.md) has every number, the blind scoring rubric and the losses.

## Good to know

- **Measured on specific app builds.** A newer Claude Desktop can shift colors or spacing.
- **Real screenshots are the final word.** Look at Desktop light, Desktop dark and the terminal yourself.
- **The preview covers the Desktop panels and bars.** It does not draw the terminal, the outer window or system scaling.
- **The checks read code.** How it looks still needs the preview or a screenshot.

[Mod Kit limits](docs/knowledge/limits.md) lists every limit in full.

## Pair it with Foundry

Building more than mods? [Foundry](https://github.com/V-Songbird/foundry) is a free Claude Code plugin that keeps the agent honest while it codes: it blocks skipped tests and unapproved packages, trims noisy output, and checks the tests itself before a task counts as done.

```text
/plugin marketplace add V-Songbird/foundry
/plugin install foundry@foundry
```

## Learn more

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Built with Mod Kit](docs/knowledge/examples.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), a vulnerability as [SECURITY.md](SECURITY.md) says. To change Mod Kit, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
