---
type: knowledge
summary: "Case studies of eight real Claude Code mods built with Mod Kit: six installable mods in V-Songbird/mod-works (usage-ribbon, decision-guard, git-pane, agents-pane, loom/Telar, task-note-keeper) and two archived Foundry 1.x mods (V-Songbird/hush 2.13.1 and V-Songbird/foreman 4.9.0)."
related_files:
  - README.md
  - assets/showcase.svg
  - docs/knowledge/how-it-works.md
  - docs/knowledge/benchmarks.md
  - skills/mod-native-guide/references/recipes.md
  - skills/mod-native-guide/references/native-screens.md
  - skills/mod-native-guide/references/themes.md
  - skills/mod-native-guide/references/mounts-and-transcript.md
  - skills/mod-native-guide/references/agents-and-sessions.md
---

# Built with Mod Kit: case studies

These eight Claude Code mods were built with Mod Kit and directly shaped its recipes, traps and checks. Together they cover every Claude Code mod surface: status bands above the prompt, side panes with footer chips, transcript row folding, a full backdrop theme with a GPU shader and procedural sound, a safety guard, and a headless hook-only mod.

Six active mods are published and installable from the [`V-Songbird/mod-works`](https://github.com/V-Songbird/mod-works) marketplace (`usage-ribbon`, `decision-guard`, `git-pane`, `agents-pane`, `loom` — originally *Telar* — and `task-note-keeper`). Two come from archived public Foundry 1.x repositories ([`V-Songbird/hush`](https://github.com/V-Songbird/hush) 2.13.1 and [`V-Songbird/foreman`](https://github.com/V-Songbird/foreman) 4.9.0), kept here because they demonstrate transcript folding and live roadmap panels and contributed measured rules to Mod Kit. Their non-UI duties, output compression and the `ROADMAP.jsonl` task ledger, now live in [Foundry 2.0](https://github.com/V-Songbird/foundry).

<p align="center"><img src="../../assets/showcase.svg" alt="Overview of real Claude Code mod archetypes built with Mod Kit: usage-ribbon AbovePrompt band, git-pane side pane with SVG commit lanes, loom generative GPU shader backdrop theme, hush Desktop transcript progress compactor, foreman live roadmap side pane, and agents-pane pixel crew with decision-guard safety band." width="760"></p>

*Illustrative overview. Real renders of each installable mod are in the [mod-works README](https://github.com/V-Songbird/mod-works#readme).*

To try any active mod yourself in Claude Code:

```text
/plugin marketplace add V-Songbird/mod-works
/plugin install git-pane@mod-works
```

Or install any mod in one step on Claude Code 2.1.275 or later:

```text
/plugin install loom --marketplace V-Songbird/mod-works
```

This page shows what you can build and how Mod Kit works on real codebases. It is not a controlled benchmark of Mod Kit itself; see [What these examples prove](#what-these-examples-prove) and [Mod Kit benchmarks](benchmarks.md).

## Contents

- [At a glance](#at-a-glance)
- [usage-ribbon: above-prompt telemetry band](#usage-ribbon-above-prompt-telemetry-band)
- [decision-guard: event-driven safety band](#decision-guard-event-driven-safety-band)
- [git-pane: interactive Git side pane and commit graph](#git-pane-interactive-git-side-pane-and-commit-graph)
- [agents-pane: multi-tab agent observability pane with replay](#agents-pane-multi-tab-agent-observability-pane-with-replay)
- [loom (Telar): generative backdrop theme, GPU shader and sound](#loom-telar-generative-backdrop-theme-gpu-shader-and-sound)
- [hush (Foundry 1.x): desktop transcript progress compactor](#hush-foundry-1x-desktop-transcript-progress-compactor)
- [foreman (Foundry 1.x): live roadmap side pane](#foreman-foundry-1x-live-roadmap-side-pane)
- [task-note-keeper: headless behavioral mod](#task-note-keeper-headless-behavioral-mod)
- [What these examples prove](#what-these-examples-prove)

## At a glance

| Mod | Source | Claude Code site | Key APIs & elements | Mod Kit capability proven |
| --- | --- | --- | --- | --- |
| [`usage-ribbon`](#usage-ribbon-above-prompt-telemetry-band) | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) (v1.8.0) | `AbovePrompt` band, `$.ui.toast` | `Box`, `Text`, `Button`, lifted hover cards, `prompt.edit` | 6 px thin meters, 5-segment pill, `ThemeKey` contrast, Desktop + narrow-terminal parity |
| [`decision-guard`](#decision-guard-event-driven-safety-band) | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/decision-guard) (v0.1.0) | `AbovePrompt` band | `Box`, `Text`, `Button`, `prompt.submit`, `$.model.complete` | Zero-noise idle state, primary/secondary action hierarchy, `columnGap` spacing, fail-open guard |
| [`git-pane`](#git-pane-interactive-git-side-pane-and-commit-graph) | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) (v0.1.0) | `Pane` + `SessionMode` chip | `Svg`, `Input`, `Button`, `$.prompt.fill`, `$.agent.spawn` | Native-twin discipline, opaque dock hover card, straight-line SVG lanes, responsive terminal glyphs |
| [`agents-pane`](#agents-pane-multi-tab-agent-observability-pane-with-replay) | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) (v0.1.0) | `Pane` + `SessionMode` chip | `Svg`, `Select`, `Input`, `$.agent.list`, `journal.jsonl` | Multi-tab pane, accessible status encoding, `prefers-reduced-motion` fallback, lifecycle reset |
| [`loom` (*Telar*)](#loom-telar-generative-backdrop-theme-gpu-shader-and-sound) | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/loom) (v0.1.37) | `$.theme.set` (`Backdrop`), `$.ui.status` | `Shader`, `Svg`, `makeColors`, `sound`, `ui.pointer` | Validator-guided shader budgeting, `values`-only updates, `composer` pinning, OKLCH contrast check |
| [`hush`](#hush-foundry-1x-desktop-transcript-progress-compactor) | [`V-Songbird/hush`](https://github.com/V-Songbird/hush) *(archived, v2.13.1)* | `AssistantMessage` transcript row | `Box`, `Text`, `Button`, `$.store`, `session.append` | Shape-based transcript folding, native row boundaries, sibling error ink beside `Button` |
| [`foreman`](#foreman-foundry-1x-live-roadmap-side-pane) | [`V-Songbird/foreman`](https://github.com/V-Songbird/foreman) *(archived, v4.9.0)* | `Pane` + `SessionMode` chip | `Box`, `Text`, `Button`, `Input`, `$.prompt.fill`, `$.prompt.submit` | Read-only ledger pane, minimized `widget` placement, collapsible sections, translucent rim & swatch traps |
| [`task-note-keeper`](#task-note-keeper-headless-behavioral-mod) | [`mod-works`](https://github.com/V-Songbird/mod-works/tree/main/task-note-keeper) (v0.1.0) | None (hooks only) | `tool.call`, `turn.step` | Native-first restraint: solving a workflow need with zero UI chrome |

## usage-ribbon: above-prompt telemetry band

**Source & install:** [`V-Songbird/mod-works/usage-ribbon`](https://github.com/V-Songbird/mod-works/tree/main/usage-ribbon) · `/plugin install usage-ribbon --marketplace V-Songbird/mod-works`

**What it builds.** A slim live status band docked directly above Claude Code's composer, showing plan usage left and reset times (7-day, 5-hour or spend windows), prompt-cache warm/cold countdown, an auto-compact switch (`○`/`◉`) that runs `/compact` at 55 idle minutes when context exceeds 100k tokens, a manual compact button (`⇊`) that activates above 350k tokens with structured summary instructions, and a 5-segment interactive effort pill (`Alt+1`–`Alt+5` shortcuts, including Windows Desktop glyph handling). It speaks English and Spanish via a typed `STRINGS` map and never calls a model except when the user explicitly compacts.

**How Mod Kit works here.**

- **Measured band recipes:** `usage-ribbon` established Mod Kit's 6 px thin meter (`THIN = 0.3`), the 5-segment effort pill (`key="effort-bars"`), and lifted Desktop hover cards in [recipes.md](../../skills/mod-native-guide/references/recipes.md) and [native-screens.md](../../skills/mod-native-guide/references/native-screens.md).
- **ThemeKey-first colors with explicit allow-list:** Standard labels, borders and danger figures paint with typed `ThemeKey`s (`text`, `promptBorder`, `error`), while the untyped Desktop meter fill (`rate_limit_fill`) and the two warning/danger meter fills (`#fab219`, `#d03b3b`) carry explicit entries in the color checker's allow-list because no typed theme key reaches them.
- **Desktop and terminal parity:** On Desktop it stays on a compact single row (`41% · 4d 5h`) with lifted hover cards; in terminals narrower than 78 columns it stacks each window under a `Usage` label and spells out `41% left`.
- **Verified on screen (`OBS`, Desktop 5.11492.5):** Measured in both light (`#f3f3f3` band, 40 px high, 8 px above composer) and dark (`#252525` band) modes, plus Windows Terminal, alongside automated `band`, `cache`, `auto-compact` and `effort` tests.

## decision-guard: event-driven safety band

**Source & install:** [`V-Songbird/mod-works/decision-guard`](https://github.com/V-Songbird/mod-works/tree/main/decision-guard) · `/plugin install decision-guard --marketplace V-Songbird/mod-works`

**What it builds.** A quiet guard for the next-step question box Claude Desktop shows at the end of a turn. Whenever a user clicks one of that box's buttons in under 5 seconds — faster than the reply can be read — `decision-guard` asks Haiku (capped at 200 output tokens) whether the selection approves a high-stakes action such as billing, security, data deletion, publishing or deployment. If so, it holds the reply and shows an `AbovePrompt` band explaining what the decision will change, with two clear choices: **Wait while you read (Recommended)** and **Continue**. Slower answers, typed replies, repeated warnings (tracked across the last 5 warnings) and model timeouts all pass straight through. It supports English and Spanish and adapts the Haiku explanation language to the user's interface language.

**How Mod Kit works here.**

- **Invisible until needed:** Renders nothing during routine turns so the composer area stays uncluttered.
- **Measured notice layout:** Places `<Text>` followed only by `<Button>` controls as direct children of `AbovePrompt` so Desktop renders it as a native notice, pairing a `primary` / `secondary` button hierarchy with explicit `columnGap` spacing and pure `ThemeKey` ink and surfaces — zero raw hex colors and zero touching controls in light or dark mode.
- **Safe failure mode:** Follows Mod Kit's non-blocking discipline: it ignores app action buttons and mid-turn dialogs, bounds the Haiku judge to an 8 s timeout (`JUDGE_TIMEOUT_MS = 8000`), and lets the reply through if the review call fails, times out or returns invalid JSON, or if the user types something else.

## git-pane: interactive Git side pane and commit graph

**Source & install:** [`V-Songbird/mod-works/git-pane`](https://github.com/V-Songbird/mod-works/tree/main/git-pane) · `/plugin install git-pane --marketplace V-Songbird/mod-works`

**What it builds.** A docked side pane (opened from a **Git** chip in `SessionMode` or `/git-pane`, hidden outside Git repositories) showing the current branch, upstream ahead/behind counts, tracked/staged/untracked totals, interactive **Stage** and **Unstage** lists, conflict detection for merge, rebase, cherry-pick, revert and `git am`, hierarchical branch folders with persistent cross-worktree favorites, a searchable/filterable commit history with an interactive lane graph, expandable commit detail cards, Haiku-driven **Commit**, and safe `$.prompt.fill` instructions for pull, push, PR creation, merge, rebase, undo and reset. Every Git shorthand label (`↑2 ↓1`, `UU`, `Merge in progress`) answers a click by prefilling a read-only explanation prompt. It speaks English and Spanish.

**How Mod Kit works here.**

- **Native-twin discipline:** Desktop's native **Changes** panel already draws file diffs, so `git-pane` deliberately draws no diff view. Instead it adds what Desktop lacks: staged vs. unstaged separation, branch trees, commit-lane history, commit cards and conflict guidance.
- **Real traps caught on Desktop 5.11492.5 (`OBS`):**
  1. *Transparent dock hover cards:* A bordered hover card in a dock pane without a solid background let commit rows, inputs and lane lines bleed through. Adding the allow-listed untyped key `backgroundColor="composerSidebarBackground"` and keyed rows fixed it, proved on screen in both light and dark captures ([native-screens.md](../../skills/mod-native-guide/references/native-screens.md)).
  2. *SVG lane beading:* Straight vertical lane segments written as collinear cubic Bézier curves drew brighter 2 px beads at row boundaries. Replacing collinear cubics with straight lines eliminated the joints, reproduced to the pixel in Mod Kit's harness and confirmed on screen.
- **Responsive Desktop and terminal rendering:** Draws vector lanes (`Svg`) on Desktop and matching box-drawing glyphs (`●`, `○`, `│`, `┆`, `╮`, `╯`) in the terminal, stepping cleanly across three width tiers (`48+`, `32–47` and `<32` columns).

## agents-pane: multi-tab agent observability pane with replay

**Source & install:** [`V-Songbird/mod-works/agents-pane`](https://github.com/V-Songbird/mod-works/tree/main/agents-pane) · `/plugin install agents-pane --marketplace V-Songbird/mod-works`

**What it builds.** A read-only side pane (opened from an **Agents** `SessionMode` chip once a session spawns helpers, or via `/agents-pane`) that unifies subagents, teammates, workflow runs (reading undocumented `journal.jsonl` files defensively) and child sessions across four tabs: **Overview**, **Messages**, **Agents** and **Graph**. Users can search messages, inspect any agent's prompt, answer, model, phase and token counts, and step through inter-agent communication with **Previous**, **Next**, **Play** and **Live** replay controls. On Desktop, each agent is represented by a small pixel-art creature whose headpiece tells its kind (antenna for subagent/teammate, ears for workflow agent, hat for child session, crown for the main session) and whose pose shows its state. It speaks English and Spanish and never calls a model.

**How Mod Kit works here.**

- **Complements rather than duplicates native UI:** Desktop's native Background tasks card already tracks workflow progress; `agents-pane` adds each agent's prompt, answer, inter-agent message log, parent-child graph with replay, and child sessions.
- **Accessible state and motion rules:** Every list row pairs its pixel creature with a text status mark (`●`, `○`, `✓`, `✕`, `–`) so no state depends on color or artwork alone. Under `prefers-reduced-motion`, animations stop; in the terminal, faces fall back cleanly to ASCII (`[o_o]`, `[^_^]`, `[x_x]`, `[-_-]`).
- **Lifecycle and payload hardening:** Follows Mod Kit's audit checks for repeating IDs, clean resets on `/clear` and conversation resume, bounded retention (300 agents, 200 messages) and defensive reads of undocumented workflow files ([agents-and-sessions.md](../../skills/mod-native-guide/references/agents-and-sessions.md)).

## loom (Telar): generative backdrop theme, GPU shader and sound

**Source & install:** [`V-Songbird/mod-works/loom`](https://github.com/V-Songbird/mod-works/tree/main/loom) · `/plugin install loom --marketplace V-Songbird/mod-works`

**What it builds.** A full `$.theme.set` mod (originally built as *Telar*, later renamed *Loom*) that weaves a backstrap loom behind the conversation in Claude Desktop and shows a thread/turn status line (`$.ui.status`) in the terminal. Each session gets a deterministic cloth from its seed across 16 pixel-art game themes and 4 textile, lace, nature and animal traditions, with OKLCH-harmonized dye sets and optional low-dose app color tinting (`makeColors`: 5–8% on surfaces, 2–4% on text, preserving native danger/success/warning semantics). While a turn runs, each tool call adds a loose weft thread that flutters in a GPU `claude-code/shader` until the reed beats it into the cloth at turn end. The backdrop responds immediately to pointer drags and plucks on the GPU, rests when idle, pairs with procedural Web Audio cues from a single pentatonic scale (shuttle pass, wooden tool tick, reed thud, compaction slide), and offers `/loom` controls for `on/off`, `motion`, `sound`, `colors` and `seed`.

**How Mod Kit works here.**

- **Directly authored Mod Kit's theme and shader playbook:** Building *Telar* / *Loom* on Claude Desktop 6.28899.6 and Claude Code 2.1.330 produced the field rules in [themes.md](../../skills/mod-native-guide/references/themes.md) and the shader checks in `mod-auditor`.
- **Validator-driven GPU cost budgeting:** During Telar/Loom development on Claude Code 2.1.330, `claude plugin validate` line-cost profiles guided early shader cuts from an estimated `2.76 ms` to `1.34 ms` (quarter-resolution buffer, single `scene` sample, linear ramps replacing `exp`/`pow`) and moved per-pixel pointer loops into a `1×128` buffer (`4.98 ms` at the frame cap down to `3.74 ms`, raising weak-GPU sharpness from `0.72` to `0.94`, all 2.1.330 validator estimates recorded in [themes.md](../../skills/mod-native-guide/references/themes.md)). In v0.1.37 the shader runs three dedicated simulation buffers (`strings` 256×32, `weave` 128×128, `inks` 1024×48) at 60 fps while active and rests when idle.
- **Real renderer traps turned into Mod Kit rules:**
  - Sending live turn progress via shader `values` instead of rebuilding the SVG source on every tool call (a changed SVG restarts the shader with a >= 1 s freeze).
  - Sharing constants between the still SVG and shader so the first-second still and reduced-motion picture match what the shader draws.
  - Using the renderer's reported `composer` box (never guessing a centered column when a sidebar or pane is open) to pin cloth motion still behind the frosted chat column (`blur: 6, opacity: 0.87`) and hide tiling seams there, after an earlier no-glass framed mode was tried and removed.
  - Sizing `ui.pointer` click targets larger than the renderer's `1/64` backdrop step (~15 pt on a 960 pt window) and checking figure-to-ground contrast `>= 2.5` in both light and dark mode by script.
  - Isolating `sound` and `/loom` command registration into separate `try` blocks so a build without sound still loads the theme and commands.

## hush (Foundry 1.x): desktop transcript progress compactor

**Source:** [`V-Songbird/hush`](https://github.com/V-Songbird/hush) *(archived Foundry 1.x repository, v2.13.1)*

**What it builds.** An optional Claude Desktop mod shipped in Foundry 1.x's `hush` plugin (v2.13.1, `hooks/register.tsx` and `hooks/fold.ts`) alongside Hush's command hooks. Instead of leaving walls of intermediate narration above the final answer, the mod hooks `AssistantMessage` rows on Desktop and separates final Hush replies from progress notes by message shape (a bold result opening block or a bold `Next:` closing line, in any language). While Claude works, the latest progress note stays visible; older ones fold into a single expandable line — `Show N progress messages` (`Ver N mensajes de avance` in Spanish) — with a count of tool errors. One click expands or collapses the folded notes in place. Fold state persists across reopenings for the 32 most recent sessions within Claude Code's 4 MiB store cap (64 KiB budget per session), headless `claude -p` and Agent SDK runs are skipped, the terminal is left untouched, and `HUSH_DISABLE=1` turns the mod off.

**How Mod Kit works here.**

- **Transcript-row boundaries and Desktop button rules:** Follows [mounts-and-transcript.md](../../skills/mod-native-guide/references/mounts-and-transcript.md) by respecting what Desktop draws natively and never asks a mod for (tool call headers such as "Ran 5 commands", hook/notification rows, and thinking progress updates), rather than fighting them. Hidden progress rows pass `text: ''` to `next(...)` so Desktop drops the row and its gap, subagent messages stay loose so main folds never swallow them, and the red `· N tool errors` count sits as a sibling `<Text color="error">` beside the dim `plain` `Button` because Desktop ignores nested `Text` colors inside buttons.
- **Automated verification and transcript preview pattern:** Verified in `hush` with automated light/dark preview checks plus `hooks/fold.test.ts`, `hooks/flow.test.tsx`, `hooks/register.test.tsx` and `tests/desktop_mod.test.js`; Mod Kit's `preview.mjs --site transcript` directly supports previewing this column-folding pattern on session JSONL transcripts.

## foreman (Foundry 1.x): live roadmap side pane

**Source:** [`V-Songbird/foreman`](https://github.com/V-Songbird/foreman) *(archived Foundry 1.x repository, v4.9.0)*

**What it builds.** A read-only live roadmap side pane shipped in Foundry 1.x's `foreman` plugin (v4.9.0, `hooks/register.tsx` and `hooks/roadmap-entries.mjs`). In any repository containing `ROADMAP.jsonl` (resolved via `FOREMAN_PROJECT_DIR`, `CLAUDE_PROJECT_DIR`, or `$.session.root()`), a **Roadmap** chip appears in `SessionMode` and opens the board — docked beside the conversation in Claude Desktop, docked in fullscreen terminals at 110+ columns, or shown above the prompt in narrower terminals, with a minimized `widget` view showing counts and the summary bar alone. It reads `ROADMAP.jsonl` up to 4 MiB (flagging oversized or malformed lines cleanly and refreshing after `turn.complete` and `Bash`/`PowerShell` calls), groups open tasks into four collapsible sections (**In progress** and **Ready** open by default; **Blocked** and **Deferred** collapsed), provides instant search by ID, title or description, and opens an inline detail card with status, creator, date, dependencies, up to three planned files and rationale. Action buttons (**To prompt** via `$.prompt.fill` on the left, **Resume** / **Accept** / **Pick** via `$.prompt.submit` on the right) route through Foreman's own workflow using validated IDs (`SAFE_ID`) without ever mutating `ROADMAP.jsonl` from UI code. It speaks English and Spanish.

**How Mod Kit works here.**

- **Measured pane patterns and real counterexample traps (`OBS`, Desktop 4.16336 & 5.11492.5):**
  - *Translucent ring + track doubling:* Inspecting Foreman's status bar on Desktop 5.11492.5 proved that setting both `borderColor` and `backgroundColor` to translucent `promptBorder` (which Foreman v4.9.0 kept) doubles the alpha at the rim (`#6c6c6c` over `#191919`). That capture established Mod Kit's fix in [recipes.md](../../skills/mod-native-guide/references/recipes.md) (recipes 1 and 2) and [native-screens.md](../../skills/mod-native-guide/references/native-screens.md).
  - *SVG legend swatches vs. text glyphs:* Comparing Foreman's `<Text>■ </Text>` glyph (kept in v4.9.0) against native 10×10 rounded swatches showed square corners and subpixel red/blue edge fringes, establishing Mod Kit's rule to draw Desktop swatches with `Svg` (recipe 14).
  - *Reusable pane recipes:* Foreman's collapsible section headers, pinned footer, search row, minimized `widget` handling and task detail cards directly informed Mod Kit's pane layout recipes (recipes 6–9, 15 and 17).

## task-note-keeper: headless behavioral mod

**Source & install:** [`V-Songbird/mod-works/task-note-keeper`](https://github.com/V-Songbird/mod-works/tree/main/task-note-keeper) · `/plugin install task-note-keeper --marketplace V-Songbird/mod-works`

**What it builds.** A minimal, UI-less mod (`hooks/register.ts` only). In projects that keep task notes as Markdown files in a `tasks` folder under `docs`, it counts successful `Write` and `Edit` tool calls since a task note was last written. After 15 edits without a checkpoint, it injects one hidden reminder asking the model to update the task note's checklist, changed files and next action, then resets the counter as soon as a task note is written. Projects without that folder are left completely alone. It renders no UI elements and makes zero model calls.

**How Mod Kit works here.**

- **Native-first restraint:** Not every problem needs a band, a pane or a toast. `task-note-keeper` shows the lightest end of the Claude Code mod spectrum: pure event hooks (`tool.call`, `turn.step`) with strict project scoping and zero visual clutter.

## What these examples prove

These eight mods demonstrate two things:

1. **Surface coverage:** Mod Kit's rules, recipes, preview and audit apply across the entire Claude Code mod platform — `AbovePrompt` bands, `Pane` + `SessionMode` workflows, `AssistantMessage` transcript compaction, `$.theme.set` shaders and sound, and headless hook-only mods — on both Desktop (light and dark) and terminal.
2. **Feedback loop in practice:** Many of Mod Kit's concrete rules (dock hover card opacity, SVG lane joints, translucent border doubling, shader frame budgeting, transcript row boundaries) came directly from building, auditing and screenshotting these mods.

What they do **not** establish is a controlled A/B benchmark score for Mod Kit itself. No session batch has yet compared mods built with Mod Kit against mods built without it; that status stays recorded honestly in [Mod Kit benchmarks](benchmarks.md).
