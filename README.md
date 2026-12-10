<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit" width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit" width="900" />
  <h1>Mod Kit</h1>
  <p><strong>Ask Claude for a custom panel, bar or theme. Get one that looks like it was always part of Claude.</strong></p>
</div>

<p align="center"><strong>Available on</strong></p>
<table align="center">
  <tr>
    <td align="center"><a href="#install"><img src="assets/edition-claude.svg" alt="" width="80" height="80" /><br />Claude Code</a></td>
  </tr>
</table>
<p align="center">Mod Kit works in Claude Code only.</p>

<p align="center"><a href="#install"><strong>Install</strong></a> · <a href="#what-to-say">What to say</a> · <a href="#see-it-on-real-mods">See it on real mods</a> · <a href="#why-not-just-ask-claude">Why not just ask Claude?</a> · <a href="#learn-more">Learn more</a></p>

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

Or check a mod yourself:

```text
/mod-kit:check my-mod
```

It checks that the mod loads, passes its tests, uses theme colors, keeps the app's spacing and types, and lists each problem with the file, the line and the fix. Mod Kit has no settings.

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

<p align="center"><img src="assets/comparison.svg" alt="Guessed vs. Measured UI comparison: raw hex colors, touching buttons and broken dark-mode contrast on the left versus Mod Kit theme keys, 8px spacing, 28px controls and verified contrast on the right." width="760"></p>

*Illustration of the difference, not a measurement.*

**Already have a theme pack or a status line plugin?** Those are finished mods. Mod Kit is for making your own: none of the mod and theme plugins we checked gives Claude the app's measured colors, a light and dark preview, or one command that checks a mod.

## Does it work?

We asked Claude for the same mods again and again, half the time with Mod Kit and half without, and never told it Mod Kit was there. After each batch we fixed what it showed and ran it again; the third batch had 24 sessions, with a fourth mod the guide was not written against:

- **With Mod Kit, Claude checked its own work every time.** It ran the checks and looked at its own picture of the mod in light and dark in every session. Without Mod Kit it never did.
- **The mods looked more native, except themes.** In two blind reviews of the third batch, bands and panes made with Mod Kit scored about a point higher out of 5 (3.7 against 2.7, and 3.9 against 2.5). Themes went the other way this time (3.5 against 4.8), after Mod Kit's themes had scored higher in the first two batches; a second look showed the reviewer's verdict on themes turns over from one review to the next, so no theme figure here settles which looks more native.
- **Fewer visible defects.** A second, deterministic judge (Gemini) found a likely defect in 2 of 12 mods made without Mod Kit (an orange count on two bands), and in none made with it.
- **It no longer costs more.** The second batch cost 60% more with Mod Kit. With one short start page per kind of mod, the third cost 9% less; themes alone still cost more. A fourth batch, on a footer chip and a line under each reply, cost 43% less with Mod Kit than without it, and 28% less than with the kit before those two start pages.

It's a small sample: 3 tries of each mod per batch. The pictures were drawn by Mod Kit's own preview; screenshots of the app for 4 of the mods matched it, after one fix that the screenshots found and that corrected an earlier claim about themes. [Mod Kit benchmarks](docs/knowledge/benchmarks.md) has every number, the losses, and how it was run.

## Good to know

- **Measured on specific app builds.** A newer Claude Desktop can shift colors or spacing.
- **Real screenshots are the final word.** Look at Desktop light, Desktop dark and the terminal yourself.
- **The preview covers the Desktop panels and bars.** It does not draw the terminal, the outer window or system scaling.
- **The checks read code.** How it looks still needs the preview or a screenshot.

[Mod Kit limits](docs/knowledge/limits.md) lists every limit in full.

## Pair it with Foundry

Building more than mods? [Foundry](https://github.com/V-Songbird/foundry) is a free Claude Code plugin that keeps the agent honest while it codes: it blocks skipped tests and unapproved packages, trims noisy output, and checks the tests itself before a task counts as done. It took over from the retired Hush, Foreman, Razor, Anneal and Collet plugins.

```text
/plugin marketplace add V-Songbird/foundry
/plugin install foundry@foundry
```

## Learn more

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Built with Mod Kit](docs/knowledge/examples.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), a vulnerability as [SECURITY.md](SECURITY.md) says. To change Mod Kit, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
