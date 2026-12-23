---
name: check
description: Check a mod folder for what will not load, not draw or not look native, and explain each finding in plain words.
license: MIT
metadata:
  version: "0.9.0"
argument-hint: "[mod folder]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" *)
---

Run, from the current folder:

```text
node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" --json $ARGUMENTS
```

With no folder given, use the folder that holds `.claude-plugin/plugin.json` and `hooks/hooks.json`; if there are several, ask which.

Report to the person in plain words, most serious first: what each finding does to the person using the mod, the file and line, and the fix. A check with status `error` could not run: say why and give its `fix_hint`. A check with status `skipped` did not look: name it and its reason. The report reads the mod's code and runs its own tests, and never draws it, so a clean report never means the mod looks right: say so and offer `/mod-kit:preview`, which draws it in Desktop light and dark. Offer to fix the findings, and change nothing until the person says yes.
