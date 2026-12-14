---
type: knowledge
summary: "What Mod Kit's skill and agent hold and do: how the skill is loaded, its evidence labels, its reference pages, and what the mod-auditor agent checks; read to predict what Mod Kit adds to a session or before changing the skill or the agent."
related_files:
  - README.md
  - assets/comparison.svg
  - assets/demo.svg
  - assets/showcase.svg
  - docs/knowledge/examples.md
  - skills/mod-native-guide/SKILL.md
  - skills/mod-native-guide/references/
  - scripts/desktop-preview/preview.mjs
  - scripts/check-mod-colors.js
  - scripts/mod-check.mjs
  - scripts/mod-drift.mjs
  - skills/check/SKILL.md
  - skills/preview/SKILL.md
  - agents/mod-auditor.md
---

# How Mod Kit works

This page explains each part of Mod Kit and what it adds to a session. It extends [What does it do?](../../README.md#what-does-it-do) on the README.

## Contents

- [What you can do](#what-you-can-do)
- [The skill](#the-skill)
- [Evidence labels](#evidence-labels)
- [The reference pages](#the-reference-pages)
- [The audit](#the-audit)

Mod Kit ships one skill (`mod-native-guide`) and one agent that the assistant reads, two skills that only the person starts (`/mod-kit:check` and `/mod-kit:preview`), plus scripts the assistant starts: the one-call mod checker (`scripts/mod-check.mjs`), the Desktop preview, the theme-color checker it runs (`scripts/check-mod-colors.js`), the Claude Desktop and engine drift detector (`scripts/mod-drift.mjs`), the probe mod and its reader, and a row counter for session transcripts. The package has no hooks and no settings, so nothing runs unless the assistant starts it; the probe runs only when someone loads its folder. Mod Kit itself sends nothing anywhere; the Desktop preview's `--plugin` and `--shader` run `claude --version`, then start `claude -p --setting-sources project`. With `--plugin --cwd <dir>` that process starts in that folder, so that project's settings and hooks also run. Its `--test` runs `claude --version`, then `claude plugin test` on a temporary copy of the mod, which starts no model turn, and its `--measure` also runs `claude plugin validate <mod>`. Its `--site transcript` reads one rows file (`--rows`) or one session transcript (`--from-jsonl`), and hands each row's text to the mod's hooks in that local `claude -p` process. Claude Code may send what [Claude Code's data usage page](https://code.claude.com/docs/en/data-usage) describes, such as usage metrics and error reports.

## What you can do

| You want to | What to type |
| --- | --- |
| Build a mod that looks native | Describe it, for example "Make a pane that lists open pull requests" |
| Restyle a mod you have | "Make `my-mod` look native in the desktop app and the terminal" |
| Check a mod before you share it | `/mod-kit:check my-mod`, or "Audit the mod in `my-mod/`" |
| Preview a mod in light and dark | `/mod-kit:preview my-mod` (or pass a `*.test.tsx` file) |
| Find out why a mod draws wrong | "Why do my mod's buttons touch?" |
| Learn what the docs leave out | "What do the mods pages say that `plugin-authoring` does not?" |
| See an animation frame by frame | "Show my band after 0, 2 and 5 turns, with its drawing at 0, 0.5 and 1 second" |
| See what a fold leaves in the chat | "Preview my mod on the last 30 rows of this session transcript" |
| See what a compaction or a turn changes | "Fire a compaction in my mod's test and show me every effect" |

Mod Kit has no settings. To see eight real mods built across every Claude Code surface — six installable from [mod-works](https://github.com/V-Songbird/mod-works) plus two archived Foundry 1.x mods — read [Built with Mod Kit: case studies](examples.md).

Why you would want it:

- **Native by default.** The assistant reaches for the element and theme key the app uses, not a lookalike.
- **Measured, not guessed.** Each rule says if it was seen, drawn on a test page, read in the build or only stated.
- **The traps, written down.** A list of places where the types promise one look and the app draws another.
- **An audit before you share.** A read-only helper checks one mod and reports each problem with its file and line.

| Part | What it does |
| --- | --- |
| The skill `mod-native-guide` | A skill is a guide the assistant loads when a task matches it. This one holds the rules, recipes and traps for what a mod draws, on the desktop app and in the terminal. |
| The agent `mod-auditor` | A subagent, which is a helper the assistant starts for one job. It reads a mod's source and never edits it. The skill is preloaded into it, so it starts with the rules in hand. |
| The checker `mod-check.mjs` | One command that runs `claude plugin validate`, `claude plugin test`, the theme-color check, the look check and `tsc` on a mod, and prints one report (`--json` for the assistant) with each finding's file, line, rule and fix. The skill may run it without a permission prompt; `/mod-kit:check` runs it on request and explains the report. It reads source only. |
| The Desktop preview | A script the skill runs to draw a mod or a theme with the Claude desktop app installed on your computer, without opening it. It draws the desktop app only, never the terminal. It saves pictures and layout diagnostics the assistant can check. The skill may run it without a permission prompt; `/mod-kit:preview` runs it on request and explains the picture and diagnostics. It is not the app, so a screenshot still decides. |

<p align="center"><img src="../../assets/demo.svg" alt="Side-by-side Claude Desktop Light Mode and Dark Mode preview of a custom PR status bar built with Mod Kit, using real measured Claude tokens and spacing." width="760"></p>

*Illustration of a preview pair; the README shows real ones.*

The preview can load a mod folder directly through `claude -p` with no model turn, press its controls, check hover cards, play a `Shader` in the app's worker, and report wire or layout traps such as touching buttons, overflow or low contrast.

It can also save one picture per moment of an animation, and a video when `ffmpeg` is installed. For states that depend on turns or token counts, the preview runs a test of the mod and draws every tree the test mounts on the desktop app, in light and dark, with a contact sheet of all of them and optional side-by-side light and dark pair crops (`--pair`). When the test fires a trigger, such as a compaction, a turn or a tool call, the sheet shows what each one changed, in order: the trees the test mounted, the look the mod set, and the chat rows the test asked for. A trigger that changed nothing is listed as such. The preview adds no conversation of its own: each trigger carries only what the test writes. For a mod that rewrites or folds chat rows, it asks the mod for each row of a list, or of a real session transcript, in order, and draws the whole column: the rows the mod drew, the rows it left alone, the rows it did not answer in time, and the rows the desktop app never asks a mod for, which it shows as plain stand-ins. Some things still need the real app: the window around the chat, `Client` frames, sound and display scaling. A picture's look is settled only by a screenshot of the app.

Each preview process groups its temporary browser profiles, plugin copies, shader copies and test-run folders inside one `mod-kit-preview-<pid>-XXXXXX` folder in your system temp directory and removes it on exit. At startup, if an earlier run stopped abruptly, the preview sweeps only `mod-kit-preview-<pid>-XXXXXX` folders whose process ID is no longer running (leaving active runs, folders whose process cannot be checked, legacy folders and non-directories untouched). Before stopping a child process, it checks exit state and process liveness so already-exited or reused PIDs are never killed, and retries locked temporary folder removal without masking the real preview result or error.

A mod is a plugin that draws inside Claude Code: a band above the prompt, a pane beside the chat, a toast, a theme. The types say what each element accepts, but not how the Claude desktop app draws it. With Mod Kit the assistant starts from rules measured on the desktop app and the terminal, and paints with theme keys, the named colors that follow light and dark.

## The skill

The skill `mod-native-guide` lives in [skills/mod-native-guide/SKILL.md](../../skills/mod-native-guide/SKILL.md). Claude Code loads it when a task matches its description: designing, building, restyling or auditing anything a mod draws.

It adds to the `plugin-authoring` skill that ships with Claude Code. That skill holds the hook API and its types. Mod Kit holds how Claude itself draws, so a mod can match it. When a page, the types and Mod Kit disagree, the types of the installed build win.

The skill opens with four steps to build a mod:

1. Read the one start page for the site: the band above the prompt, a pane, a theme, the footer chip with a status line or a toast, or a line in a reply or tool row. Each holds the host's frame, a skeleton, the rules that decide that site's review and the check steps. Any other site starts from the rules page.
2. Write the mod and its tests against the bundled types, with the README and license `claude plugin validate` asks for.
3. Check it in one call, with `mod-check.mjs`, until it passes.
4. Look at it once in the Desktop preview, light and dark, and fix what the picture or a diagnostic shows.

The full workflow, the 22 rules that decide most reviews, quick tables of steps and text roles, and the theme rules live in `builds-and-rules.md`. Screenshots of the desktop app, light and dark, and of the terminal still settle the look.

## Evidence labels

Every claim in the skill carries one label, so the assistant knows how far to trust it.

| Label | How it is known |
| --- | --- |
| `OBS` | Seen on screen, in a screenshot or a live run |
| `HARNESS` | Drawn by the desktop app's own code on a test page, outside the app, and measured |
| `CODE` | Read in the build named |
| `DOC` | Stated by Anthropic's pages, the bundled skill or its engine types, and not measured |
| `MOD` | Stated in a community mod's source or README at the commit named, and not measured |
| `INF` | Inferred from code or records |
| `UNVERIFIED` | Inferred, or stated and never seen where a look rests on it |

Each value names its build. Initial measurements ran on Claude Desktop 5.11492.5 with Claude Code 2.1.325, and tokens, engine values, spot checks and the Desktop preview were re-measured on Claude Desktop 6.28899.6 with Claude Code 2.1.330 and 2.1.332. Later reads of the renderer of Claude Desktop 18.19841.1.0 (CODE) and of the Claude Code 2.1.332 types (DOC) cover which transcript rows reach a mod, what Desktop already shows by topic, and the rows of agents, workflows and child sessions; nothing on that build was seen on screen. On Claude Desktop 18.57950.1.0 the design tokens and stylesheet selectors were compared with the earlier builds, and each single-color token was resolved in a browser, light and dark (HARNESS); the start pages' skeletons pass the checks on Claude Code 2.1.341. Claude Desktop 19.9903.1.0 was only run through the Desktop preview, which reads it and reproduces the README's two band pictures pixel for pixel; its tokens were not compared.

## The reference pages

The skill keeps a compact router index in `SKILL.md` (about 9 KB, with the one-call check and the one-call preview) and its full detail in 27 pages under [references/](../../skills/mod-native-guide/references/). The assistant opens only the page a task needs.

| Page | Holds |
| --- | --- |
| `start-band.md`, `start-pane.md`, `start-theme.md`, `start-footer.md`, `start-transcript.md` | One start page per site: the host's frame, a skeleton that passes the checks, the rules that decide that site's review and the check steps |
| `builds-and-rules.md` | Measured builds, evidence labels, the 22 review rules, spacing/text/color quick tables, and theme changes |
| `desktop-preview.md` | Running `scripts/desktop-preview/preview.mjs`, `preview-<mode>.json` wire/DOM diagnostics, and test triggers |
| `verification-and-probe.md` | `mod-check.mjs` and its parts (`validate`/`test`/`tsc`/`check-mod-colors.js`), `mod-drift.mjs`, `scripts/probe/` payload capture, and live screenshot steps |
| `doc-only.md` | What Anthropic's mods pages add to the bundled skill, and where a page and a measurement disagree |
| `traps.md` | Places where the types promise one look and the app draws another |
| `recipes.md` | Meters, tooltips, sections, rows, cards, toggles, fields, the footer chip and empty states |
| `desktop-tokens.md`, `desktop-elements.md`, `desktop-sites.md` | The desktop app's sizes and colors, what each element becomes there, and each site |
| `harness-measurements.md`, `native-screens.md` | What trees and native controls measure on the desktop app |
| `native-components.md`, `native-catalog.md`, `native-forms.md` | The native controls to imitate |
| `codetab-surfaces.md`, `composer-and-pr.md` | What sits beside a mod in the Code tab |
| `engine-behaviour.md`, `api-behaviour.md`, `mounts-and-transcript.md` | When a site redraws, its limits, and how transcript rows are framed |
| `agents-and-sessions.md` | What a mod receives when it tracks subagents, Workflow runs and child sessions |
| `terminal.md` | The terminal side: elements, themes and the CLI's own conventions |
| `themes.md` | What three published theme mods do beyond the bundled guide, and a checklist before shipping a theme |

The pages were written in the repository where the measurements were taken. `themes.md` combines Anthropic's `theme-examples`, other published theme mods (`DOC` and `MOD`, not measured) and `OBS` and `CODE` checks from one theme built on Claude Desktop 6.28899.6 with Claude Code 2.1.330. Where they name "the owner" or "the project checks", read your own project's reviewer and checks.

## The audit

The agent `mod-auditor` lives in [agents/mod-auditor.md](../../agents/mod-auditor.md). It can read and search files and nothing else.

Given one mod folder, it reads the skill, then the mod's manifest, hook registration, modules, types and tests. It checks:

1. That the mod loads: module names and the static reading rules.
2. State and redraw: state kept where the host can redraw it, and no redraw faster than the data.
3. Each of the skill's 22 rules.
4. The tree limits of the desktop app.
5. Themes, when the mod sets one.
6. Theme hooks and shaders, when the mod sets a theme: pointer target size, timer cleanup, glass blur and shader redraw limits.
7. APIs that were removed or renamed in the build named.
8. Lifecycle and keys, when the mod tracks agents, Workflow runs or sessions: ids that repeat, state left after a clear, unguarded walks of a parent graph and repeated writes for one event.
9. States and motion: motion restarted by each redraw, and a state told by color alone.
10. Native twins: each topic the mod draws, looked up in the topic index of what Desktop already shows.

It returns its findings ranked most serious first, each with its file, line, rule and evidence label, plus one `preview.mjs` command to check bounds and layout diagnostics next. It ends with what it could not judge from source, which always includes how the mod looks.
