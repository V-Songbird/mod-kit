---
type: knowledge
summary: "What each part of Mod Kit does when Claude builds a mod: how it draws the mod, what it looks at and says it did not see, what it checks in the code, what the skill, its evidence labels and its pages hold, and what the audit agent reads; read to predict what Mod Kit adds to a session or before changing any part."
related_files:
  - README.md
  - SECURITY.md
  - docs/knowledge/purpose.md
  - docs/knowledge/examples.md
  - skills/mod-native-guide/SKILL.md
  - skills/mod-native-guide/references/
  - scripts/desktop-preview/preview.mjs
  - scripts/desktop-preview/places.mjs
  - scripts/check-mod-colors.js
  - scripts/mod-check.mjs
  - scripts/mod-drift.mjs
  - skills/check/SKILL.md
  - skills/preview/SKILL.md
  - agents/mod-auditor.md
---

# How Mod Kit works

This page explains what each part of Mod Kit does. It extends [What happens when you ask](../../README.md#what-happens-when-you-ask) on the README. Why Mod Kit exists is in [What Mod Kit is for](purpose.md).

## Contents

- [What you can ask for](#what-you-can-ask-for)
- [Draw it, look at it, fix it](#draw-it-look-at-it-fix-it)
- [What Mod Kit ships](#what-mod-kit-ships)
- [What the preview can draw](#what-the-preview-can-draw)
- [The skill](#the-skill)
- [Evidence labels](#evidence-labels)
- [The reference pages](#the-reference-pages)
- [The audit](#the-audit)

A mod is a plugin that draws inside Claude Code: a band above the prompt, a pane beside the chat, a footer chip, a toast, a line in the conversation or a theme.

Mod Kit has no hooks and no settings, so nothing runs unless you or Claude starts it. For what each script runs and what stays on your computer, see [SECURITY.md](../../SECURITY.md#what-mod-kit-runs).

## What you can ask for

| You want to | What to type |
| --- | --- |
| Build a mod | Describe it, for example "Make a pane that lists my open pull requests" |
| Restyle one you have | "Make `my-mod` look like part of the desktop app" |
| See it, light and dark | `/mod-kit:preview my-mod` |
| Check its code | `/mod-kit:check my-mod` |
| Have it reviewed before you share it | "Audit the mod in `my-mod/`" |
| Find out why it looks wrong | "Why do my mod's buttons touch?" |
| See a state that takes a while to reach | "Write a test with ten agents running, and show me the pane in it" |
| See an animation frame by frame | "Show my band at 0, 0.5 and 1 second" |
| See what it does to a real conversation | "Preview my mod on the last 30 rows of this session" |

For nine real mods and what each one taught, read [Built with Mod Kit](examples.md).

## Draw it, look at it, fix it

**Draw it.** The preview loads your mod in a local Claude Code session that never sends a message, so no model runs. It asks the mod for each place it can draw, hands each answer to the drawing code of the Claude Desktop installed on your computer, and saves a picture with a row for each place, light beside dark. Rows that do not fit go to a second picture, and the run names every one.

**Look at it.** Claude opens the picture and reads what the run says. Each place gets a line, and a place with no picture gets a reason:

```text
looked at footer
looked at pane git, as it draws before anything opens it
next: to see pane git opened, press the button that opens it, if one does. A press does what the mod wired to it, and the mod drew: --press git-toggle
diagnostics light footer: none
diagnostics light pane git: none
```

A mod that breaks while it draws is easy to miss in the app, because the app shows that place as if the mod were not there. The preview says so and fails:

```text
FAILED band: its hook threw Error: boom. The app shows this place as if the mod were not there
NOTHING TO LOOK AT, so no picture was saved: my-mod failed before it drew anything
```

The `diagnostics` lines hold what the page measured: buttons that touch, text with too little contrast, content that runs past the edge, a part that a person has to scroll to, or something Desktop refused to draw.

**Fix it.** The skill's pages say how the app draws each element, measured, and which one to use instead. Claude changes the mod, checks its code again, and looks again.

What the preview cannot draw stays yours to look at: the terminal, the app's outer window, sound and display scaling. Mod Kit names those too. Every limit is in [Mod Kit limits](limits.md).

## What Mod Kit ships

| Part | What it does |
| --- | --- |
| `mod-native-guide` skill ([`SKILL.md`](../../skills/mod-native-guide/SKILL.md)) | Claude Code loads it when a task touches something a mod draws. It holds the steps above and sends Claude to one page for what it is building. |
| `/mod-kit:preview` ([`SKILL.md`](../../skills/preview/SKILL.md)) and `scripts/desktop-preview/preview.mjs` | Draws a mod with your own Claude Desktop, in light and dark, on a page that only your computer can open. |
| `/mod-kit:check` ([`SKILL.md`](../../skills/check/SKILL.md)) and `scripts/mod-check.mjs` | Runs `claude plugin validate`, `claude plugin test`, the color check (`scripts/check-mod-colors.js`), the look check and `tsc` in one call, and reports each finding, with its file, line and fix when the check gives them. A check that could not run or had nothing to run says so. It never says a mod looks right. |
| `mod-auditor` agent ([`mod-auditor.md`](../../agents/mod-auditor.md)) | Reads one mod against ten points when you ask for a review. It never edits. |
| Scripts for upkeep | `scripts/mod-drift.mjs` finds what a new Claude Desktop, engine or docs page changed. `scripts/probe/` records the shape of what Claude Code sends a mod. `scripts/transcript-rows.mjs` counts the kinds of rows in a session. They run only when someone starts them. |

## What the preview can draw

- **The places a mod draws,** in one run: the band, the footer, a sample reply and tool row, each pane it opens or names, and its theme. The run lists the ones it cannot draw.
- **A state after a click.** `--press`, `--input`, `--select` and `--hover` act on the mod before the picture. The preview never presses anything by itself, since a press does what the mod wired to it.
- **A state from a test** (`--test`). It draws what a test file mounts for Desktop, and what each compaction, turn or tool call in it changes. It lists what it could not draw, and notes "no visible effect" when nothing changed.
- **Rows of a real session** (`--site transcript`): the rows the mod drew, the ones it left alone, the ones it answered too late, and the ones Desktop never offers to a mod, which are drawn as plain stand-ins.
- **Motion:** one picture for each moment of an animation, a video when `ffmpeg` is installed, and a theme's `Shader` in the app's own worker.

## The skill

`mod-native-guide` works beside the `plugin-authoring` skill that comes with Claude Code. That one covers how to write a mod. Mod Kit covers how to see it and how the app really draws it. When a page here and the installed `claude-code.d.ts` disagree, the installed types win.

It takes Claude through five steps:

1. Read the one page for what it is building, then write the mod and its tests.
2. Check the code in one call until it passes.
3. Draw the mod and look at the picture.
4. Fix what the picture or a diagnostic shows, then check and look again.
5. Hand it over: show you the picture, and say where the mod is, what it saw and what it did not.

## Evidence labels

Measurements and facts in the skill's pages carry a label, so Claude knows how far to trust them. A line without one is advice.

| Label | How it is known |
| --- | --- |
| `OBS` | Seen on screen, in a screenshot or a live run |
| `HARNESS` | Drawn by the desktop app's own code on a test page, outside the app, and measured |
| `CODE` | Read in the build named |
| `DOC` | Stated by Anthropic's pages, the bundled skill or its engine types, and not measured |
| `MOD` | Stated in a community mod's source or README at the commit named, and not measured |
| `INF` | Inferred from code or records |
| `UNVERIFIED` | Inferred, or stated and never seen where a look rests on it |

A measurement names its build. The colors and sizes the pages name were last resolved on Claude Desktop 19.39161.7 with Claude Code 2.1.354, light and dark (`HARNESS`). Values seen on screen are older: they come from Claude Desktop 4.16336 to 6.28899.6. The full list of builds, and what was read or seen on each, opens [`builds-and-rules.md`](../../skills/mod-native-guide/references/builds-and-rules.md).

## The reference pages

The skill's own instructions are under 3 KB. The detail is in 28 pages under [references/](../../skills/mod-native-guide/references/), and Claude opens only the one a task needs. [`index.md`](../../skills/mod-native-guide/references/index.md) says which page answers which question.

| Pages | What they hold |
| --- | --- |
| `start-band.md`, `start-pane.md`, `start-footer.md`, `start-transcript.md`, `start-theme.md` | One page for each place a mod draws: what frames it, a template to complete, and the rules that decide its look |
| `builds-and-rules.md`, `traps.md`, `recipes.md` | The 22 rules, the places where the app draws something other than the types promise, and ready patterns |
| `desktop-preview.md`, `verification-and-probe.md` | How to draw, check and probe a mod |
| `desktop-tokens.md`, `desktop-elements.md`, `desktop-sites.md`, `harness-measurements.md`, `native-screens.md` | What each color, size, element and place becomes in Claude Desktop |
| `native-components.md`, `native-catalog.md`, `native-forms.md`, `codetab-surfaces.md`, `composer-and-pr.md` | What Desktop's own controls look like, and what it already shows |
| `engine-behaviour.md`, `api-behaviour.md`, `mounts-and-transcript.md`, `agents-and-sessions.md`, `doc-only.md` | When a place redraws, its limits, and what the docs leave out |
| `terminal.md`, `themes.md` | The terminal, and themes beyond a palette |

## The audit

The agent `mod-auditor` can read and search files and nothing else. Give it a mod folder, and the preview's folder if there is one. It checks:

1. That the mod loads.
2. State and redraw: nothing redraws faster than its data.
3. Each of the 22 rules.
4. The size limits of what Desktop accepts.
5. Themes, when the mod sets one.
6. Theme hooks and shaders: click targets, timers, glass and redraws.
7. Calls that were removed or renamed.
8. Lists of agents, workflows or sessions: ids that repeat, state left after a clear, loops with no guard.
9. Motion that restarts on each redraw, and a state told by color alone.
10. What Desktop already shows, so the mod does not repeat it.

It returns its findings with the worst first, each with its file, line, rule and evidence label. It ends with what it could not judge.
