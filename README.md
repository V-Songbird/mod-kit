<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit" width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit" width="900" />
  <p><strong>Ask Claude for a custom panel, bar or theme. Get one that belongs in the app.</strong></p>
  <p>Claude Code only · <a href="#install"><strong>Install</strong></a> · <a href="#what-to-say">What to say</a> · <a href="#see-it-on-real-mods">See it on real mods</a> · <a href="#why-not-just-ask-claude">Why not just ask Claude?</a> · <a href="#does-it-work">Does it work?</a> · <a href="#learn-more">Learn more</a></p>
</div>

## What does it do?

Claude Code lets you build your own panels, status bars and themes, called **mods**. Ask Claude to write one on its own and it has to guess how the app draws: buttons sit shoulder to shoulder with no gap, raw hex colors vanish in dark mode, and panels overflow their host frame.

Mod Kit gives Claude the real measurements and local checks to stop guessing:

- **Claude's actual colors, spacing and controls**, measured from Claude Desktop and the terminal, so your mod fits in light and dark mode.
- **A local Desktop preview** that renders your mod on your own computer in light and dark mode—using zero model tokens—before you load it.
- **One command that checks everything** (`validate`, `test`, theme colors, layout rules and `tsc`) and reports every fix in plain words.

<p align="center"><img src="assets/preview-usage-ribbon.png" alt="Mod Kit preview of the usage-ribbon mod with sample data, light and dark: usage meters for the 7-day and 5-hour windows, a cache timer and an effort control." width="900"></p>
<p align="center"><img src="assets/preview-agents-pane.png" alt="Mod Kit preview of the agents-pane side panel with sample data: Overview tab in light mode showing a pixel-art crew, progress bar and workflow group, and Graph tab in dark mode showing an interactive agent message graph and replay controls." width="900"></p>

*Two active mods built with Mod Kit—the `usage-ribbon` above-prompt band (top) and the `agents-pane` side panel (bottom)—rendered with sample data by Mod Kit's local Desktop preview in light and dark mode.*

## Install

You need Claude Code 2.1.323 or later. For the source checks and the optional preview, you also need [Node.js](https://nodejs.org) 22.4 or later. The preview renders with the Claude Desktop app installed on your machine (auto-discovered on Windows Microsoft Store installs and macOS `/Applications/Claude.app`; pass `--asar <path>` for other installs or Linux) plus Microsoft Edge, Chrome or Chromium.

1. Open Claude Code.
2. Run these two commands, one at a time:

   ```text
   /plugin marketplace add V-Songbird/mod-kit
   /plugin install mod-kit@mod-kit
   ```

3. Start a new session.

Run `claude plugin list` in a terminal to confirm `mod-kit` is installed. To update later or check optional tools like `tsc`, see [Install and update](docs/knowledge/install.md).

## What to say

Just ask Claude in your own words. Mod Kit steps in automatically—it adds no hooks and has no settings.

- **"Make a status bar that shows my open pull requests."** Claude builds the mod from the app's measured colors and spacing.
- **"Make `my-mod` match Claude in light and dark mode."** Claude restyles an existing panel, bar or theme.
- **"Show me what `my-mod` looks like."** Claude renders light and dark pictures locally; the render itself spends no tokens.
- **"Why do my mod's buttons touch?"** Claude finds the layout rule and fixes it.

Or run the checks and preview yourself:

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

`/mod-kit:preview` draws a mod folder—or a `*.test.tsx` file for multi-turn states—in Claude Desktop's light and dark modes on your machine and explains any layout or contrast diagnostic.

## See it on real mods

Five active mods in the [mod-works](https://github.com/V-Songbird/mod-works) catalog were built and checked with Mod Kit. Try any of them:

```text
/plugin marketplace add V-Songbird/mod-works
/plugin install git-pane@mod-works
```

| Mod | What you get |
| --- | --- |
| [`usage-ribbon`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) | A slim bar above the prompt: how much usage you have left, when it resets, whether the cache is warm, and an effort control. |
| [`git-pane`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) | A side panel with your branch, staged and unstaged changes, conflict guidance and the commit graph. |
| [`agents-pane`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) | A side panel showing each helper agent, workflow or child session, with a pixel-art crew and message replay. |
| [`loom`](https://github.com/V-Songbird/mod-works/tree/main/loom) | A theme that weaves a cloth behind the conversation as Claude works, with optional soft sound. |
| [`fossil-dig`](https://github.com/V-Songbird/mod-works/tree/main/fossil-dig) | A pixel-art night dune behind the conversation where typing uncovers prehistoric fossils, with a `/fossils` collection pane. |

How these mods—plus retired and archived ones that uncovered key app quirks—were built: [Built with Mod Kit](docs/knowledge/examples.md).

## Why not just ask Claude?

Claude Code ships a short guide to the mod API, so Claude can write a working mod without Mod Kit. Mod Kit fills in how the app actually draws:

| | Claude alone | With Mod Kit |
| --- | --- | --- |
| Colors and spacing | Picked from general knowledge | Measured from Claude Desktop and terminal, light and dark |
| Known app quirks | Found one by one, on screen | 22 review rules and a list of traps, each with its evidence |
| See the result | Load the mod in the app and look | Local preview in light and dark; rendering spends no tokens |
| Check the result | Run each CLI tool by hand | One command, one report with file, line and fix |
| Review | Ask for an ad-hoc pass | A read-only 10-point audit agent (`mod-auditor`) |

<p align="center"><img src="assets/comparison.png" alt="Real Claude Desktop light and dark preview renders of a git-branch band: without Mod Kit on top with raw hex colors, nested border, touching buttons (0 px gap), low dark-mode contrast (1.48:1) and orange changed-files text (2.53:1) triggering 4 preview diagnostics; with Mod Kit on the bottom using ThemeKeys, native host row and 8 px button spacing with 0 diagnostics." width="860"></p>

*Real renders from Mod Kit's Desktop preview (light and dark) on the benchmark's git-branch band request: guessed raw colors, orange count and touching buttons (top) vs. Mod Kit's band recipe using `ThemeKey` tokens and measured spacing (bottom).*

**Already have a theme pack or status-line plugin?** Those are finished mods. Mod Kit is the toolkit for building and checking your own.

## Does it work?

We asked Claude for the same six mods with and without Mod Kit, from plain requests that never named Mod Kit. Latest controlled benchmark: **Mod Kit 0.7.0**, Claude Code 2.1.341, Opus 5.5, 2026-12-10 to 2026-12-11 (not re-run since 0.8.0–0.9.0's check, preview and reference updates):

| Metric (Mod Kit 0.7.0) | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Ran `mod-check` and inspected its light & dark preview | 0 of 24 | 18 of 18 |
| Blind native-look score (1 to 5, 4 scored surfaces) | 2.9 (band 2.5 · panes 3.1 · theme 3.0) | 4.4 (band 5.0 · panes 4.3 · theme 4.0\*) |
| Likely visible defects (fixed 6-question checklist) | 3 of 16 | 0 of 12 |
| Session cost (3 sessions per request in each arm) | $14.67 (4 core) · $12.19 (chip + reply) | $11.40 (−22%) · $7.85 (−36%) |

\* Themes did not settle across runs (higher in 3 of 4 runs, lower in 1). The "With Mod Kit" arm ran 3 sessions per request (18 total; 12 across the 4 visual surfaces scored), while "Without Mod Kit" pools 3 baseline sessions from 2026-12-10 plus 1 fresh drift-check session per request from 2026-12-11 (24 total; 16 scored); cost rows compare 3 against 3. The 3 likely defects were an orange count on bands. It is a small sample, and the pictures come from Mod Kit's preview (live app screenshots for 4 mods matched it). Full methodology, blind rubric and losses live in [Mod Kit benchmarks](docs/knowledge/benchmarks.md).

## Good to know

- **Measured on specific app builds.** A newer Claude Desktop release can shift colors or spacing.
- **Real screenshots are the final word.** Check Desktop light, Desktop dark and the terminal yourself before shipping.
- **The preview covers Desktop panels, bars, themes and transcript rows.** It does not draw the terminal, outer app window, sound or display scaling.
- **The checks read source code.** Passing `mod-check` catches code and schema bugs, not how a mod looks.

Every limit in full: [Mod Kit limits](docs/knowledge/limits.md).

## Pair it with Foundry

Building more than mods? [Foundry](https://github.com/V-Songbird/foundry) is a free Claude Code plugin that keeps the agent honest while it codes: it blocks skipped tests and unapproved packages, trims noisy output, and checks the tests itself before a task counts as done.

```text
/plugin marketplace add V-Songbird/foundry
/plugin install foundry@foundry
```

## Learn more

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Built with Mod Kit](docs/knowledge/examples.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), or a security issue as [SECURITY.md](SECURITY.md) explains. To contribute, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
