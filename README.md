<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit" width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit" width="900" />
  <h1>Mod Kit</h1>
  <p><strong>Custom Claude Code panels, bars and themes that match Claude's real look.</strong></p>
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

Mod Kit is an add-on for Claude Code, the AI assistant that writes code for you. Custom panels, bars and themes (mods) often crowd buttons or clash in dark mode.

Asking to "match Claude" rarely works. Mod Kit guides the assistant with Claude's real colors and spacing, light and dark, on desktop and terminal.

It renders a clean local preview with no leftover temp folders. Then it runs a visual and code review before you use it.

<p align="center"><img src="assets/mascot.svg" alt="Ember holds a crooked panel piece that is too wide for the slot in an app window, and its buttons touch. A ruler measures it. The piece then sits in the slot with its buttons spaced and a round meter, and Ember answers: It fits. Light and dark." width="700"></p>

*Ember is the mascot of the Foundry plugins. The scene is an illustration, not a measurement.*

**You ask:** "Make a bar that shows the build status and matches Claude in light and dark mode."

**You get:** a bar matching Claude's real colors and spacing, checked in local light and dark preview and code review. It also lists what needs a screenshot. This is an illustration, not a recorded session.

<details>
<summary>Watch Mod Kit pair measured rules, preview and audit</summary>

<p align="center"><img src="assets/demo.svg" alt="Animated Mod Kit workflow. Guessed styles turn into measured tokens, local light and dark previews, and a ten-point audit." width="700"></p>

*Illustration of Mod Kit's workflow, not a recorded session.*
</details>

## Install

You need Claude Code 2.1.323 or later. For the optional Desktop preview, you also need Node.js 22.4 or later (a free program that runs the preview) and a Chromium browser.

1. Open Claude Code.
2. Type these two lines, one at a time:

   ```text
   /plugin marketplace add V-Songbird/foundry
   /plugin install mod-kit@foundry
   ```

3. Start a new session.

To check that it worked, run `claude plugin list` in a terminal. The list names `mod-kit`.

To get a new version, follow [Update](docs/knowledge/install.md#update).

## How to use it

- **"Make a side panel for open pull requests"** builds a panel matching Claude's colors and spacing.
- **"Make `my-mod` match Claude on desktop and terminal"** restyles a panel or theme you have.
- **"Review the mod in `my-mod/`"** runs a visual and code check before use.
- **"Why do my mod's buttons touch?"** finds layout or contrast bugs.

Mod Kit has no settings.

## Does it work?

Not measured yet. No recorded session has compared a mod built with Mod Kit against one built without it.

The pixel and color values inside Mod Kit describe the app's own screens. They are not results of Mod Kit. [Mod Kit benchmarks](docs/knowledge/benchmarks.md) explains the difference.

## Good to know

- **Colors and sizes belong to a tested build.** On newer Claude Code releases, treat values as likely, not guaranteed.
- **A look is proven only on screen.** Check desktop light and dark mode, plus the terminal, with real screenshots.
- **The preview is not the full app.** It previews Desktop only, never the terminal. It skips the outer window, sound and display scale.
- **Code review reads source only.** It catches layout and theme bugs in code and lists what needs screenshots.

[Mod Kit limits](docs/knowledge/limits.md) lists every limit in full.

## Learn more

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), a vulnerability as [SECURITY.md](SECURITY.md) says. To change Mod Kit, read [CONTRIBUTING.md](CONTRIBUTING.md). [Foundry](https://github.com/V-Songbird/foundry) lists the whole family.

## License

MIT, see [LICENSE](LICENSE).
