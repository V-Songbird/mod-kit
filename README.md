<div align="center">
  <img src="assets/banner-light.png#gh-light-mode-only" alt="Mod Kit: stop being Claude's eyes. Claude sees the mod it made, light and dark, and fixes it before you open it." width="900" />
  <img src="assets/banner-dark.png#gh-dark-mode-only" alt="Mod Kit: stop being Claude's eyes. Claude sees the mod it made, light and dark, and fixes it before you open it." width="900" />
  <p>Claude Code only · <a href="#install"><strong>Install</strong></a> · <a href="#what-to-say">What to say</a> · <a href="#what-happens-when-you-ask">What happens when you ask</a> · <a href="#does-it-work">Does it work?</a> · <a href="#good-to-know">Good to know</a> · <a href="#learn-more">Learn more</a></p>
</div>

Claude Code lets you add your own panels, bars and themes to its screen. They are called **mods**, and you can ask Claude for one.

But Claude writes the mod without seeing it, and asks you to look. So you open the app and check it yourself, in light and dark. If something is off, you describe it and wait for the next try.

**Mod Kit lets Claude look.** It draws the mod with the Claude Desktop already on your computer, in light and dark. Claude looks at the picture, fixes what is wrong and shows it to you. By the time you open your mod, Claude has already seen it.

For example, we put two mistakes in a small mod on purpose. One was a fixed text color. In light the bar looks fine, but in dark its words are gone:

<p align="center"><img src="assets/preview-before.png" alt="Before. A bar with two buttons, light and dark. In light it reads: Build passed on main, 2 warnings. In dark those words cannot be seen, and only the buttons are left." width="900"></p>

We gave the mod to Claude with Mod Kit and said: *"my-mod looks wrong. Look at it, fix it and show me."* Claude drew it, saw that the words were missing and fixed them:

<p align="center"><img src="assets/preview-after.png" alt="After. The same bar, light and dark. The words Build passed on main, 2 warnings can be read in both." width="900"></p>

The other mistake broke the mod's side panel, so in the app you would have opened an empty one. Claude found that too. This is the panel after the fix:

<p align="center"><img src="assets/preview-after-panel.png" alt="The mod's side panel after the fix, light and dark. Its title is Build steps and it lists Install, 12 s; Compile, 41 s; and Test, no time." width="900"></p>

This is [one example](docs/knowledge/examples.md#the-mod-in-the-readme), with mistakes we chose. What was measured is under [Does it work?](#does-it-work)

## Install

You need [Claude Code](https://code.claude.com) 2.1.323 or later, the Claude Desktop app, [Node.js](https://nodejs.org) 22.4 or later, and Microsoft Edge, Chrome or Chromium.

1. Open a terminal (on Windows, PowerShell) and run:

   ```text
   claude plugin install mod-kit --marketplace V-Songbird/mod-kit
   ```

2. Start a new session, in the app or in the terminal.

On Windows, Mod Kit finds the Microsoft Store version of Claude Desktop by itself. For macOS, Linux and other installs, or if your terminal does not know `claude`, see [Install and update](docs/knowledge/install.md).

## What to say

Ask in your own words. You don't need to name Mod Kit.

- **"Make a side panel with my open pull requests."**
- **"Make `my-mod` look like part of the app, in light and dark."**
- **"Show me what `my-mod` looks like."**
- **"Why do my mod's buttons touch?"**

Two commands do one step each, on a mod you already have. They change nothing in it until you say yes:

```text
/mod-kit:preview my-mod
/mod-kit:check my-mod
```

## What happens when you ask

1. **Claude draws it.** Each place it can draw, light beside dark, with your own copy of the app. No model runs to draw it.
2. **Claude looks.** It opens the picture and reads what Mod Kit measured on it: buttons that touch, text too faint to read, content that runs past the edge.
3. **Claude fixes it.** Mod Kit's notes say how the app really draws its colors, spaces and controls, and how each fact is known: seen on screen, measured, or only read. Then Claude looks again.
4. **You get the picture,** and a list of the parts of your mod that it did not draw.

One rule holds it together: **a picture or a reason, never "ok" for something it did not see.** A place that failed to draw says so, and why:

```text
FAILED pane steps: its hook threw TypeError: undefined is not an object (evaluating 'step.seconds.toFixed'). The app shows this place as if the mod were not there
```

That is the broken side panel of the example above. In plain words: it broke while it was drawing itself, and in the app you would have found an empty place.

Mod Kit runs nothing in the background and has nothing to set up. It works only when you or Claude ask for it. The details are in [How Mod Kit works](docs/knowledge/how-it-works.md).

## Does it work?

We asked Claude for two simple mods, a bar above the prompt and a side panel. 12 sessions did not have Mod Kit and 6 had it. The words were always the same and never named Mod Kit.

| | Without Mod Kit | With Mod Kit |
| --- | --- | --- |
| Claude saw the mod it made, in light and dark | 0 of 12 | 6 of 6 |
| Claude asked the person to look at it in light and dark | 9 of 12 | 0 of 6 |
| The mod worked, and our checks found no visible defect | 12 of 12 | 6 of 6 |
| Average cost of a session, at API prices | $1.78 | $1.40 |

**With Mod Kit, Claude looks for itself.** Without it, Claude finished all 12 times by saying that it had not seen the mod on screen. With it, Claude looked each time and said where to find the picture. In 4 of the 6 sessions it changed something it had seen there, and in 5 the last picture it opened was of the finished mod.

**We found no sign that a simple mod comes out prettier.** Claude already makes these two well. Two judges who did not know which was which picked the one made with Mod Kit in 3 of 6 pairs and in 4 of 6, about what chance gives. And what Claude changed after looking had come from Mod Kit's own templates, which are corrected now.

This was measured on 2026-12-22, on one Windows computer, with Claude Code 2.1.354 and Opus 5.6. Harder mods have not been measured on these versions. Every number, with its losses, is in [Mod Kit benchmarks](docs/knowledge/benchmarks.md).

## Good to know

- **It draws a mod as Claude Desktop does,** never as the terminal, VS Code or the phone app do. Mod Kit has measured notes for the terminal, but only a screenshot settles how a mod looks there. It also leaves out the app's outer window, sound and display scaling.
- **It was tested on Windows.** On a Mac it looks for the app in its usual place, and nobody has confirmed it there yet.
- **It follows your app, and its notes follow a build.** The picture comes from the Claude Desktop you have. The written colors and sizes were last measured on Claude Desktop 19.39161.7, and a newer app can change them.
- **It never presses your mod's buttons by itself,** because a press does whatever you wired to it. It names the buttons and lets you or Claude decide.
- **The drawing is made on your computer, but looking at it uses your Claude plan,** and so does fixing the mod. In our test a session with Mod Kit still cost less than one without it, and Claude read about half as much text. A mod that needs many rounds can cost more.
- **While Claude builds a mod, it checks and draws it without asking you each time.** Both run your mod's code on your computer, and the first picture copies about 150 MB of the app to a temporary folder. [SECURITY.md](SECURITY.md) lists everything that runs.
- **Claude Code comes with its own guide for writing mods.** Mod Kit does not repeat it. It adds the part that guide leaves to you: looking.

Every limit is in [Mod Kit limits](docs/knowledge/limits.md).

## See it on real mods

Five mods in [mod-works](https://github.com/V-Songbird/mod-works) were built and checked with Mod Kit. Here is one of them, `usage-ribbon`, as the preview draws it with sample data:

<p align="center"><img src="assets/preview-usage-ribbon.png" alt="The usage-ribbon mod drawn by Mod Kit's preview, light and dark: how much of the 7-day and 5-hour usage is left, a cache timer and an effort control." width="816"></p>

To try one, put its name in this line:

```text
claude plugin install git-pane --marketplace V-Songbird/mod-works
```

| Mod | What you get |
| --- | --- |
| [`usage-ribbon`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) | A slim bar above the prompt: how much usage you have left, when it resets, and an effort control. |
| [`git-pane`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) | A side panel with your branch, your changes, help with conflicts and the commit graph. |
| [`agents-pane`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) | A side panel that shows each helper agent as a small pixel creature, with its messages. |
| [`loom`](https://github.com/V-Songbird/mod-works/tree/main/loom) | A theme that weaves a cloth behind the conversation while Claude works. |
| [`fossil-dig`](https://github.com/V-Songbird/mod-works/tree/main/fossil-dig) | A night dune behind the conversation where typing uncovers fossils. |

What each one taught Mod Kit is in [Built with Mod Kit](docs/knowledge/examples.md).

## Learn more

- [What Mod Kit is for](docs/knowledge/purpose.md): why it exists, and what does and does not belong in it.
- [How Mod Kit works](docs/knowledge/how-it-works.md): what each part does.
- [Mod Kit benchmarks](docs/knowledge/benchmarks.md): the results, with their losses.
- [Mod Kit limits](docs/knowledge/limits.md) and [Install and update](docs/knowledge/install.md).
- [Foundry](https://github.com/V-Songbird/foundry), a separate plugin from the same author, for code that is not a mod: it checks the tests itself before a task counts as done.

Every version is on the [releases page](https://github.com/V-Songbird/mod-kit/releases). Report a bug on the [issue tracker](https://github.com/V-Songbird/mod-kit/issues), or a security issue as [SECURITY.md](SECURITY.md) explains. To help, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
