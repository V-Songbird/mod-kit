<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit" width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit" width="900" />
  <h1>Mod Kit</h1>
  <p><strong>Mods that look like part of Claude Code.</strong></p>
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

Mod Kit is an add-on for Claude Code, the AI assistant that writes code for you. It teaches the assistant to build mods, themes and shaders that look like Claude Code's own screens.

A mod is an add-on that draws inside Claude Code: a bar, side panel, pop-up note, theme or shader. Without measured rules, buttons touch, raw colors clash in dark mode, and meters look foreign.

With Mod Kit, the assistant uses tokens and spacing measured against Claude Desktop and the terminal. It previews controls, themes and shaders locally in light and dark, then runs a seven-point read-only audit.

<p align="center"><img src="assets/mascot.svg" alt="Ember holds a crooked panel piece that is too wide for the slot in an app window, and its buttons touch. A ruler measures it. The piece then sits in the slot with its buttons spaced and a round meter, and Ember answers: It fits. Light and dark." width="700"></p>

*Ember is the mascot of the Foundry plugins. The scene is an illustration, not a measurement.*

**You ask:** "Make a band that shows the build status, native on the desktop app and in the terminal."

**You get:** a band built from a measured recipe, checked in the local preview and audit, plus what still needs a screenshot. This is an illustration, not a recorded session.

<details>
<summary>Watch Mod Kit pair measured rules, preview and audit</summary>

<p align="center"><img src="assets/demo.svg" alt="Animated Mod Kit workflow. Guessed styles turn into measured tokens, local light and dark previews, and a seven-point audit." width="700"></p>

*Illustration of Mod Kit's workflow, not a recorded session.*
</details>

## Install

You need Claude Code 2.1.323 or later. For the optional Desktop preview, you also need Node.js 22.4 or later (a free program that runs its script) and a Chromium browser.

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

- **"Make a pane that lists open pull requests"** builds a new mod that looks native.
- **"Make `my-mod` look native in the desktop app and the terminal"** restyles a mod you have.
- **"Audit the mod in `my-mod/`"** checks a mod before you share it.
- **"Why do my mod's buttons touch?"** finds why a mod draws wrong.

Mod Kit has no settings.

## Does it work?

Not measured yet. No recorded session has compared a mod built with Mod Kit against one built without it.

The pixel and color values inside Mod Kit describe the app's own screens. They are not results of Mod Kit. [Mod Kit benchmarks](docs/knowledge/benchmarks.md) explains the difference.

## Good to know

- **Measurements have a build.** On a newer Claude Code, treat a value as likely, not certain.
- **A look is proven only on screen.** Check the desktop app in light and dark, plus the terminal, with screenshots.
- **The preview is not the app.** It draws the desktop app only, never the terminal, and skips the window, sound and display scale.
- **The audit reads source only.** It cannot judge how a mod looks and lists what needs screenshots.

[Mod Kit limits](docs/knowledge/limits.md) lists every limit in full.

## Learn more

[How Mod Kit works](docs/knowledge/how-it-works.md) · [Install and update](docs/knowledge/install.md) · [Mod Kit limits](docs/knowledge/limits.md) · [Mod Kit benchmarks](docs/knowledge/benchmarks.md)

Release notes are on the [Mod Kit releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on [Mod Kit's issue tracker](https://github.com/V-Songbird/mod-kit/issues), a vulnerability as [SECURITY.md](SECURITY.md) says. To change Mod Kit, read [CONTRIBUTING.md](CONTRIBUTING.md). [Foundry](https://github.com/V-Songbird/foundry) lists the whole family.

## License

MIT, see [LICENSE](LICENSE).
