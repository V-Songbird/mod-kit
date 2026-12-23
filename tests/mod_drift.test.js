"use strict";

// Tests for scripts/mod-drift.mjs on hand-written fixtures. No test reads the Claude Desktop app or its cache.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { test, before } = require("node:test");
const { pathToFileURL } = require("node:url");

let drift;
before(async () => {
  drift = await import(pathToFileURL(path.join(__dirname, "..", "scripts", "mod-drift.mjs")).href);
});

const CSS = `/* a { comment } */:where(:root,:host),:where([data-cds-unthemed]){--cds-a:#fff;--cds-b:var(--cds-a);--cds-gap-xs:8px}
.cds-root{--cds-gap-xs:12px;--cds-q:"a;b{c}"}
@media screen{[data-mode=dark] .cds-root:not([data-mode=light]):not([data-mode=system]),.cds-root[data-mode=dark]{--cds-a:#111}}
.x\\:\\[a\\]{--cds-a:red}
[data-engine-row]{gap:0;display:flex}
.unrelated{color:red}`;

const base = () => ({
  schema: 1,
  sources: { desktop: { version: "1.0", asarSha256: "aa", modKitRef: "r" } },
  sources_engine: { version: "2.1.1", dtsVersion: "2.1.1", dtsSha256: "bb" },
  tokens: { "--cds-a": ["#fff", "#111", "", "", ""], "--cds-gap-xs": ["8px", "", "", "", ""] },
  selectors: { "[data-engine-row]": "0123456789abcdef" },
  anchors: { attach: "ok" },
  api: { events: ["a.b"], calls: ["ui.open"], components: ["desktop.Box"], types: ["ThemeImage"] },
  docs: Object.fromEntries(drift.DOC_PAGES.map((p) => [p, "0123456789abcdef"])),
});

test("tokens follow the cascade, resolve var() chains and skip comments, strings and escaped selectors", () => {
  const t = drift.tokensOf(CSS);
  assert.deepEqual(t["--cds-a"], ["#fff", "#111", "", "", ""]);
  assert.deepEqual(t["--cds-b"], ["#fff", "#111", "", "", ""], "a var() is resolved in each mode");
  assert.deepEqual(t["--cds-gap-xs"], ["12px", "", "", "", ""], ".cds-root comes after :where(:root,:host)");
  assert.equal(t["--cds-q"][0], '"a;b{c}"');
  assert.deepEqual(Object.keys(t), ["--cds-a", "--cds-b", "--cds-gap-xs", "--cds-q"]);
});

test("a TSV baseline reads into the same table", () => {
  const tsv = "name\tlight\tdark\tcomfortable\tfizzy_light\tfizzy_dark\n--cds-a\t#fff\t#111\t\t\t\n";
  assert.deepEqual(drift.fromTsv(tsv, { "desktop-version": "0.9" }).tokens, { "--cds-a": ["#fff", "#111", "", "", ""] });
});

test("selectors keep only engine, epitaxy and glass rules, as hashes", () => {
  const s = drift.selectorsOf([CSS]);
  assert.deepEqual(Object.keys(s), ["[data-engine-row]"]);
  assert.match(s["[data-engine-row]"], /^[0-9a-f]{16}$/);
  assert.notEqual(drift.selectorsOf([CSS.replace("gap:0", "gap:4px")])[ "[data-engine-row]" ], s["[data-engine-row]"]);
});

test("the same snapshot gives no finding, exit 0 and the same bytes", () => {
  const r = drift.compare(base(), base());
  assert.deepEqual(r, { findings: [], sourceMissing: [], code: 0 });
  assert.equal(drift.stable(base()), drift.stable(JSON.parse(drift.stable(base()))));
});

test("stable output does not depend on key order", () => {
  const a = { b: 1, a: { d: 2, c: 3 } };
  const b = { a: { c: 3, d: 2 }, b: 1 };
  assert.equal(drift.stable(a), drift.stable(b));
});

test("each change becomes one finding with its page and label, exit 1", () => {
  const n = base();
  n.sources.desktop.version = "2.0";
  n.tokens["--cds-a"] = ["#fff", "#222", "", "", ""];
  n.selectors["[data-engine-row]"] = "ffffffffffffffff";
  n.anchors.attach = "broken";
  n.api = { events: ["a.b", "ui.pointer"], calls: ["ui.open"], components: ["desktop.Box", "desktop.Shader"], types: ["ThemeSound"] };
  n.docs.look = undefined;
  n.docs.interface = "fedcba9876543210";
  const r = drift.compare(base(), n);
  assert.equal(r.code, 1);
  const by = Object.fromEntries(r.findings.map((f) => [`${f.kind}:${f.key}`, f]));
  assert.deepEqual(Object.keys(by).sort(), [
    "anchor:attach",
    "component:desktop.Shader",
    "doc:interface",
    "event:ui.pointer",
    "selector:[data-engine-row]",
    "source:desktop.version",
    "token:--cds-a dark",
    "type:ThemeImage",
    "type:ThemeSound",
  ]);
  assert.deepEqual(by["token:--cds-a dark"], {
    kind: "token",
    key: "--cds-a dark",
    old: "#111",
    new: "#222",
    reference_page: "skills/mod-native-guide/references/desktop-tokens.md",
    label: "CODE",
  });
  assert.equal(by["type:ThemeImage"].new, null);
  assert.equal(by["type:ThemeSound"].old, null);
  assert.equal(by["type:ThemeSound"].reference_page, "skills/mod-native-guide/references/themes.md");
  assert.equal(by["component:desktop.Shader"].reference_page, "skills/mod-native-guide/references/themes.md");
  assert.equal(by["event:ui.pointer"].label, "DOC");
  assert.equal(by["anchor:attach"].new, "broken");
});

test("a missing types file is a missing source, exit 3, never no change", () => {
  const n = base();
  n.api = null;
  const r = drift.compare(base(), n);
  assert.equal(r.findings.length, 0);
  assert.equal(r.code, 3);
  assert.ok(r.sourceMissing.some((f) => f.key.startsWith("engine.dts")));
});

test("a failed docs fetch is a missing source, not a doc change", () => {
  const n = base();
  n.docs.api = "fetch-failed";
  const r = drift.compare(base(), n);
  assert.deepEqual(r.findings, []);
  assert.ok(r.sourceMissing.some((f) => f.key === "doc.api"));
  assert.equal(r.code, 3);
});

test("a failed fetch keeps the old hash for the next run, so a good fetch later is no change", () => {
  const s1 = base();
  const s2 = base();
  const s3 = base();
  s2.docs.api = "fetch-failed";
  const latest = drift.nextLatest(s1, s2);
  assert.equal(latest.docs.api, s1.docs.api);
  assert.equal(drift.compare(latest, s3).code, 0);
});

test("an engine update with no types reports the version once, then diffs the API when types appear", () => {
  const s1 = base();
  const s2 = base();
  s2.sources_engine = { version: "2.1.2", dtsVersion: null, dtsSha256: null };
  s2.api = null;
  const r2 = drift.compare(s1, s2);
  assert.equal(r2.code, 1);
  assert.deepEqual(r2.findings.map((f) => f.key), ["engine.version"]);
  const l2 = drift.nextLatest(s1, s2);
  assert.deepEqual(l2.api, s1.api);
  assert.equal(l2.sources_engine.version, "2.1.2");
  assert.equal(drift.compare(l2, s2).code, 3, "a second run before the types appear only names the missing source");
  const s3 = base();
  s3.sources_engine = { version: "2.1.2", dtsVersion: "2.1.2", dtsSha256: "cc" };
  s3.api = { ...s1.api, events: ["a.b", "ui.pointer"] };
  const r3 = drift.compare(l2, s3);
  assert.deepEqual(r3.findings.map((f) => `${f.kind}:${f.key}`), ["event:ui.pointer"]);
});

test("a comfortable value folded into the base is no change; added --mix helpers are left out", () => {
  const o = base();
  const n = base();
  o.tokens["--cds-gap-xs"] = ["6px", "", "8px", "", ""];
  n.tokens["--cds-gap-xs"] = ["8px", "", "", "", ""];
  n.tokens["--cds-a--mix"] = ["x", "", "", "", ""];
  assert.deepEqual(drift.compare(o, n).findings, []);
});

test("a baseline without selectors or anchors names them as missing sources", () => {
  const old = { ...base(), selectors: null, anchors: null };
  const r = drift.compare(old, base());
  assert.deepEqual(r.sourceMissing.map((f) => f.key).sort(), ["anchor", "selector"]);
  assert.equal(r.code, 3);
});

test("docs hashes ignore line endings and trailing spaces, and name an HTTP failure", async () => {
  const fake = (body, status = 200) => async () => ({ ok: status === 200, status, text: async () => body });
  const a = await drift.docsOf(fake("# A  \r\ntext\r\n"));
  const b = await drift.docsOf(fake("# A\ntext\n"));
  assert.deepEqual(a, b);
  assert.equal((await drift.docsOf(fake("", 404))).overview, "http-404");
});

test("stale lines: an old value is stale, a recorded 'was' or the new value is not, a removed key is stale", () => {
  const files = [
    {
      file: "references/t.md",
      text: [
        "| `fill-brand` / hover | `#c6613f` / `#d97757` | same (OBS 5.11492) |",
        "| `fill-brand` / hover | `#ba5b3c` / `#d97757` | same (was `#c6613f` in 5.11492) |",
        "A theme may set `ThemeImage` as a ground.",
        "## interface",
        "Gone in 2.1.330: the still ground (`ThemeImage` has no hit).",
        "Nothing about tokens here.",
      ].join("\n"),
    },
  ];
  const rows = drift.staleLines(
    [
      { kind: "token", key: "--cds-fill-brand light", old: "#c6613f", new: "#ba5b3c" },
      { kind: "type", key: "ThemeImage", old: "present", new: null },
      { kind: "event", key: "ui.pointer", old: null, new: "present" },
      { kind: "doc", key: "interface", old: "aaaaaaaaaaaaaaaa", new: "bbbbbbbbbbbbbbbb" },
    ],
    files
  );
  assert.deepEqual(rows[0].strong.map((l) => l.line), [1]);
  assert.deepEqual(rows[0].mentions.map((l) => l.line), [2]);
  assert.equal(rows[0].obs, true);
  assert.deepEqual(rows[1].strong.map((l) => l.line), [3]);
  assert.deepEqual(rows[1].mentions.map((l) => l.line), [5], "a line that already says the key is gone is no longer stale");
  assert.equal(rows[2].strong.length + rows[2].mentions.length, 0, "an added name with no line touches nothing");
  assert.deepEqual(rows[3].mentions.map((l) => l.line), [4]);
});

const ts = (() => {
  try {
    return require("typescript");
  } catch {}
  const root = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["root", "-g"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  }).stdout?.trim();
  try {
    return root ? require(path.join(root, "typescript")) : null;
  } catch {
    return null;
  }
})();

test("the API extractor lists events, $ calls, elements and types", { skip: !ts && "typescript not found" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-drift-test-"));
  const f = path.join(dir, "claude-code.d.ts");
  fs.writeFileSync(
    f,
    `// Written by Claude Code 9.9.9.
declare module 'claude-code' {
  type CoreEventOf = { 'tool.call': { a: 1 }; 'ui.render': { b: 2 } };
  export type EventOf = CoreEventOf & { 'ui.pointer': { c: 3 } };
  interface CoreEngineInterface { ui: { open(x: string): void; toast(x: string): void; readonly id: string }; clock: { now(): number } }
  export interface EngineInterface extends CoreEngineInterface {}
  export interface Elements { desktop: { Box: unknown; Shader: unknown }; terminal: { Box: unknown } }
  export type ThemeSound = { a: number };
}
`
  );
  try {
    assert.deepEqual(drift.apiOf(f, ts), {
      events: ["tool.call", "ui.pointer", "ui.render"],
      calls: ["clock.now", "ui.id", "ui.open", "ui.toast"],
      components: ["desktop.Box", "desktop.Shader", "terminal.Box"],
      types: ["CoreEngineInterface", "CoreEventOf", "Elements", "EngineInterface", "EventOf", "ThemeSound"],
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("isGateUnchanged never treats null dts === null dts, carried types, or failed docs as unchanged", () => {
  const old = base();
  const gate = {
    desktop: old.sources.desktop.version,
    asar: old.sources.desktop.asarSha256,
    engine: old.sources_engine.version,
    dts: old.sources_engine.dtsSha256,
    docs: { ...old.docs },
  };
  assert.equal(drift.isGateUnchanged(old, gate), true);

  // A baseline with no colors read nothing to compare, so it must NOT short-circuit either
  assert.equal(drift.isGateUnchanged({ ...base(), tokens: null }, gate), false);

  // Nor does a baseline that already found the preview broken: the same broken state twice is not good news
  assert.equal(drift.isGateUnchanged({ ...base(), anchors: { ...old.anchors, locate: "broken" } }, gate), false);

  // Null dts on both sides must NOT short-circuit to unchanged (exit 0)
  const nullOld = { ...base(), sources_engine: { version: "2.1.1", dtsVersion: null, dtsSha256: null }, api: null };
  assert.equal(drift.isGateUnchanged(nullOld, { ...gate, dts: null }), false);

  // Carried engine types in baseline must NOT short-circuit to unchanged
  const carriedOld = { ...base(), sources_engine: { ...old.sources_engine, carried: true } };
  assert.equal(drift.isGateUnchanged(carriedOld, gate), false);

  // Failed docs fetch must NOT short-circuit to unchanged unless --no-docs
  const badDocs = { ...gate.docs, api: "fetch-failed" };
  const badDocsOld = { ...base(), docs: badDocs };
  assert.equal(drift.isGateUnchanged(badDocsOld, { ...gate, docs: badDocs }), false);
  assert.equal(drift.isGateUnchanged(badDocsOld, { ...gate, docs: badDocs }, { noDocs: true }), true);
});

test("CLI parseArgs and exit codes: --help exits 0, unknown flag and missing input files exit 2 (not 3), compare reports 0/1/3", () => {
  const SCRIPT = path.join(__dirname, "..", "scripts", "mod-drift.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-drift-cli-"));
  try {
    const runCli = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

    const help = runCli(["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /mod-drift:/);

    assert.equal(runCli(["--bogus"]).status, 2);
    assert.equal(runCli(["compare", path.join(dir, "nope-a.json"), path.join(dir, "nope-b.json")]).status, 2);
    assert.equal(runCli(["compare", path.join(dir, "only-one.json")]).status, 2);
    assert.equal(runCli(["stale", path.join(dir, "nope-report.json")]).status, 2);
    assert.equal(runCli(["from-tsv", path.join(dir, "nope.tsv"), "--desktop-version", "1.0"]).status, 2);
    assert.equal(runCli(["snapshot", "--asar", path.join(dir, "nope.asar")]).status, 2);

    const aPath = path.join(dir, "a.json");
    const bPath = path.join(dir, "b.json");
    const missingApiPath = path.join(dir, "missing-api.json");
    const changedPath = path.join(dir, "changed.json");
    fs.writeFileSync(aPath, drift.stable(base()));
    fs.writeFileSync(bPath, drift.stable(base()));
    fs.writeFileSync(missingApiPath, drift.stable({ ...base(), api: null }));
    const changed = base();
    changed.sources.desktop.version = "2.0";
    fs.writeFileSync(changedPath, drift.stable(changed));

    assert.equal(runCli(["compare", aPath, bPath, "--json"]).status, 0);
    assert.equal(runCli(["compare", aPath, changedPath, "--json"]).status, 1);
    assert.equal(runCli(["compare", aPath, missingApiPath, "--json"]).status, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("every child process invocation in mod-drift.mjs passes closed stdin stdio", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "scripts", "mod-drift.mjs"), "utf8");
  const childCalls = src.split(/\r?\n/).filter((l) => /\b(spawnSync|execFileSync|spawn|execFile)\s*\(/.test(l));
  assert.ok(childCalls.length >= 4, `expected >=4 child calls, found ${childCalls.length}`);
  for (const line of childCalls) {
    assert.match(line, /stdio:\s*(?:'ignore'|"ignore"|\[\s*['"]ignore['"])/, `missing closed stdin stdio: ${line.trim()}`);
  }
});

test("every child process invocation in mod-drift.mjs passes a timeout option", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "scripts", "mod-drift.mjs"), "utf8");
  const childCalls = src.split(/\r?\n/).filter((l) => /\b(spawnSync|execFileSync|spawn|execFile)\s*\(/.test(l));
  assert.ok(childCalls.length >= 4, `expected >=4 child calls, found ${childCalls.length}`);
  for (const line of childCalls) {
    assert.match(line, /\btimeout\b/, `missing timeout option: ${line.trim()}`);
  }
});

test("docsOf aborts hanging fetches via AbortSignal.timeout and labels them fetch-timeout", async () => {
  const hanging = (_url, opts) =>
    new Promise((_resolve, reject) => {
      assert.ok(opts?.signal, "fetcher must receive an AbortSignal");
      const socketHold = setTimeout(() => {}, 5000);
      opts.signal.addEventListener("abort", () => {
        clearTimeout(socketHold);
        reject(opts.signal.reason ?? Object.assign(new Error("aborted"), { name: "TimeoutError" }));
      });
    });
  const t0 = performance.now();
  const docs = await drift.docsOf(hanging, { timeoutMs: 30, concurrency: 4 });
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 1000, `expected fast timeout, took ${elapsed} ms`);
  for (const p of drift.DOC_PAGES) {
    assert.equal(docs[p], "fetch-timeout");
  }
  const snap = { ...base(), docs };
  const r = drift.compare(base(), snap);
  assert.equal(r.code, 3);
  assert.equal(r.findings.length, 0);
  assert.equal(r.sourceMissing.length, drift.DOC_PAGES.length);
  const carried = drift.nextLatest(base(), snap);
  assert.deepEqual(carried.docs, base().docs);
});

test("nextLatest preserves previous docs when an offline or --no-docs snapshot omits docs", () => {
  const old = base();
  const offlineSnap = base();
  delete offlineSnap.docs;
  const carried = drift.nextLatest(old, offlineSnap);
  assert.deepEqual(carried.docs, old.docs);
});

test("resolvePreviewTools falls back to local disk outside git, but fails closed when --mod-kit-ref is explicit", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-drift-offline-"));
  const cache = path.join(dir, "cache");
  const fakeRoot = path.join(dir, "plugin-root");
  try {
    const previewDir = path.join(fakeRoot, "scripts", "desktop-preview");
    fs.mkdirSync(previewDir, { recursive: true });
    fs.writeFileSync(path.join(previewDir, "asar.mjs"), "export const extractAsar = () => {}\n");
    fs.writeFileSync(path.join(previewDir, "locate.mjs"), "export const locate = () => ({})\n");

    const local = drift.resolvePreviewTools(null, { root: fakeRoot, cache });
    assert.equal(local.source, "local");
    assert.match(local.ref, /^local-[0-9a-f]{12}$/);
    assert.equal(local.asarPath, path.join(previewDir, "asar.mjs"));
    assert.equal(local.locatePath, path.join(previewDir, "locate.mjs"));

    assert.throws(() => drift.resolvePreviewTools("HEAD", { root: fakeRoot, cache }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI validates --timeout-ms and accepts --offline in --help", () => {
  const SCRIPT = path.join(__dirname, "..", "scripts", "mod-drift.mjs");
  const runCli = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--offline/);
  assert.match(help.stdout, /--timeout-ms/);

  for (const bad of ["0", "-10", "NaN", "abc"]) {
    const r = runCli(["snapshot", "--timeout-ms", bad]);
    assert.equal(r.status, 2, bad);
    assert.match(r.stderr, /--timeout-ms/);
  }
});

test("the base palette is read whether its selector list opens with one :where or two", () => {
  const split = CSS.replace(":where(:root,:host),:where([data-cds-unthemed])", ":where(:root),:where(:host),:where([data-cds-unthemed])");
  assert.notEqual(split, CSS);
  assert.deepEqual(drift.tokensOf(split), drift.tokensOf(CSS));
});

test("a color link only one side could follow is a missing source, never a color that changed", () => {
  const n = base();
  n.tokens["--cds-a"] = ["var(--cds-lost)", "#111", "", "", ""];
  const r = drift.compare(base(), n);
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.sourceMissing.map((f) => f.key), ["token links"]);
  assert.match(r.sourceMissing[0].new, /^1 links have no value.*--cds-lost/);
  assert.equal(r.code, 3);
  n.tokens["--cds-a"][1] = "#222";
  assert.deepEqual(drift.compare(base(), n).findings.map((f) => f.key), ["--cds-a dark"], "the value both sides read is still compared");
});

test("a source neither snapshot holds is named as missing, exit 3, never no change", () => {
  const without = () => ({ ...base(), tokens: null, anchors: null });
  const r = drift.compare(without(), without());
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.sourceMissing.map((f) => f.key).sort(), ["anchor", "token"]);
  assert.equal(r.code, 3);
});

test("a docs page the baseline never held is a missing source, not a page with no change", () => {
  const a = base();
  a.docs.api = "fetch-failed";
  const r = drift.compare(a, base());
  assert.deepEqual(r.findings, []);
  assert.deepEqual(r.sourceMissing.map((f) => f.key), ["doc.api"]);
  assert.equal(r.code, 3);
});
