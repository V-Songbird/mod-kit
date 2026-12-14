---
type: knowledge
summary: "How to install Mod Kit in Claude Code, check that it worked and update it to a new release."
related_files:
  - README.md
  - .claude-plugin/plugin.json
  - .claude-plugin/marketplace.json
---

# Install and update Mod Kit

This page says how to install Mod Kit, how to tell it worked and how to move to a new release. The short form is in the README, under [Install](../../README.md#install).

Mod Kit works in Claude Code only.

## Claude Code

You need Claude Code 2.1.323 or later. To run the source checks (`/mod-kit:check`) and the optional Desktop preview (`/mod-kit:preview`), you also need Node.js 22.4 or later.

Desktop preview (`/mod-kit:preview` and `scripts/desktop-preview/preview.mjs`) extracts the renderer bundle from the Claude Desktop app installed on your machine into a temporary cache outside Git:

- **Windows (verified):** Microsoft Store installs of Claude Desktop are detected automatically. For a non-Store install, pass `--asar <path to ion-dist.asar>`.
- **macOS (auto-detected, unverified):** checks `/Applications/Claude.app/Contents/Resources/ion-dist.asar`; pass `--asar <path>` if installed elsewhere.
- **Linux or custom installs:** pass `--asar <path to ion-dist.asar>`.

Optional tools on `PATH`:

- **Microsoft Edge, Chrome or Chromium** for the Desktop preview (`/mod-kit:preview`; set `PREVIEW_BROWSER` to pick another Chromium binary).
- **TypeScript (`tsc`)** for the `types` check inside `/mod-kit:check`.
- **`ffmpeg`** if you export animation videos from `preview.mjs --video`.

Run `node "<plugin root>/scripts/desktop-preview/preview.mjs" --preflight` to verify Claude Desktop, cache, browser, Claude CLI and `ffmpeg` readiness in one command.

Inside Claude Code, run:

```text
/plugin marketplace add V-Songbird/mod-kit
/plugin install mod-kit@mod-kit
```

Then start a new session.

To check that it worked, run `claude plugin list` in a terminal. The list names `mod-kit`.

## Update

In Claude Code, run these. Then start a new session:

```text
/plugin marketplace update mod-kit
/plugin update mod-kit@mod-kit
```

If you installed Mod Kit from the 1.x Foundry marketplace (`mod-kit@foundry`), remove that copy first and install from `V-Songbird/mod-kit`:

```text
/plugin uninstall mod-kit@foundry
/plugin marketplace add V-Songbird/mod-kit
/plugin install mod-kit@mod-kit
```
