<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit" width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit" width="900" />
  <h1>Mod Kit</h1>
  <p><strong>Measured UI for Claude Code mods — real tokens, local light &amp; dark preview, and a 10-point source check.</strong></p>
</div>

<p align="center"><strong>Available on</strong></p>
<table align="center">
  <tr>
    <td align="center"><a href="#install"><img src="assets/edition-claude.svg" alt="" width="80" height="80" /><br />Claude Code</a></td>
  </tr>
</table>
<p align="center">Mod Kit works in Claude Code only.</p>

<p align="center"><a href="#install"><strong>Install</strong></a> · <a href="#how-to-use-it">How to use it</a> · <a href="#built-with-mod-kit">Built with Mod Kit</a> · <a href="#does-it-work">Does it work?</a> · <a href="#learn-more">Learn more</a></p>

## What does it do?

Ask an AI assistant to build a custom Claude Code panel, status bar or theme (a mod) and it guesses raw colors and spacing. Buttons touch, text vanishes when switching to dark mode, and panels overflow their slot.

Telling a prompt to "match Claude" rarely works because the assistant cannot see how Desktop draws. Mod Kit gives it Claude's measured theme colors, spacing steps and ready UI recipes for both Desktop and terminal.

It renders a local Desktop preview in light and dark mode with zero leftover temp folders. Then it runs a 10-point read-only check before you load the mod.

<p align="center"><img src="assets/comparison.svg" alt="Guessed vs. Measured UI comparison: raw hex colors, touching buttons and broken dark-mode contrast on the left versus Mod Kit theme keys, 8px spacing, 28px controls and verified contrast on the right." width="760"></p>

*Illustrative comparison — final look is always confirmed with real app screenshots.*

<p align="center"><img src="assets/demo.svg" alt="Side-by-side Claude Desktop Light Mode and Dark Mode preview of a custom PR status bar built with Mod Kit, using real measured Claude tokens and spacing." width="760"></p>

## Install

You need Claude Code 2.1.323 or later. For the optional local Desktop preview, you also need [Node.js](https://nodejs.org) 22.4 or later and a Chromium browser.

1. Open Claude Code.
2. Type these two lines, one at a time:

   ```text
   /plugin marketplace add V-Songbird/mod-kit
   /plugin install mod-kit@mod-kit
   ```

3. Start a new session.

To check that it worked, run `claude plugin list` in a terminal. The list names `mod-kit`. To get a new version, follow [Update](docs/knowledge/install.md#update).

## How to use it

- **"Make a status bar for open pull requests"** builds a mod using Claude's real theme keys and spacing.
- **"Make `my-mod` match Claude on desktop and terminal"** restyles an existing panel, bar or theme.
- **"Review the mod in `my-mod/`"** runs a read-only 10-point source check and lists what needs screenshots.
- **"Why do my mod's buttons touch?"** diagnoses spacing, contrast or slot-size traps.

Mod Kit has no settings.

## Built with Mod Kit

Real Claude Code mods built with Mod Kit cover every mod surface — bands above the prompt, side panes, transcript folding, a GPU-shader backdrop theme with procedural sound, a safety guard and a zero-UI hook mod. You can install and try the six active mods directly from the [mod-works](https://github.com/V-Songbird/mod-works) marketplace, and inspect the two archived Foundry 1.x mods in [`hush`](https://github.com/V-Songbird/hush) and [`foreman`](https://github.com/V-Songbird/foreman):

```text
/plugin marketplace add V-Songbird/mod-works
/plugin install git-pane@mod-works
```

*(Or in one step on Claude Code 2.1.275+: `/plugin install loom --marketplace V-Songbird/mod-works`.)*

<p align="center"><img src="assets/showcase.svg" alt="Overview of six real Claude Code mod archetypes built with Mod Kit: usage-ribbon AbovePrompt band, git-pane side pane with SVG commit lanes, loom generative GPU shader backdrop theme, hush Desktop transcript progress compactor, foreman live roadmap side pane, and agents-pane pixel crew with decision-guard safety band." width="760"></p>

*Illustrative overview of real mods built with Mod Kit — final look is always confirmed with real app screenshots.*

| Mod | Site | What it builds | Source |
| --- | --- | --- | --- |
| [`usage-ribbon`](docs/knowledge/examples.md#usage-ribbon-above-prompt-telemetry-band) | `AbovePrompt` band | Live plan usage meters, prompt-cache timer, auto-compact switch, manual `⇊` compact button and a 5-segment effort pill. | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) |
| [`decision-guard`](docs/knowledge/examples.md#decision-guard-event-driven-safety-band) | `AbovePrompt` band | Invisible until a fast (`<5s`) click approves a high-stakes action in Desktop's next-step box; asks Haiku and holds the reply. | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/decision-guard) |
| [`git-pane`](docs/knowledge/examples.md#git-pane-interactive-git-side-pane-and-commit-graph) | `Pane` + footer chip | Branch status, Stage/Unstage lists, conflict guidance, branch folders, an SVG commit-lane graph, Haiku Commit and safe `prompt.fill` actions. | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) |
| [`agents-pane`](docs/knowledge/examples.md#agents-pane-multi-tab-agent-observability-pane-with-replay) | `Pane` + footer chip | Four-tab monitor for subagents, workflows and child sessions, with message replay and an accessible pixel-art crew. | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) |
| [`loom` (*Telar*)](docs/knowledge/examples.md#loom-telar-generative-backdrop-theme-gpu-shader-and-sound) | `$.theme.set` + `Shader` + `sound` | Generative backstrap loom woven live behind Desktop with OKLCH-tinted app colors, GPU cloth physics, pentatonic audio and a terminal status line. | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/loom) |
| [`hush`](docs/knowledge/examples.md#hush-foundry-1x-desktop-transcript-progress-compactor) *(Foundry 1.x)* | `AssistantMessage` | Folds intermediate progress chatter into expandable `Show N progress messages` rows with tool-error counts while keeping final replies visible. | [`hush`](https://github.com/V-Songbird/hush) *(archived)* |
| [`foreman`](docs/knowledge/examples.md#foreman-foundry-1x-live-roadmap-side-pane) *(Foundry 1.x)* | `Pane` + footer chip | Live read-only `ROADMAP.jsonl` board with four collapsible status sections, search, task detail cards and safe prompt routing. | [`foreman`](https://github.com/V-Songbird/foreman) *(archived)* |
| [`task-note-keeper`](docs/knowledge/examples.md#task-note-keeper-headless-behavioral-mod) | Hooks only (no UI) | Counts edits in repos with `docs/tasks/` and injects one hidden checkpoint reminder after 15 edits without updating the task note. | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/task-note-keeper) |

Read every walkthrough — and the real renderer traps these mods uncovered — in [Built with Mod Kit: case studies](docs/knowledge/examples.md).

## Does it work?

Not measured yet. No controlled session batch has compared mods built with Mod Kit against mods built without it.

The pixel and color figures inside Mod Kit are measurements of Claude's own screens, not benchmark scores of Mod Kit. [Mod Kit benchmarks](docs/knowledge/benchmarks.md) explains the difference.

## Good to know

- **Measured on specific app builds.** Newer Claude Desktop releases can shift colors or spacing.
- **Real screenshots are the final word.** Always check Desktop light, Desktop dark and terminal screens yourself.
- **The local preview covers Desktop inner slots only.** It does not draw the terminal, outer window frame or OS scaling.
- **Source checks read code only.** Visual confirmation still requires screenshots.

[Mod Kit limits](docs/knowledge/limits.md) lists every limit in full.

## Learn more

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Built with Mod Kit](docs/knowledge/examples.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), a vulnerability as [SECURITY.md](SECURITY.md) says. To change Mod Kit, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
