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

<p align="center"><a href="#install"><strong>Install</strong></a> · <a href="#how-to-use-it">How to use it</a> · <a href="#does-it-work">Does it work?</a> · <a href="#learn-more">Learn more</a></p>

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

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), a vulnerability as [SECURITY.md](SECURITY.md) says. To change Mod Kit, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
