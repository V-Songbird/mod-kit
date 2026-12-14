---
type: knowledge
summary: "What Mod Kit's skill and agent hold and do: how the skill is loaded, its evidence labels, its reference pages, and what the mod-auditor agent checks; read to predict what Mod Kit adds to a session or before changing the skill or the agent."
related_files:
  - README.md
  - SECURITY.md
  - assets/comparison.png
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
- [What Mod Kit ships](#what-mod-kit-ships)
- [The skill](#the-skill)
- [Evidence labels](#evidence-labels)
- [The reference pages](#the-reference-pages)
- [The audit](#the-audit)

A mod is a plugin that draws inside Claude Code: a band above the prompt, a pane beside the chat, a footer chip, a toast, a transcript line or a theme. The bundled types say what each element accepts, but not how Claude Desktop or the terminal actually draws it. Mod Kit fills that gap with measured rules, a local light-and-dark preview, one-command source checks and a read-only audit agent.

Mod Kit has no hooks and no settings, so nothing runs unless you or the assistant starts it. For the exact local processes each script runs, what stays on your machine, and Claude Code's own telemetry controls, see [SECURITY.md](../../SECURITY.md#what-mod-kit-runs).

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

To see nine real mods built across every Claude Code surface—five active and installable from [mod-works](https://github.com/V-Songbird/mod-works) plus four retired or archived case studies—read [Built with Mod Kit: case studies](examples.md).

Why it helps:

- **Native by default.** The assistant reaches for the element and `ThemeKey` the app uses, not a lookalike.
- **Measured, not guessed.** Each rule says whether it was seen on screen, drawn in the harness, read in the build or only documented.
- **The traps, written down.** A catalog of places where the types promise one look and the app draws another.
- **An audit before you share.** A read-only agent checks one mod and reports each finding with its file, line, rule and evidence label.

## What Mod Kit ships

| Part | Role |
| --- | --- |
| `mod-native-guide` skill ([`skills/mod-native-guide/SKILL.md`](../../skills/mod-native-guide/SKILL.md)) | Loaded automatically when a task touches mod UI. Holds the build workflow, start pages per surface, 22 review rules, recipes and traps for Desktop and terminal. |
| `mod-auditor` agent ([`agents/mod-auditor.md`](../../agents/mod-auditor.md)) | Read-only subagent with `mod-native-guide` preloaded. Audits one mod folder against a 10-point checklist and never edits files. |
| `/mod-kit:check` ([`skills/check/SKILL.md`](../../skills/check/SKILL.md)) & `scripts/mod-check.mjs` | Runs `claude plugin validate`, `claude plugin test`, theme-color checks (`scripts/check-mod-colors.js`), look/theme lints and `tsc` in one call, returning one report (`--json` for the assistant) with file, line, rule and fix. Pre-authorized via `allowed-tools`; reads source only. |
| `/mod-kit:preview` ([`skills/preview/SKILL.md`](../../skills/preview/SKILL.md)) & `scripts/desktop-preview/preview.mjs` | Draws a mod or theme using the Claude Desktop renderer installed on your machine, in light and dark mode on `127.0.0.1`, saving PNGs and layout/contrast diagnostics. Pre-authorized via `allowed-tools`; Desktop only, never the terminal. |
| Maintenance & diagnostic scripts | Opt-in local helpers run only when started explicitly: `scripts/mod-drift.mjs` (Desktop, engine types and docs drift detector), `scripts/probe/` (opt-in probe mod and `read.mjs` reader for payload shapes), and `scripts/transcript-rows.mjs` (session JSONL row counter). |

### What the Desktop preview can render

- **Live mod folders:** Loads a mod directly through local `claude -p` with no model turn (0 tokens), presses controls (`--press`), opens hover cards (`--hover`), plays a `Shader` in the app's worker, and reports wire or DOM traps such as touching buttons, overflow or low contrast.
- **Animations and video:** Captures one PNG per timestamp of an animation, and exports video when `ffmpeg` is installed.
- **Stateful tests (`--test`):** Runs a mod's test file and draws every tree it mounts in light and dark mode, producing a contact sheet and optional side-by-side pair crops (`--pair`). When the test fires triggers—compactions, turns or tool calls—the sheet lists every resulting tree, theme change and transcript row in order (or notes "no visible effect"). The preview adds no conversation of its own; each trigger carries only what the test writes.
- **Transcript row mods (`--site transcript`):** Feeds rows from a JSON file or a real session JSONL to the mod in order and draws the whole column—rows the mod drew, rows it left alone, rows it missed the timer on, and native rows Desktop never sends to mods (drawn as plain stand-ins).

Some things still require the real app: the outer window around the chat, `Client` frames, sound, display scaling and the terminal. Real screenshots settle how a mod looks.

## The skill

The skill `mod-native-guide` lives in [skills/mod-native-guide/SKILL.md](../../skills/mod-native-guide/SKILL.md). Claude Code loads it when a task matches its description: designing, building, restyling or auditing anything a mod draws.

It pairs with the `plugin-authoring` skill bundled with Claude Code. That skill covers the hook API and its types; Mod Kit covers how Claude Desktop and the terminal actually draw. When a doc page, the types and Mod Kit disagree, the installed build's `claude-code.d.ts` wins.

The skill opens with four steps to build a mod:

1. Read the one start page for the site: the band above the prompt, a pane, a theme, the footer chip with a status line or a toast, or a line in a reply or tool row. Each holds the host's frame, a skeleton, the rules that decide that site's review and the check steps. Any other site starts from the rules page.
2. Write the mod and its tests against the bundled types, with the README and license `claude plugin validate` requires.
3. Check it in one call with `mod-check.mjs` until it passes.
4. Inspect it once in the Desktop preview, light and dark, and fix what the picture or a diagnostic shows.

The full workflow, the 22 rules that decide most reviews, quick tables of steps and text roles, and the theme rules live in `builds-and-rules.md`. Real screenshots of Claude Desktop (light and dark) and the terminal still settle the look.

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

Each value names its build. Initial measurements ran on Claude Desktop 5.11492.5 with Claude Code 2.1.325, and tokens, engine values, spot checks and the Desktop preview were re-measured on Claude Desktop 6.28899.6 with Claude Code 2.1.330 and 2.1.332. Later reads of the renderer of Claude Desktop 18.19841.1.0 (`CODE`) and of the Claude Code 2.1.332 types (`DOC`) cover which transcript rows reach a mod, what Desktop already shows by topic, and the rows of agents, workflows and child sessions; nothing on that build was seen on screen. On Claude Desktop 18.57950.1.0 the design tokens and stylesheet selectors were compared with the earlier builds, and each single-color token was resolved in a browser, light and dark (`HARNESS`); the start pages' skeletons pass the checks on Claude Code 2.1.341. Claude Desktop 19.9903.1.0 was run through the Desktop preview, which reads it and reproduces the README's two band pictures pixel for pixel; its tokens were not compared.

## The reference pages

The skill keeps a compact router index in `SKILL.md` (about 10 KB, with the one-call check and the one-call preview) and its full detail in 27 pages under [references/](../../skills/mod-native-guide/references/). The assistant opens only the page a task needs.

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

`themes.md` combines Anthropic's `theme-examples`, published theme mods (`DOC` and `MOD`, not measured) and `OBS` and `CODE` checks from a theme built on Claude Desktop 6.28899.6 with Claude Code 2.1.330.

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
