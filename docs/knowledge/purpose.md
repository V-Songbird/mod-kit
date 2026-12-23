---
type: knowledge
summary: "Why Mod Kit exists, what it promises, who it is for, what belongs in it and what does not; read before proposing a change, or to decide whether Mod Kit is what you need."
related_files:
  - README.md
  - CONTRIBUTING.md
  - docs/knowledge/how-it-works.md
  - docs/knowledge/limits.md
  - docs/knowledge/benchmarks.md
---

# What Mod Kit is for

**Mod Kit is Claude's eyes for mods.** Claude draws the mod with your own Claude Desktop, looks at it, fixes it and shows you the picture.

## Why it exists

A mod is something you add to Claude Code's own screen: a panel, a bar, a chip, a line in a reply, a theme. You ask for one and Claude writes it. But Claude cannot see what it wrote, and Claude Code's own guide for mods says so: it tells Claude to ask you to look.

So you become the tester. Without Mod Kit, Claude finished [12 of 12 test sessions](benchmarks.md) by saying that it had not seen the mod on screen, and in 9 it asked the person to look at it in light and dark. You open the app and look, and if something is off you describe it and wait for the next try. Mod Kit is there to save you that round trip: with it, Claude looked at its own mod in 6 of 6.

## What it promises

Mod Kit gives Claude a picture of any mod your computer can draw, in light and dark, and tells it to look before it asks you to. It cannot force Claude to look, so [the benchmarks](benchmarks.md) count how often Claude did.

And one rule above the rest: **a picture or a reason, never "ok" for something it did not see.** If a place could not be drawn, Mod Kit names it and says why.

## Where it is going

The first time you open your mod, it already looks like it belongs in the app.

## Who it is for

People who build mods with Claude and are not interface experts. You should not need to know what a hook, a tree or a theme key is. You say what you want and judge a picture.

## What belongs here

Everything in Mod Kit serves one of three steps:

| Step | What serves it |
| --- | --- |
| **Draw it** | The Desktop preview and `/mod-kit:preview` |
| **Look at it** | The picture, what the preview measures on it, and `/mod-kit:check` for what a picture does not show |
| **Fix it** | The pages on how the app really draws, measured, and how to match it |

Something new belongs when it helps Claude see the mod or fix what it saw, and Claude Code does not already do it.

## What does not belong

- A second copy of Claude Code's own guide for mods. Mod Kit points to it and adds only what it leaves out, or what was measured to be different.
- A collection of mods. Those live in [mod-works](https://github.com/V-Songbird/mod-works).
- Other assistants. Mods exist only in Claude Code.
- Publishing or sharing a mod.
- Anything that runs on its own. Mod Kit has no hooks.
- Drawing the terminal. Measured notes cover it, and a real screenshot settles it.
- Changing a mod when you only asked to see it or to check it.

## When it is no longer needed

If Claude Code can one day show Claude its own drawing, Mod Kit has done its job. It will say so, and keep only what is still missing.
