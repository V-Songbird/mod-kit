---
type: knowledge
summary: "Nine real mods built with Mod Kit: what each one does, what only showed up when someone looked at it, and which rule or recipe of the skill came from it. Read for what a mod can be, or to find where a rule was learned."
related_files:
  - README.md
  - docs/knowledge/how-it-works.md
  - docs/knowledge/benchmarks.md
  - skills/mod-native-guide/references/recipes.md
  - skills/mod-native-guide/references/native-screens.md
  - skills/mod-native-guide/references/themes.md
  - skills/mod-native-guide/references/mounts-and-transcript.md
  - skills/mod-native-guide/references/agents-and-sessions.md
---

# Built with Mod Kit

Nine real mods, and what each one taught Mod Kit. Most of what the skill knows was learned this way: someone built a mod, looked at it, and wrote down what the app really did.

This page is not a test of Mod Kit. The same requests with and without it are compared in [Mod Kit benchmarks](benchmarks.md).

Five of them are ready to install from [mod-works](https://github.com/V-Songbird/mod-works#readme), which shows a picture of each:

```text
claude plugin install git-pane --marketplace V-Songbird/mod-works
```

For another one, change the name. The line goes in a terminal.

## Contents

- [usage-ribbon: a bar above the prompt](#usage-ribbon-a-bar-above-the-prompt)
- [git-pane: a side panel for Git](#git-pane-a-side-panel-for-git)
- [agents-pane: a side panel for helper agents](#agents-pane-a-side-panel-for-helper-agents)
- [loom: a theme that moves](#loom-a-theme-that-moves)
- [fossil-dig: a theme you play](#fossil-dig-a-theme-you-play)
- [Four that are no longer published](#four-that-are-no-longer-published)
- [The mod in the README](#the-mod-in-the-readme)

## usage-ribbon: a bar above the prompt

[Source](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon)

A slim bar with the usage you have left and when it resets, whether the prompt cache is still warm, and a five-step effort control. In a narrow terminal it stacks its parts and spells them out.

**What it taught Mod Kit:**

- The 6 px meter, the five-step pill and the hover card that rises over the app, all now in [recipes](../../skills/mod-native-guide/references/recipes.md) and [native screens](../../skills/mod-native-guide/references/native-screens.md).
- How a bar really sits in the app: 8 px above the message box, `#f3f3f3` in light and `#252525` in dark (`OBS`, Claude Desktop 5.11492.5).
- That Desktop's own meter color has no name in the engine's types, and still works.

## git-pane: a side panel for Git

[Source](https://github.com/V-Songbird/mod-works/tree/main/git-pane)

Your branch, staged and unstaged changes, help with conflicts, a tree of branches and the commit graph. It leaves out file diffs, because Desktop's **Changes** panel already shows them.

**What only looking caught** (`OBS`, Claude Desktop 5.11492.5):

- A hover card with a border and no background let the rows under it show through. The code looked fine. The fix is one color key, now in [native screens](../../skills/mod-native-guide/references/native-screens.md).
- Straight lines of the commit graph, written as curves, drew a brighter dot at the edge of every row. Written as straight lines, the dots are gone.

## agents-pane: a side panel for helper agents

[Source](https://github.com/V-Songbird/mod-works/tree/main/agents-pane)

Every helper agent, workflow and child session as a small pixel creature, with its messages, a graph of who called whom and a replay.

**What it taught Mod Kit:**

- A state must never rest on color or a drawing alone, so each creature has a text mark beside it (`●`, `✓`, `✕`).
- Motion stops for people who ask their system for less of it.
- Lists of agents need care with ids that repeat, a clean reset on `/clear` and a limit on how much they keep. The audit checks the first two ([agents and sessions](../../skills/mod-native-guide/references/agents-and-sessions.md)).

## loom: a theme that moves

[Source](https://github.com/V-Songbird/mod-works/tree/main/loom)

A loom behind the conversation that weaves a thread for each tool call and packs it into the cloth when the turn ends, with optional soft sound. It was first called *Telar*.

**What it taught Mod Kit,** now in [themes](../../skills/mod-native-guide/references/themes.md):

- Changing the picture under a shader restarts it, with a freeze of a second or more. Send the change as a value instead.
- Use the message box position the app reports. A guess is wrong as soon as a side panel opens.
- What a shader costs, and how to bring it down: `claude plugin validate` estimated the first one at 2.76 ms a frame and the reworked one at 1.34 ms (Claude Code 2.1.330).
- Set the sound apart from the theme, so an app without sound still gets the theme.

## fossil-dig: a theme you play

[Source](https://github.com/V-Songbird/mod-works/tree/main/fossil-dig)

A night dune behind the conversation. Each letter you type digs a little, and what you find fills a collection panel. It counts letters and never keeps what you wrote.

**What it taught Mod Kit:**

- A pixel picture fits the app's limits when each color is one path of horizontal lines, not one square per pixel.
- A scene has to stay clear of the frosted column where the conversation is.

## Four that are no longer published

They are kept here because a rule came from each.

| Mod | What it was | What it taught Mod Kit |
| --- | --- | --- |
| `decision-guard` | A bar that appeared when someone approved something serious faster than they could read it | Draw nothing until there is something to say. Text followed only by buttons becomes the app's own notice, with one main button and one quiet one |
| `task-note-keeper` | A reminder for the assistant, with nothing on screen | Not every need is a mod that draws |
| [`hush`](https://github.com/V-Songbird/hush) | Folded old progress messages into one line you can open | Which rows of a chat the app offers to a mod, which it never does, and what it shows when a mod answers too late ([mounts and transcript](../../skills/mod-native-guide/references/mounts-and-transcript.md)) |
| [`foreman`](https://github.com/V-Songbird/foreman) | A side panel with a project's task list | A see-through border over a see-through fill draws a darker rim. Color squares in a legend are drawings, not letters ([recipes](../../skills/mod-native-guide/references/recipes.md)) |

## The mod in the README

A bar above the prompt and a side panel, with two mistakes that we put in on purpose: a fixed text color, which vanishes in dark, and a step with no time, which breaks the whole panel.

One session of Claude Sonnet 5.6 got the mod, was told to use Mod Kit's skill, and got the message in the README. It checked the code, drew the mod, saw both mistakes, fixed them, wrote a test for the broken panel and drew it again. It also said what it had not looked at: the running app and the terminal.

It shows how the parts work together. It is not a measurement: it is one mod, in one session, with mistakes we chose.
