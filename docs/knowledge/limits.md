---
type: knowledge
summary: "Every current limit of Mod Kit and what it means for you: Claude Code only, build-pinned measurements, unverified labels, what only screenshots prove, what the Desktop preview omits, and what the source-only audit cannot judge."
related_files:
  - README.md
  - skills/mod-native-guide/SKILL.md
  - agents/mod-auditor.md
---

# Mod Kit limits

This page lists every current limit of Mod Kit and what it means for you. The README names the four that matter most, under [Good to know](../../README.md#good-to-know).

| Limit | What it means for you |
| --- | --- |
| Claude Code only | Mod Kit has no Codex or Antigravity package, because mods are a Claude Code feature. |
| Measurements belong to a named build | Every pixel, color and behavior holds for the Claude Desktop and Claude Code build its label names ([evidence labels](how-it-works.md#evidence-labels)). On a newer build, treat a value as likely rather than certain until re-checked. |
| Unverified rules rest on types or inference | A rule labelled `UNVERIFIED` has never been seen on screen. Do not ship a look that depends on it without a screenshot. |
| Screenshots settle how a mod looks | Check the desktop app in light and dark, and the terminal, with real screenshots before shipping. |
| The Desktop preview is not the full app | Running the preview needs Node.js 22.4 or later and an installed Chromium browser, plus `ffmpeg` when exporting video ([how it works](how-it-works.md#what-you-can-do)). It skips the outer window, `Client` frames, sound and display scaling. It shows `Code` and `Markdown` as source text and reports `LEAF_NOT_DRAWN`. |
| The audit reads source files only | `mod-auditor` never runs or renders a mod, so it lists visual checks for screenshots rather than judging how the mod looks. |
