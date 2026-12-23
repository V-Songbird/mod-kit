---
name: mod-native-guide
description: Draws a Claude Code mod with the installed Claude Desktop, in light and dark, so Claude can look at it and fix it before handing it over, and holds measured rules for making it look native on Desktop and in the terminal. Use when you design, build, restyle, fix, audit or preview anything a mod draws (a band above the prompt, a Pane, a footer chip, a status line, a toast, a line in a reply or tool row, a theme's colors, backdrop, sound or style), choose its colors, spacing or wording, or find out why a mod does not load, draws nothing or looks wrong. Not for the hook API itself, which the bundled plugin-authoring skill covers; this skill points to it.
license: MIT
metadata:
  version: "0.9.0"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *), PowerShell(node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" *)
---

# Mod native guide

You cannot see a mod by reading its code. Draw it, look at it, fix it, and look again before you hand it over.

Plugin root: `${CLAUDE_PLUGIN_ROOT}`. Reference pages: `${CLAUDE_SKILL_DIR}/references/`.

1. **Read one page** for what you are building, then write the mod and its tests against the bundled `plugin-authoring` types, which win over any page here.

   | Building | Page |
   |---|---|
   | band above the prompt | `references/start-band.md` |
   | pane beside the chat | `references/start-pane.md` |
   | footer chip, status line, toast | `references/start-footer.md` |
   | line in a reply or tool row | `references/start-transcript.md` |
   | theme | `look.md` of `plugin-authoring`, then `references/start-theme.md` |
   | anything else, or a mod that misbehaves | `references/index.md` |

2. **Check it** until it passes; a check that says `skipped` proved nothing. This runs `claude plugin validate`, `claude plugin test` and `tsc` too:

   ```text
   node "${CLAUDE_PLUGIN_ROOT}/scripts/mod-check.mjs" --json <mod dir>
   ```

3. **Look at it.** No model runs. `--cwd` is the project the mod reads, `--shots` a folder outside it:

   ```text
   node "${CLAUDE_PLUGIN_ROOT}/scripts/desktop-preview/preview.mjs" --plugin <mod dir> --cwd . --crop --shots <dir>
   ```

   Read every line it prints and open the `preview.png` it names, and `preview-2.png` if there is one. `FAILED` is a place the app would not show. `nothing to see` and `not looked at` name places you have not seen: run what `next:` says.

4. **Fix** what the picture or a `diagnostics` line shows, then check and look again.

5. **Hand it over.** Show the person the picture. Say where the mod folder is, what you saw drawn and what you did not (the terminal never is, nor anything if the preview could not run), and that `/mod-kit:check` run from that folder checks it again.
