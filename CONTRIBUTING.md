# Contributing

Mod Kit is a standalone Claude Code plugin with a single maintainer. Contributions are welcome as bug reports, suggestions and pull requests.

One package serves Claude Code, because mods are a Claude Code feature.

---

## Before opening a PR

- Check existing issues first. The problem may already be tracked or deliberately deferred.
- For a substantial change, such as a new reference page, a new audit check or a rule that changes a look, open an issue first to agree on direction.
- Branch from `main` and open the pull request against `main`.

---

## Structure

```text
.claude-plugin/
├── marketplace.json    # standalone self-hosted directory catalog (source: "./")
└── plugin.json         # name, version, description, author, keywords
.github/
└── workflows/
    └── test.yml        # CI: manifest check, nav check and suite on Linux and Windows, private-details scan
agents/
└── mod-auditor.md      # the read-only audit of one mod
skills/
├── check/
│   └── SKILL.md        # /mod-kit:check, user-only: runs mod-check.mjs and explains the report
├── mod-native-guide/
│   ├── SKILL.md        # compact router index, one-call check and preview, workflow and reference map
│   └── references/     # 27 detail pages the skill opens on demand, five of them start pages per site
└── preview/
    └── SKILL.md        # /mod-kit:preview, user-only: runs preview.mjs and explains the picture and diagnostics
scripts/
├── check-mod-colors.js # checks that mod JSX modules paint with ThemeKeys rather than raw colors
├── mod-check.mjs       # every source check of a mod in one call: validate, test, colors, look, types; --json
├── desktop-preview/    # the Desktop preview the skill runs on request
├── git-hooks/          # the commit gates
├── mod-drift.mjs       # detects Claude Desktop, engine types and docs drift against baselines
├── probe/              # mod-kit-probe, a separate mod that records payload shapes, with read.mjs
└── transcript-rows.mjs # counts the row kinds of a session JSONL
tests/                  # node:test suite for the commit gates, preview, probe, mod-check, color/drift checks and row counter, with fixtures/
CONTRIBUTING.md         # this file
SECURITY.md             # how to report a vulnerability
LICENSE                 # MIT
assets/                 # README banners, plugin icon, edition badge, before/after comparison and preview renders
docs/
└── knowledge/          # how-it-works.md, examples.md, install.md, limits.md and benchmarks.md
README.md               # the front page: what Mod Kit does, install, limits and the evidence
```

The README is the front page. The pages under `docs/knowledge/` hold the detail it links, and a fact lives in one place: the README states the short form and links the page.

---

## What to keep in mind

**Every claim carries an evidence label and a build.** A value seen on screen is `OBS`; one read in the build is `CODE`; one only stated by a page, the bundled skill or its engine types is `DOC`. A change keeps the label honest and names the build it was checked on. A look is proven only by a screenshot: the desktop app in light and dark, and the terminal.

**The reference pages are edited here.** Each page under `skills/mod-native-guide/references/` is edited in this repository, and each correction names its source, the build it was read or seen on, and its evidence label. A correction is welcome as an issue or a pull request.

**The package has no hooks.** Mod Kit ships text the assistant reads, and scripts run on request: `scripts/mod-check.mjs` and `scripts/desktop-preview/preview.mjs` (both pre-authorized through `allowed-tools` on `mod-native-guide`, and also invoked by `/mod-kit:check` and `/mod-kit:preview`), `scripts/mod-drift.mjs`, `scripts/transcript-rows.mjs`, and `scripts/probe/`, a mod of its own whose hooks module loads only when someone adds its folder. Keep the package itself free of hooks unless an issue agrees otherwise.

**The preview never ships the app.** It reads the user's installed Claude Desktop on every run, into a cache outside any Git work tree. No file from that cache goes into this repository, a test fixture or an issue. Its settings reader keeps a fixed list of keys, and its server answers only `127.0.0.1`. Test fixtures are written by hand.

**Published figures follow one rule.** Every result about Mod Kit names its host, model, date and sample size. Losses and limits stay, a host with no results shows `Not measured`, and a result from one host never stands for another. The skill's values about Claude Desktop and the terminal are build measurements, not benchmark figures.

---

## Tests

Run the suite with Node.js 22.4 or later and Git on your PATH; the `mod-check` types tests also need `tsc`:

```bash
node --test tests/*.test.js
node scripts/git-hooks/check-readme-nav.js
```

A pull request that changes behavior without updating its tests is not merged.

Some preview tests start a headless Edge, Chrome or Chromium on a page of their own, and skip when none is installed. The shader playback tests also use the Claude Desktop app and the `claude` CLI installed on your computer, and skip when either is missing; a Desktop build the preview cannot read fails them.

CI runs `.github/workflows/test.yml` on pushes and pull requests to `main`. Its `suite` job runs on Linux and Windows with Node 22. It checks that `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` parse, agree on `version` (including `plugins[0].version`) and point `icon` at an existing file inside the repository, installs Claude Code 2.1.346 and runs `claude plugin validate --profile directory .`, runs the README nav check, installs TypeScript 6.0.2 for the `mod-check` types tests and runs `node --test tests/*.test.js`. Its `private-details` job scans every push to `main` and every pull request for private details. The `test` job passes only when both succeed.

Validate the package for Claude Code with `claude plugin validate --profile directory .`. `claude plugin test .` does not apply to the package root, because it needs a hooks module and the root has none. The probe validates with `claude plugin validate scripts/probe`; its `gating hook without .catch: *` line is expected (`references/verification-and-probe.md`, Probe mod), and `tests/probe.test.js` covers the probe's recorder and hooks, not that validator line.

---

## Git hooks

Run this once after cloning:

```bash
git config core.hooksPath scripts/git-hooks
```

This enables a `pre-commit` hook that runs `node --test tests/*.test.js` and blocks the commit on failure. Whenever a commit stages a Markdown file or deletes any tracked file, it also checks the Git index and blocks the commit if the root `README.md` lacks its navigation line or if any heading anchor, relative file/directory link or relative asset path in any tracked Markdown file no longer resolves.

Keep credentials and personal session data out of commits.

---

## Release notes

Release notes live on the [releases page](https://github.com/V-Songbird/mod-kit/releases). Describe every user-visible change in your pull request, so it can go into the next release's notes.

The release commit bumps the version in `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` together.

A pull request never changes a contributor's installed plugins or personal configuration.

---

## Code of conduct

This project follows the [Contributor Covenant 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). To report behavior that goes against it, contact the maintainer privately through the address in [SECURITY.md](SECURITY.md).
