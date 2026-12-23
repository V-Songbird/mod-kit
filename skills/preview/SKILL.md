---
name: preview
description: Draw a Claude Code mod, or a mod's test file, with this computer's own Claude Desktop in light and dark, look at the picture and say in plain words what to fix.
license: MIT
metadata:
  version: "0.9.0"
argument-hint: "[mod folder or *.test.tsx]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *)
---

Draw the mod and save the pictures to a temporary folder outside any repository.

- **A mod folder** (with no argument, the folder that holds `.claude-plugin/plugin.json` and `hooks/hooks.json`; if there are several, ask which). This draws each place it can and names the rest:

  ```text
  node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --plugin <mod folder> --cwd . --crop --shots <temp dir>
  ```

- **A `*.test.ts` or `*.test.tsx` file**, for states that take turns or events to reach:

  ```text
  node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --test <test file> --crop --pair --shots <temp dir>
  ```

- **A mod that changes rows of the chat**, on the rows of a real session:

  ```text
  node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --plugin <mod folder> --site transcript --from-jsonl <session.jsonl> --shots <temp dir>
  ```

Read every printed line and open the picture that joins the rest: `preview.png`, and `preview-2.png` if there is one; with `--test`, each `tree-<n>-pair.png` and `contact-sheet.png`. When a run joins none, as with the rows of a chat, open each picture it names. Run what a `next:` line says when it would show a place not seen yet. Open a JSON report only for a diagnostic's detail.

Report to the person in plain words, worst first:

1. What failed to draw (`FAILED`, `NOTHING TO LOOK AT`) and why.
2. What looks wrong in the picture or in a `diagnostics` line, what it does to someone using the mod, and the fix.
3. What was not seen: each place named `nothing to see` or `not looked at`, and what the preview never draws (the terminal, the app's outer window, sound and display scaling). Real screenshots settle those.

Show the person the picture. Offer to fix what you found, and change nothing until they say yes.
