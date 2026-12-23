---
type: knowledge
summary: "How to install Mod Kit in Claude Code, check that it can draw on your computer, update it and remove it."
related_files:
  - README.md
  - .claude-plugin/plugin.json
  - .claude-plugin/marketplace.json
---

# Install and update Mod Kit

The short form is in the README, under [Install](../../README.md#install). Mod Kit works in Claude Code only.

## What you need

| | What for |
| --- | --- |
| [Claude Code](https://code.claude.com) 2.1.323 or later | Everything. The **Code** tab of Claude Desktop has its own copy, and a session there draws with that copy |
| The `claude` command in a terminal | The install line below. The app's own copy does not add it |
| The Claude Desktop app | The picture: Mod Kit draws with your own copy of it |
| Microsoft Edge, Chrome or Chromium | The picture. To pick another one, set `PREVIEW_BROWSER` to its path |
| [Node.js](https://nodejs.org) 22.4 or later | The picture and the checks |
| TypeScript (`tsc`) on your `PATH`, optional | The type check in `/mod-kit:check`. Without it that check says it could not run |
| `ffmpeg` on your `PATH`, optional | A video of an animation |

Without Claude Desktop or a browser, Claude still has the written notes and the checks, but no picture.

## Install

Open a terminal (on Windows, PowerShell) and run:

```text
claude plugin install mod-kit --marketplace V-Songbird/mod-kit
```

Then start a new session, in the app or in the terminal. To see that it worked, run `claude plugin list`: the list names `mod-kit@mod-kit`.

If the terminal does not know `claude`, [install it](https://code.claude.com/docs/en/setup) first. The app also has an **Add marketplace** button in its plugin browser. Nobody has confirmed that way with Mod Kit yet.

To see whether your computer can draw, ask Claude: **"Can Mod Kit draw on this computer?"** It runs the preview with `--preflight`, which looks for the app and the browser, tries to read the drawing code of the version you have, and says what is missing.

## Where it finds Claude Desktop

- **Windows:** the Microsoft Store version is found by itself. For another install, give the path with `--asar <path to ion-dist.asar>`.
- **macOS:** it looks in `/Applications/Claude.app/Contents/Resources/ion-dist.asar`. Nobody has confirmed the preview on a Mac yet. For another place, use `--asar`.
- **Linux and custom installs:** use `--asar`.

You don't have to type the flag: tell Claude where the app is.

## What it leaves on your computer

The preview copies the part of the app that draws, about 150 MB, to `mod-kit-desktop-preview` in your system's temporary folder, one copy for each version of the app. It never changes the app itself. You can delete that folder at any time: the next picture makes it again. The pictures go to the folder that you or Claude name. A new run there replaces the pictures of the last one.

## Update

Run these in a terminal, one at a time, then start a new session:

```text
claude plugin marketplace update mod-kit
claude plugin update mod-kit@mod-kit
```

If your copy came from the older Foundry marketplace (`mod-kit@foundry`), remove it first with `claude plugin uninstall mod-kit@foundry`, and install again as above.

## Remove

```text
claude plugin uninstall mod-kit@mod-kit
```
