# Security policy

If you believe you have found a security issue in this plugin, please do not open a public GitHub issue.

Instead, email the details to **victor.villegas@tuta.com**.

Please include:

- A description of the issue
- Steps to reproduce it
- The version affected, if known

You can expect an acknowledgement within 7 days.

The [releases page](https://github.com/V-Songbird/mod-kit/releases) lists every version with its release notes.

> [!NOTE]
> Mod Kit runs nothing on its own: each script runs only when the assistant runs it or you load it. The Desktop preview (`scripts/desktop-preview`) reads your installed Claude Desktop and its look settings, never its tokens, and serves them on `127.0.0.1` only. With `--plugin` or `--shader` it first runs `claude --version`, then starts `claude -p --setting-sources project` under your Claude Code sign-in, with a temporary copy of the mod and no prompt, so no model turn runs. That process starts in a temporary folder, or with `--plugin --cwd <dir>` in that folder, where that project's own settings and hooks also run; that Claude Code process may still send what [Claude Code's data usage page](https://code.claude.com/docs/en/data-usage) describes, such as usage metrics and error reports, which `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1` in your environment turn off, and the mod's own hooks run as in any session. With `--test` it runs `claude --version`, then `claude plugin test` on a temporary copy of the mod that holds only the test file you name, rewritten to print each tree it mounts; that runs the mod's hooks and that test, starts no model turn, and leaves your mod folder unchanged, and that Claude Code process may also send what the data usage page describes. With `--measure` it also runs `claude plugin validate <mod>` for the static shader estimate. With `--site transcript` it reads the one rows file `--rows` names, or the one session transcript `--from-jsonl` names, and nothing else of your sessions; each row's text, your prompts and tool output included, goes to the mod's hooks in that local `claude -p` process, to the page on `127.0.0.1`, and into the PNGs `--shots` saves, so look at them before sharing them. The preview itself sends nothing else. `scripts/probe` is a hooks module that loads only when you add its folder to a session; it records the keys and value types of the payloads it sees, never their values, plus up to six `requestId`s per drawing, in the engine's local store, so look at a capture before sharing it, because a key can come from your data. `scripts/probe/read.mjs` reads a file you name, or walks a folder you name, and writes nothing. `scripts/transcript-rows.mjs` reads only the session file it is given and prints counts. `scripts/mod-check.mjs` reads the mod folders it is given and runs `claude plugin validate`, `claude plugin test` (which runs the mod's hooks and tests, with no model turn) and `tsc --noEmit` on them; it writes only a temporary file it deletes. The `mod-native-guide` skill allows the assistant to run it without a permission prompt, and the `/mod-kit:check` command runs it only when you type it. The git hooks in `scripts/git-hooks` run only for a contributor who sets `core.hooksPath`. Mod Kit's skill and agent guide the code the assistant writes for a mod, and that mod runs on your machine. Reporting problems privately first gives us time to fix them before others can take advantage of them. Thank you for helping keep users safe.
