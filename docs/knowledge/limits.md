---
type: knowledge
summary: "What Mod Kit cannot draw, see or check, and what to do about each: the terminal and other parts of the app, states that need a click or a test, values that belong to a build, and code checks that never judge a look."
related_files:
  - README.md
  - docs/knowledge/how-it-works.md
  - skills/mod-native-guide/SKILL.md
  - skills/mod-native-guide/references/desktop-preview.md
  - agents/mod-auditor.md
  - scripts/desktop-preview/preview.mjs
  - scripts/mod-check.mjs
  - scripts/check-mod-colors.js
---

# Mod Kit limits

This page says what Mod Kit cannot do, and what to do about it. The README names the ones that matter most, under [Good to know](../../README.md#good-to-know).

## What it never draws

| Not drawn | What to do |
| --- | --- |
| **The terminal** | Take a screenshot. No script here draws a mod in a terminal, and `claude plugin test` gives back the tree a mod built, never the characters the terminal paints. The skill's [terminal page](../../skills/mod-native-guide/references/terminal.md) holds what was measured on real screens. |
| **VS Code and the phone app** | They draw a mod in their own way. Open it there and look. |
| **The app around the mod:** its window, sidebar, sound and display scaling above 100% | Open the mod in the app, look and listen. |
| **A cell beside the prompt** (`BesidePrompt`) and `Client` modules | The preview names them and says it did not draw them. Open the mod in the app. |
| **Formatted code and Markdown** | They appear as plain source text, and the run reports `LEAF_NOT_DRAWN`. Check their format in the app. |
| **Desktop's own rows of a conversation** | They are plain stand-ins, so their height differs from the app's. |

The run names a place that only the terminal shows, a cell beside the prompt, a `Client` module, code, Markdown and a theme's sounds when your mod has them, and says that it did not draw or play them. It says nothing about the rest.

## What it sees only when you ask

- **A pane that opens from a button.** The preview draws it as it is before anything opens it, and names the buttons that may open it. It does not know which one does, and it never presses one by itself.
- **A state that takes turns or time,** such as ten agents running. Write a test that reaches it and draw the test (`--test`). A test can raise turns, tool calls, agents, compactions and the start and end of a session. It cannot click a theme's backdrop.
- **Data that takes long to load.** The run waits until the mod stops changing, up to 3 seconds, or 12 on a busy computer. It also waits while a command the mod started still runs, or while the drawing says something like "Loading…". When the time runs out it says so, and prints the flag that waits longer (`--settle`, up to 60 seconds). A mod that looks finished and changes later is drawn too early, and the run cannot know it.
- **What you reach by scrolling.** Each place is drawn as tall as the app draws it. When a drawing goes on below, the run says by how much. When a taller window shows more, it also prints that size.
- **A mod that changes the rows of a chat.** Give it a saved session (`--from-jsonl`). The pictures then hold that conversation's text, so look at them before you share them.
- **What only happens in the app.** The preview starts a session of its own that says it is not interactive. A mod that opens its pane only in an interactive session stays closed there.

## What a picture does not prove

- **It is your app's drawing code on a test page, not the app.** Where the two were compared, on Claude Desktop 6.28899.6, the sizes of buttons, inputs, bands and the reading column were the same. A small difference can still exist, so open the mod once before you share it.
- **The written measurements belong to a build.** The colors and sizes in the skill's pages name the Claude Desktop or Claude Code build they were checked on ([evidence labels](how-it-works.md#evidence-labels)). On a newer build, take a value as likely until it is checked again. The picture always comes from the app you have.
- **A line marked `UNVERIFIED` was never seen.** Do not ship a look that rests on one without a screenshot.

## What the code checks do not catch

`/mod-kit:check` reads your mod's code and runs its tests. A clean report means it found no mistake it knows. It never means the mod looks right. A check marked `skipped` or `error` proved nothing.

- **The look check** matches patterns in the source, so the same mistake written another way can pass. It covers part of the [22 rules](../../skills/mod-native-guide/references/builds-and-rules.md): 2, 3, 4, 6, 9, 14, 15, 16 and 17, and common mistakes in themes.
- **The color check** follows a color through constants, objects, conditions and imports. It does not follow one computed while the mod runs or returned by a function.
- **The test check** runs the tests your mod has. With none it says `skipped`, and why. It does not write them.
- **The type check** needs `tsc` on your `PATH`. Without it, or without the engine's types, it says it could not run. A mod with its own `tsconfig.json` is checked by the rules in that file.
- **The audit** reads files and runs nothing. It lists what to look at instead of judging the look.

## Where it runs

- **Claude Code only,** because mods exist only there.
- **Windows is where it was tested.** On macOS it looks for the app in its usual place, and nobody has confirmed the preview there. On Linux, or for an install in another folder, give it the path with `--asar`. [Install and update](install.md) has the details.
- **A new Claude Desktop can move the code the preview uses.** It then draws nothing and names the piece it could not find, instead of showing an old copy. [Update Mod Kit](install.md#update); if that does not help, [open an issue](https://github.com/V-Songbird/mod-kit/issues) with that line.
