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
> Mod Kit ships three scripts, and none runs unless the assistant runs it or you load it. The Desktop preview reads your installed Claude Desktop and its look settings, never its tokens, serves them on `127.0.0.1` only and sends nothing anywhere. `scripts/probe` is a hooks module that loads only when you add its folder to a session; it records the shapes of the payloads it sees, never their values, in the engine's local store. `scripts/transcript-rows.mjs` reads only the session file it is given and prints counts. Its skill and its agent guide the code the assistant writes for a mod, and that mod runs on your machine. Reporting problems privately first gives us time to fix them before others can take advantage of them. Thank you for helping keep users safe.
