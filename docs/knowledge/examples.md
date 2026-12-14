---
type: knowledge
summary: "Case studies of nine real Claude Code mods built with Mod Kit: five active installable mods in V-Songbird/mod-works (usage-ribbon, git-pane, agents-pane, loom/Telar, fossil-dig), two retired mod-works studies (decision-guard, task-note-keeper), and two archived Foundry 1.x mods (V-Songbird/hush 2.13.1 and V-Songbird/foreman 4.9.0)."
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

# Built with Mod Kit: case studies

These nine Claude Code mods were built with Mod Kit and directly shaped its recipes, traps and checks. Together they cover every Claude Code mod surface: status bands above the prompt, side panes with footer chips, transcript row folding, full backdrop themes with GPU shaders, pixel art and procedural sound, a safety notice band, and a headless hook-only mod.

Five active mods are published and installable from the [`V-Songbird/mod-works`](https://github.com/V-Songbird/mod-works) marketplace (`usage-ribbon`, `git-pane`, `agents-pane`, `loom` — originally *Telar* — and `fossil-dig`). Four earlier mods are kept here as design case studies because they demonstrate distinct surfaces and contributed measured rules to Mod Kit: `decision-guard` and `task-note-keeper` (retired from `mod-works`), plus two archived Foundry 1.x repositories ([`V-Songbird/hush`](https://github.com/V-Songbird/hush) 2.13.1 and [`V-Songbird/foreman`](https://github.com/V-Songbird/foreman) 4.9.0), whose non-UI duties now live in [Foundry 2.0](https://github.com/V-Songbird/foundry).

*Real renders of two bands built with Mod Kit are in the [README](../../README.md#what-does-it-do), and light-and-dark renders of all five active mods live in the [mod-works README](https://github.com/V-Songbird/mod-works#readme).*

To try any active mod in Claude Code:

```text
/plugin marketplace add V-Songbird/mod-works
/plugin install git-pane@mod-works
```

Swap `git-pane` for `usage-ribbon`, `agents-pane`, `loom` or `fossil-dig`.

This page shows what you can build and how Mod Kit works on real codebases. It is not a controlled benchmark of Mod Kit itself; see [What these examples prove](#what-these-examples-prove) and [Mod Kit benchmarks](benchmarks.md).

## Contents

- [At a glance](#at-a-glance)
- [usage-ribbon: above-prompt telemetry band](#usage-ribbon-above-prompt-telemetry-band)
- [git-pane: interactive Git side pane and commit graph](#git-pane-interactive-git-side-pane-and-commit-graph)
- [agents-pane: multi-tab agent observability pane with replay](#agents-pane-multi-tab-agent-observability-pane-with-replay)
- [loom (Telar): generative backdrop theme, GPU shader and sound](#loom-telar-generative-backdrop-theme-gpu-shader-and-sound)
- [fossil-dig: pixel-art dig backdrop and collection pane](#fossil-dig-pixel-art-dig-backdrop-and-collection-pane)
- [decision-guard (retired): event-driven safety band](#decision-guard-retired-event-driven-safety-band)
- [task-note-keeper (retired): headless behavioral mod](#task-note-keeper-retired-headless-behavioral-mod)
- [hush (Foundry 1.x): desktop transcript progress compactor](#hush-foundry-1x-desktop-transcript-progress-compactor)
- [foreman (Foundry 1.x): live roadmap side pane](#foreman-foundry-1x-live-roadmap-side-pane)
- [What these examples prove](#what-these-examples-prove)

## At a glance

| Mod | Status & source | Claude Code site | Key APIs & elements | Mod Kit capability proven |
| --- | --- | --- | --- | --- |
| [`usage-ribbon`](#usage-ribbon-above-prompt-telemetry-band) | Active · [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) (v1.8.0) | `AbovePrompt` band, `$.ui.toast` | `Box`, `Text`, `Button`, lifted hover cards, `prompt.edit` | 6 px thin meters, 5-segment pill, `ThemeKey` contrast, Desktop + narrow-terminal parity |
| [`git-pane`](#git-pane-interactive-git-side-pane-and-commit-graph) | Active · [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) (v0.1.1) | `Pane` + `SessionMode` chip | `Svg`, `Input`, `Button`, `$.prompt.fill`, `$.agent.spawn` | Native-twin discipline, opaque dock hover card, straight-line SVG lanes, responsive terminal glyphs |
| [`agents-pane`](#agents-pane-multi-tab-agent-observability-pane-with-replay) | Active · [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) (v0.1.0) | `Pane` + `SessionMode` chip | `Svg`, `Select`, `Input`, `$.agent.list`, `journal.jsonl` | Multi-tab pane, accessible status encoding, `prefers-reduced-motion` fallback, lifecycle reset |
| [`loom` (*Telar*)](#loom-telar-generative-backdrop-theme-gpu-shader-and-sound) | Active · [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/loom) (v0.1.38) | `$.theme.set` (`Backdrop`), `$.ui.status` | `Shader`, `Svg`, `makeColors`, `sound`, `ui.pointer` | Validator-guided shader budgeting, `values`-only updates, `composer` pinning, OKLCH contrast check |
| [`fossil-dig`](#fossil-dig-pixel-art-dig-backdrop-and-collection-pane) | Active · [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/fossil-dig) (v0.2.0) | `$.theme.set` (`Backdrop`), `Pane`, `$.ui.status` | `Svg` pixel canvas, `prompt.edit`, `$.store`, `$.ui.open`, `$.command.register` | Run-length-encoded SVG budgeting, veil-clear backdrop layout, `ThemeKey` collection pane, `/clear` persistence |
| [`decision-guard`](#decision-guard-retired-event-driven-safety-band) | Retired from `mod-works` | `AbovePrompt` band | `Box`, `Text`, `Button`, `prompt.submit`, `$.model.complete` | Zero-noise idle state, primary/secondary action hierarchy, `columnGap` spacing, fail-open guard |
| [`task-note-keeper`](#task-note-keeper-retired-headless-behavioral-mod) | Retired from `mod-works` | None (hooks only) | `tool.call`, `turn.step` | Native-first restraint: solving a workflow need with zero UI chrome |
| [`hush`](#hush-foundry-1x-desktop-transcript-progress-compactor) | Archived · [`V-Songbird/hush`](https://github.com/V-Songbird/hush) (v2.13.1) | `AssistantMessage` transcript row | `Box`, `Text`, `Button`, `$.store`, `session.append` | Shape-based transcript folding, native row boundaries, sibling error ink beside `Button` |
| [`foreman`](#foreman-foundry-1x-live-roadmap-side-pane) | Archived · [`V-Songbird/foreman`](https://github.com/V-Songbird/foreman) (v4.9.0) | `Pane` + `SessionMode` chip | `Box`, `Text`, `Button`, `Input`, `$.prompt.fill`, `$.prompt.submit` | Read-only ledger pane, minimized `widget` placement, collapsible sections, translucent rim & swatch traps |

## usage-ribbon: above-prompt telemetry band

**Source & install:** [`V-Songbird/mod-works/usage-ribbon`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) · `/plugin install usage-ribbon@mod-works`

**What it builds.** A slim live status band docked directly above Claude Code's composer, showing plan usage left and reset times (7-day, 5-hour or spend windows), prompt-cache warm/cold countdown, an auto-compact switch (`○`/`◉`) that runs `/compact` at 55 idle minutes when context exceeds 100k tokens, a manual compact button (`⇊`) that activates above 350k tokens with structured summary instructions, and a 5-segment interactive effort pill (`Alt+1`–`Alt+5` shortcuts, including Windows Desktop glyph handling). It speaks English and Spanish via a typed `STRINGS` map and never calls a model except when the user explicitly compacts.

**How Mod Kit works here.**

- **Measured band recipes:** `usage-ribbon` established Mod Kit's 6 px thin meter (`THIN = 0.3`), the 5-segment effort pill (`key="effort-bars"`), and lifted Desktop hover cards in [recipes.md](../../skills/mod-native-guide/references/recipes.md) and [native-screens.md](../../skills/mod-native-guide/references/native-screens.md).
- **ThemeKey-first colors with explicit allow-list:** Standard labels, borders and danger figures paint with typed `ThemeKey`s (`text`, `promptBorder`, `error`), while the untyped Desktop meter fill (`rate_limit_fill`) and the two warning/danger meter fills (`#fab219`, `#d03b3b`) carry explicit entries in the color checker's allow-list because no typed theme key reaches them.
- **Desktop and terminal parity:** On Desktop it stays on a compact single row (`41% · 4d 5h`) with lifted hover cards; in terminals narrower than 78 columns it stacks each window under a `Usage` label and spells out `41% left`.
- **Verified on screen (`OBS`, Desktop 5.11492.5):** Measured in both light (`#f3f3f3` band, 40 px high, 8 px above composer) and dark (`#252525` band) modes, plus Windows Terminal, alongside automated `band`, `cache`, `auto-compact` and `effort` tests.

## git-pane: interactive Git side pane and commit graph

**Source & install:** [`V-Songbird/mod-works/git-pane`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) · `/plugin install git-pane@mod-works`

**What it builds.** A docked side pane (opened from a **Git** chip in `SessionMode` or `/git-pane`, hidden outside Git repositories) showing the current branch, upstream ahead/behind counts, tracked/staged/untracked totals, interactive **Stage** and **Unstage** lists, conflict detection for merge, rebase, cherry-pick, revert and `git am`, hierarchical branch folders with persistent cross-worktree favorites, a searchable/filterable commit history with an interactive lane graph, expandable commit detail cards, inline **Rename** and **Fetch**, Haiku-driven **Commit**, and safe `$.prompt.fill` instructions for pull, push, PR creation, merge, rebase, undo and reset. Every Git shorthand label (`↑2 ↓1`, `UU`, `Merge in progress`) answers a click by prefilling a read-only explanation prompt. It speaks English and Spanish.

**How Mod Kit works here.**

- **Native-twin discipline:** Desktop's native **Changes** panel already draws file diffs, so `git-pane` deliberately draws no diff view. Instead it adds what Desktop lacks: staged vs. unstaged separation, branch trees, commit-lane history, commit cards and conflict guidance.
- **Real traps caught on Desktop 5.11492.5 (`OBS`):**
  1. *Transparent dock hover cards:* A bordered hover card in a dock pane without a solid background let commit rows, inputs and lane lines bleed through. Adding the allow-listed untyped key `backgroundColor="composerSidebarBackground"` and keyed rows fixed it, proved on screen in both light and dark captures ([native-screens.md](../../skills/mod-native-guide/references/native-screens.md)).
  2. *SVG lane beading:* Straight vertical lane segments written as collinear cubic Bézier curves drew brighter 2 px beads at row boundaries. Replacing collinear cubics with straight lines eliminated the joints, reproduced to the pixel in Mod Kit's harness and confirmed on screen.
- **Responsive Desktop and terminal rendering:** Draws vector lanes (`Svg`) on Desktop and matching box-drawing glyphs (`●`, `○`, `│`, `┆`, `╮`, `╯`) in the terminal, stepping cleanly across three width tiers (`48+`, `32–47` and `<32` columns).

## agents-pane: multi-tab agent observability pane with replay

**Source & install:** [`V-Songbird/mod-works/agents-pane`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) · `/plugin install agents-pane@mod-works`

**What it builds.** A read-only side pane (opened from an **Agents** `SessionMode` chip once a session spawns helpers, or via `/agents-pane`) that unifies subagents, teammates, workflow runs (reading undocumented `journal.jsonl` files defensively) and child sessions across four tabs: **Overview**, **Messages**, **Agents** and **Graph**. Users can search messages, inspect any agent's prompt, answer, model, phase and token counts, and step through inter-agent communication with **Previous**, **Next**, **Play** and **Live** replay controls. On Desktop, each agent is represented by a small pixel-art creature whose headpiece tells its kind (antenna for subagent/teammate, ears for workflow agent, hat for child session, crown for the main session) and whose pose shows its state. It speaks English and Spanish and never calls a model.

**How Mod Kit works here.**

- **Complements rather than duplicates native UI:** Desktop's native Background tasks card already tracks workflow progress; `agents-pane` adds each agent's prompt, answer, inter-agent message log, parent-child graph with replay, and child sessions.
- **Accessible state and motion rules:** Every list row pairs its pixel creature with a text status mark (`●`, `○`, `✓`, `✕`, `–`) so no state depends on color or artwork alone. Under `prefers-reduced-motion`, animations stop; in the terminal, faces fall back cleanly to ASCII (`[o_o]`, `[^_^]`, `[x_x]`, `[-_-]`).
- **Lifecycle and payload hardening:** Follows Mod Kit's audit checks for repeating IDs, clean resets on `/clear` and conversation resume, bounded retention (300 agents, 200 messages) and defensive reads of undocumented workflow files ([agents-and-sessions.md](../../skills/mod-native-guide/references/agents-and-sessions.md)).

## loom (Telar): generative backdrop theme, GPU shader and sound

**Source & install:** [`V-Songbird/mod-works/loom`](https://github.com/V-Songbird/mod-works/tree/main/loom) · `/plugin install loom@mod-works`

**What it builds.** A full `$.theme.set` mod (originally built as *Telar*, later renamed *Loom*) that weaves a backstrap loom behind the conversation in Claude Desktop and shows a thread/turn status line (`$.ui.status`) in the terminal. Each session gets a deterministic cloth from its seed across 16 pixel-art game themes and 4 textile, lace, nature and animal traditions, with OKLCH-harmonized dye sets and optional low-dose app color tinting (`makeColors`: 5–8% on surfaces, 2–4% on text, preserving native danger/success/warning semantics). While a turn runs, each tool call adds a loose weft thread that flutters in a GPU `claude-code/shader` until the reed beats it into the cloth at turn end. The backdrop responds immediately to pointer drags and plucks on the GPU, rests when idle, pairs with procedural Web Audio cues from a single pentatonic scale (shuttle pass, wooden tool tick, reed thud, compaction slide), and offers `/loom` controls for `on/off`, `motion`, `sound`, `colors` and `seed`.

**How Mod Kit works here.**

- **Directly authored Mod Kit's theme and shader playbook:** Building *Telar* / *Loom* on Claude Desktop 6.28899.6 and Claude Code 2.1.330 produced the field rules in [themes.md](../../skills/mod-native-guide/references/themes.md) and the shader checks in `mod-auditor`.
- **Validator-driven GPU cost budgeting:** During Telar/Loom development on Claude Code 2.1.330, `claude plugin validate` line-cost profiles guided early shader cuts from an estimated `2.76 ms` to `1.34 ms` (quarter-resolution buffer, single `scene` sample, linear ramps replacing `exp`/`pow`) and moved per-pixel pointer loops into a `1×128` buffer (`4.98 ms` at the frame cap down to `3.74 ms`, raising weak-GPU sharpness from `0.72` to `0.94`, all 2.1.330 validator estimates recorded in [themes.md](../../skills/mod-native-guide/references/themes.md)). Since v0.1.37 (current v0.1.38) the shader runs three dedicated simulation buffers (`strings` 256×32, `weave` 128×128, `inks` 1024×48) at 60 fps while active and rests when idle.
- **Real renderer traps turned into Mod Kit rules:**
  - Sending live turn progress via shader `values` instead of rebuilding the SVG source on every tool call (a changed SVG restarts the shader with a >= 1 s freeze).
  - Sharing constants between the still SVG and shader so the first-second still and reduced-motion picture match what the shader draws.
  - Using the renderer's reported `composer` box (never guessing a centered column when a sidebar or pane is open) to pin cloth motion still behind the frosted chat column (`blur: 6, opacity: 0.87`) and hide tiling seams there, after an earlier no-glass framed mode was tried and removed.
  - Sizing `ui.pointer` click targets larger than the renderer's `1/64` backdrop step (~15 pt on a 960 pt window) and checking figure-to-ground contrast `>= 2.5` in both light and dark mode by script.
  - Isolating `sound` and `/loom` command registration into separate `try` blocks so a build without sound still loads the theme and commands.

## fossil-dig: pixel-art dig backdrop and collection pane

**Source & install:** [`V-Songbird/mod-works/fossil-dig`](https://github.com/V-Songbird/mod-works/tree/main/fossil-dig) · `/plugin install fossil-dig@mod-works`

**What it builds.** A pixel-art dig game drawn behind the conversation in Claude Desktop (dark night dune in dark mode, moonlight in light mode) paired with a `/fossils` collection pane and a terminal `$.ui.status` line. Every character typed into the prompt box (`prompt.edit`, counting length only—never storing what was written) uncovers a buried creature part across 10 layers; 10 prehistoric creatures split into 51 parts can be assembled into skeletons in a bronze/silver/gold trophy case, three biome sets, amber morphs and a 61-slot museum. The dig persists across sessions in `$.store`, sand slowly re-covers unfinished layers after idle time, and `/fossils off` restores the default app look while digging continues.

**How Mod Kit works here.**

- **Run-length-encoded SVG within tree budgets:** Instead of emitting thousands of `<rect>` nodes per pixel sprite, `hooks/pixel.ts` packs a `400×250` logical pixel canvas into one `<path>` of horizontal runs per ink class—keeping both backdrop and sprite rendering well inside Desktop's SVG node and character limits.
- **Glass-veil framing and native pane parity:** Positions the dig site clear of the frosted conversation veil (`backdrop.glass`), pairs it with a `ThemeKey`-styled `/fossils` `Pane` for the trophy case and biome sets, and falls back to a quiet `$.ui.status` line in the terminal.
- **Clean session lifecycle:** Persists finds before locking one find per session and resets active session state cleanly on `/clear`, backed by automated tests for drop rates, endgame progression, pixel path encoding and session lifecycle.

## decision-guard (retired): event-driven safety band

**Status:** Retired from `mod-works`; kept here as a reference for native notice bands (its preview render appears in the [README](../../README.md#what-does-it-do)).

**What it built.** A quiet guard for the next-step question box Claude Desktop shows at the end of a turn. Whenever a user clicked one of that box's buttons in under 5 seconds—faster than the reply could be read—`decision-guard` asked Haiku (capped at 200 output tokens) whether the selection approved a high-stakes action such as billing, security, data deletion, publishing or deployment. If so, it held the reply and showed an `AbovePrompt` band explaining what the decision would change, with two clear choices: **Wait while you read (Recommended)** and **Continue**. Slower answers, typed replies, repeated warnings and model timeouts passed straight through.

**How Mod Kit worked here.**

- **Invisible until needed:** Rendered nothing during routine turns so the composer area stayed uncluttered.
- **Measured notice layout:** Placed `<Text>` followed only by `<Button>` controls as direct children of `AbovePrompt` so Desktop rendered it as a native notice, pairing a `primary` / `secondary` button hierarchy with explicit `columnGap` spacing and pure `ThemeKey` ink and surfaces—zero raw hex colors and zero touching controls in light or dark mode.
- **Safe failure mode:** Followed Mod Kit's non-blocking discipline: ignored app action buttons and mid-turn dialogs, bounded the judge call to an 8 s timeout, and let the reply through on failure, timeout or invalid JSON.

## task-note-keeper (retired): headless behavioral mod

**Status:** Retired from `mod-works`; kept here as an example of a zero-UI hook-only mod.

**What it built.** A minimal, UI-less mod (`hooks/register.ts` only). In projects that kept task notes as Markdown files in a `tasks` folder under `docs`, it counted successful `Write` and `Edit` tool calls since a task note was last written. After 15 edits without a checkpoint, it injected one hidden reminder asking the model to update the task note's checklist, changed files and next action, then reset the counter as soon as a task note was written. Projects without that folder were left untouched, with zero UI elements and zero model calls.

**How Mod Kit worked here.**

- **Native-first restraint:** Not every problem needs a band, a pane or a toast. `task-note-keeper` demonstrated the lightest end of the Claude Code mod spectrum: pure event hooks (`tool.call`, `turn.step`) with strict project scoping and zero visual clutter.

## hush (Foundry 1.x): desktop transcript progress compactor

**Source:** [`V-Songbird/hush`](https://github.com/V-Songbird/hush) *(archived Foundry 1.x repository, v2.13.1)*

An optional Claude Desktop mod that hooked `AssistantMessage` rows to fold older intermediate progress notes behind a single expandable line (`Show N progress messages` / `Ver N mensajes de avance`) while leaving the final answer, subagent replies and terminal untouched.

- **Mod Kit rules established:** Respecting unasked native rows ([mounts-and-transcript.md](../../skills/mod-native-guide/references/mounts-and-transcript.md)), returning `text: ''` to drop hidden rows cleanly, and placing colored error counts as a sibling `<Text color="error">` beside a dim `plain` `Button` because Desktop ignores nested ink inside buttons. Supported directly by `preview.mjs --site transcript`.

## foreman (Foundry 1.x): live roadmap side pane

**Source:** [`V-Songbird/foreman`](https://github.com/V-Songbird/foreman) *(archived Foundry 1.x repository, v4.9.0)*

A read-only live roadmap side pane opened from a **Roadmap** `SessionMode` chip, with collapsible status sections, instant search, a minimized `widget` summary view and safe `$.prompt.fill` / `$.prompt.submit` actions.

- **Mod Kit rules established (`OBS`, Desktop 4.16336 & 5.11492.5):** Proved that pairing translucent `borderColor` and `backgroundColor` (`promptBorder`) doubles alpha at the rim ([recipes.md](../../skills/mod-native-guide/references/recipes.md) 1–2, [native-screens.md](../../skills/mod-native-guide/references/native-screens.md)), replaced subpixel-fringed `<Text>■ </Text>` legend glyphs with rounded `Svg` swatches (recipe 14), and shaped the reusable collapsible-section, search, footer and detail-card pane recipes (recipes 6–9, 15 and 17).

## What these examples prove

These nine mods demonstrate two things:

1. **Surface coverage:** Mod Kit's rules, recipes, preview and audit apply across the entire Claude Code mod platform—`AbovePrompt` bands, `Pane` + `SessionMode` workflows, `AssistantMessage` transcript compaction, `$.theme.set` shaders, pixel backdrops and sound, and headless hook-only mods—on both Desktop (light and dark) and terminal.
2. **Feedback loop in practice:** Many of Mod Kit's concrete rules (dock hover card opacity, SVG lane joints, translucent border doubling, shader frame budgeting, run-length-encoded SVG sprites, transcript row boundaries) came directly from building, auditing and screenshotting these mods.

What these case studies do **not** replace is a controlled with-and-without comparison. Controlled runs comparing the same six mod requests built with and without Mod Kit are recorded—with their wins, costs and losses—in [Mod Kit benchmarks](benchmarks.md).
