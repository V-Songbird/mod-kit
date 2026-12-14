---
name: preview
description: Draw a Claude Code mod or a mod test file in Claude Desktop's light and dark modes on this computer, inspect the picture and diagnostics, and explain what to fix in plain words.
argument-hint: "[mod folder or *.test.tsx]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *)
---

Draw the mod in light and dark mode, saving output to a temporary folder outside the Git work tree (never inside a repository):

- For a mod folder (with no argument, use the folder that holds `.claude-plugin/plugin.json` and `hooks/hooks.json`; if there are several, ask which):

```text
node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --plugin <mod folder> --cwd . --crop --shots <temp dir>
```

- For a `*.test.ts` or `*.test.tsx` file (states that depend on mocked turns, token counts or triggers):

```text
node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --test <test file> --crop --pair --shots <temp dir>
```

For a theme mod, leave out `--crop` so the backdrop fills the window. Add `--press <key>` to open a pane from a button, or `--hover <key>` to inspect a hover card. For a transcript-row mod, pass `--site transcript` with `--rows <file>` or `--from-jsonl <session.jsonl>` instead of `--crop`.

Inspect `preview.png` once (or each `tree-<n>-pair.png` and `contact-sheet.png` from `--test`) together with every `diagnostics <mode>:` line; open a JSON report only when a diagnostic needs detail.

Report to the person in plain words: what drew, any diagnostic or visual flaw most serious first (what it does to someone using the mod and how to fix it), and what the preview cannot see (the terminal, the full app window, sound and display scaling). Remind them that real Desktop light, Desktop dark and terminal screenshots settle the look. Offer to fix any issue; change nothing until the person says yes.
