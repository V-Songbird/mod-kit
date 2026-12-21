# Security policy

If you believe you have found a security issue in this plugin, please do not open a public GitHub issue.

Instead, report it through [GitHub private vulnerability reporting](https://github.com/V-Songbird/mod-kit/security/advisories/new).

Please include:

- A description of the issue
- Steps to reproduce it
- The version affected, if known

You can expect an acknowledgement within 7 days.

The [releases page](https://github.com/V-Songbird/mod-kit/releases) lists every version with its release notes.

## What Mod Kit runs

Mod Kit runs nothing on its own: each script runs only when the assistant runs it or you start or load it.

- **Pre-authorized scripts and user commands:** The `mod-native-guide` skill allows the assistant to run `scripts/mod-check.mjs` and `scripts/desktop-preview/preview.mjs` without a permission prompt through `allowed-tools`. `/mod-kit:check` and `/mod-kit:preview` run those same scripts only when you invoke them.
- **Desktop preview (`scripts/desktop-preview/preview.mjs`):**
  - Reads your installed Claude Desktop and its look settings (never its tokens), extracts the renderer into a cache outside any Git work tree, and serves them on `127.0.0.1` only.
  - With `--plugin` or `--shader`, runs `claude --version`, then starts `claude -p --setting-sources project` under your Claude Code sign-in with a temporary copy of the mod and no prompt (no model turn runs). It starts in a temporary folder, or with `--plugin --cwd <dir>` in that folder, where that project's own settings and hooks also run, and the mod's own hooks run as in any session.
  - With `--test`, runs `claude --version`, then `claude plugin test` on a temporary copy of the mod holding only the test file you name, rewritten to print each tree it mounts; that runs the mod's hooks and that test with no model turn and leaves your mod folder unchanged.
  - With `--measure`, also runs `claude plugin validate <mod>` for the static shader estimate.
  - With `--site transcript`, reads only the one rows file `--rows` names or the one session transcript `--from-jsonl` names, and nothing else of your sessions; each row's text (including your prompts and tool output) goes to the mod's hooks in that local `claude -p` process, to the page on `127.0.0.1`, and into the PNGs `--shots` saves, so inspect them before sharing.
  - The Claude Code processes started by `--plugin`, `--shader`, `--test` and `--measure` may still send what [Claude Code's data usage page](https://code.claude.com/docs/en/data-usage) describes, such as usage metrics and error reports, which `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1` in your environment turn off. The preview itself sends nothing else.
- **One-call mod checker (`scripts/mod-check.mjs`):** Reads the mod folders it is given and runs `claude plugin validate`, `claude plugin test` (which runs the mod's hooks and tests, with no model turn), `scripts/check-mod-colors.js`, look and theme checks, and `tsc --noEmit` on them; it writes only temporary files that it deletes.
- **Drift detector (`scripts/mod-drift.mjs`):** Runs only when started explicitly (not in `allowed-tools`). Reads your installed Claude Desktop (caching the extracted bundle outside any Git work tree) and local `claude-code.d.ts` files. Its `snapshot` and `run` commands also fetch the nine public Claude Code mods documentation pages (`https://code.claude.com/docs/en/plugins/mods/<page>.md`) over HTTPS to hash their text, sending no local files or user data; pass `--no-docs` to skip those fetches.
- **Probe mod (`scripts/probe/`) and reader (`scripts/probe/read.mjs`):** `scripts/probe` is a hooks module that loads only when you add its folder to a session; it records the keys and value types of the payloads it sees (never their values), plus up to six `requestId`s per drawing, in the engine's local store, so inspect a capture before sharing it because a key can come from your data. `scripts/probe/read.mjs` reads a file you name, or walks a folder you name, and writes nothing.
- **Transcript row counter (`scripts/transcript-rows.mjs`):** Reads only the session file it is given, prints counts (never transcript text), and writes nothing.
- **Git hooks (`scripts/git-hooks/`):** Run only for a contributor who sets `core.hooksPath`.
- **Skill and agent guidance:** Mod Kit's skill and agent guide the code the assistant writes for a mod, and that mod runs on your machine.

Reporting problems privately first gives us time to fix them before others can take advantage of them. Thank you for helping keep users safe.
