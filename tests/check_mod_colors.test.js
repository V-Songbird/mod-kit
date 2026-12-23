"use strict";

// Tests for scripts/check-mod-colors.js against tests/fixtures/mod-colors/: a mod
// that paints only with theme keys and approved Svg colors passes, and each kind of raw color
// fails. The types file there stands in for the engine's, so the tests need no Claude Code.

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "..", "scripts", "check-mod-colors.js");
const FIX = path.join(__dirname, "fixtures", "mod-colors");
const TYPES = path.join(FIX, "types.d.ts");
const EXCEPTIONS = path.join(FIX, "exceptions.json");

const made = [];
const tempDir = (prefix) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  made.push(d);
  return d;
};
after(() => {
  for (const d of made) fs.rmSync(d, { recursive: true, force: true });
});

function run(args) {
  const out = path.join(tempDir("mod-colors-"), "out.json");
  const r = spawnSync(process.execPath, [SCRIPT, "--types", TYPES, "--json", out, ...args], { encoding: "utf8" });
  return { status: r.status, report: r.status === 2 ? null : JSON.parse(fs.readFileSync(out, "utf8")), stderr: r.stderr };
}

test("a mod with theme keys and approved Svg colors passes", () => {
  const r = run(["--exceptions", EXCEPTIONS, path.join(FIX, "pass-mod")]);
  assert.equal(r.status, 0, JSON.stringify(r.report));
  assert.deepEqual(r.report.summary, { mods: 1, themeKeys: 5, violations: 0, pending: 0, themeInputs: 0 });
});

test("a theme's raw palette is theme input, the generated make-colors.js is not read, and a raw painted color still fails", () => {
  const r = run([path.join(FIX, "theme-mod")]);
  assert.equal(r.status, 1);
  assert.deepEqual(r.report.summary, { mods: 1, themeKeys: 5, violations: 1, pending: 0, themeInputs: 3 });
  assert.deepEqual(r.report.findings.filter((f) => f.status === "violation").map((f) => `${f.rule}:${f.value}`), ["raw-color-prop:#ff0000"]);
  assert.ok(r.report.findings.every((f) => f.file === "hooks/register.tsx"));
});

test("in a theme, a file that paints a prop by name keeps its raw literals as violations, and stop-color is not a prop", () => {
  const r = run([path.join(FIX, "theme-named-mod")]);
  assert.equal(r.status, 1);
  assert.deepEqual(r.report.findings.map((f) => `${f.status}:${f.rule}:${f.value}`), [
    "violation:raw-color-literal:#ff0000",
    "violation:raw-color-literal:#f4f7f6",
    "violation:raw-color-literal:#000",
  ]);
});

test("raw hex, a CSS color name and an unknown key each fail", () => {
  const r = run(["--exceptions", EXCEPTIONS, path.join(FIX, "fail-mod")]);
  assert.equal(r.status, 1);
  const got = r.report.findings.map((f) => `${f.rule}:${f.value}`).sort();
  assert.deepEqual(got, [
    "raw-color-literal:#2a78d61a",
    "raw-color-literal:#ff0000",
    "raw-color-prop:red",
    "unknown-theme-key:brand",
  ]);
});

test("a key the types leave out passes only when it is known to paint, and an approval it no longer needs is not stale", () => {
  const mod = path.join(tempDir("mod-colors-untyped-"), "untyped-mod");
  fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
  fs.writeFileSync(
    path.join(mod, "hooks", "register.tsx"),
    [
      "const FILL = 'rate_limit_fill'",
      "export const view = () => [",
      '  <Box backgroundColor="userMessageBackground"><Box backgroundColor={FILL} /></Box>,',
      '  <Box backgroundColor="composerSidebarBackground" borderColor="rate_limit_empty" />,',
      '  <Box backgroundColor="userMessageBackgroun" />,',
      "]",
    ].join("\n") + "\n"
  );
  const file = path.join(tempDir("mod-colors-untyped-ex-"), "allow.json");
  fs.writeFileSync(file, JSON.stringify([{ file: "mods/untyped-mod/hooks/register.tsx", value: "rate_limit_fill", reason: "meter fill", by: "fixture owner", approved: "2026-11-03" }]));
  for (const args of [[mod], ["--exceptions", file, mod]]) {
    const r = run(args);
    assert.equal(r.status, 1, JSON.stringify(r.report));
    assert.deepEqual(r.report.findings.map((f) => `${f.rule}:${f.value}`), ["unknown-theme-key:userMessageBackgroun"]);
  }
});

test("Svg colors without an exceptions file fail", () => {
  const r = run([path.join(FIX, "pass-mod")]);
  assert.equal(r.status, 1);
  assert.equal(r.report.summary.violations, 2);
});

test("an exception without approval is pending, and one the source no longer holds is stale", () => {
  const dir = tempDir("mod-colors-ex-");
  const file = path.join(dir, "exceptions.json");
  const base = JSON.parse(fs.readFileSync(EXCEPTIONS, "utf8")).exceptions[0];
  fs.writeFileSync(
    file,
    JSON.stringify({
      exceptions: [
        { ...base, approvedBy: null, approvedOn: null },
        { ...base, values: ["#123456"], reason: "a value the mod dropped" },
      ],
    })
  );
  const r = run(["--exceptions", file, path.join(FIX, "pass-mod")]);
  assert.equal(r.status, 1);
  assert.equal(r.report.summary.pending, 2);
  assert.deepEqual(
    r.report.findings.filter((f) => f.rule === "stale-exception").map((f) => f.value),
    ["#123456"]
  );
});

test("a flat exceptions list, the format mod-check's --allow takes, approves the same values", () => {
  const file = path.join(tempDir("mod-colors-flat-"), "allow.json");
  const entry = (value) => ({ file: "mods/pass-mod/hooks/register.tsx", value, reason: "Svg icon fill", by: "fixture owner", approved: "2026-11-03" });
  fs.writeFileSync(file, JSON.stringify([entry("#184f95"), entry("#6da7ec"), { ...entry("#123456"), file: "other-mod/hooks/register.tsx" }]));
  const r = run(["--exceptions", file, path.join(FIX, "pass-mod")]);
  assert.equal(r.status, 0, JSON.stringify(r.report));
  assert.equal(r.report.findings.length, 0);
});

test("a flat rgba() entry excuses rgba(, and an unused entry is stale only once its file no longer holds the value", () => {
  const mod = path.join(tempDir("mod-colors-named-"), "named-mod");
  fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(mod, "hooks", "register.tsx"), "const FILL = 'meter_fill'\nconst SHADE = 'rgba(0, 0, 0, 0.5)'\nexport const fill = FILL + SHADE\n");
  const file = path.join(tempDir("mod-colors-named-ex-"), "allow.json");
  const entry = (value) => ({ file: "named-mod/hooks/register.tsx", value, reason: "test", by: "fixture owner", approved: "2026-11-03" });
  fs.writeFileSync(file, JSON.stringify([entry("rgba()"), entry("meter_fill"), entry("gone_fill")]));
  const r = run(["--exceptions", file, mod]);
  assert.deepEqual(r.report.findings.map((f) => `${f.rule}:${f.value}`), ["stale-exception:gone_fill"]);
});

test("a types file with no ThemeKey union is a usage error", () => {
  const bad = spawnSync(process.execPath, [SCRIPT, "--types", EXCEPTIONS, path.join(FIX, "pass-mod")], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /no ThemeKey union/);
});

test("resolves const, object, dynamic index, ternary and relative-import color bindings without flagging ternary conditions", () => {
  const mod = path.join(tempDir("mod-colors-const-"), "const-mod");
  fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
  fs.writeFileSync(
    path.join(mod, "hooks", "palette.ts"),
    [
      "export const IMPORTED_BAD = 'brand'",
      "export const IMPORTED_CSS = 'orange'",
      "export const IMPORTED_OK = 'success'",
    ].join("\n") + "\n"
  );
  fs.writeFileSync(
    path.join(mod, "hooks", "register.tsx"),
    [
      "import { IMPORTED_BAD, IMPORTED_CSS, IMPORTED_OK } from './palette.js'",
      "const LOCAL_KEY = 'ghost'",
      "const LOCAL_CSS = 'red'",
      "const MAP: Record<string, string> = { ok: 'success', bad: 'crimsonKey', nested: { css: 'blue' } } as const",
      "export const register = (mode: string, key: string) => {",
      "  const c = 'success'",
      "  const a = <Text color={c} />",
      "  const b = <Text color={LOCAL_KEY} backgroundColor={LOCAL_CSS} />",
      "  const d = <Text color={MAP.bad} borderColor={MAP.nested.css} />",
      "  const e = <Text color={MAP[key]} />",
      "  const f = <Text color={mode === 'dark' ? IMPORTED_OK : IMPORTED_BAD} borderTopColor={mode === 'light' && IMPORTED_CSS} />",
      // The type on one branch hides neither the other branch nor what stands after ?? or ||.
      "  const g = <Text color={mode ? 'success' as const : 'purple'} backgroundColor={(key as Tint) ?? 'teal'} borderColor={(mode ? 'olive' : 'success') as const} />",
      "  const h = <Text color={key as Tint || 'navy' as const} />",
      "  return [a, b, d, e, f, g, h]",
      "}",
    ].join("\n") + "\n"
  );
  const r = run([mod]);
  assert.equal(r.status, 1);
  const got = r.report.findings.map((f) => `${f.rule}:${f.value}`).sort();
  assert.deepEqual(got, [
    "raw-color-prop:blue",
    "raw-color-prop:blue",
    "raw-color-prop:navy",
    "raw-color-prop:olive",
    "raw-color-prop:orange",
    "raw-color-prop:purple",
    "raw-color-prop:red",
    "raw-color-prop:teal",
    "unknown-theme-key:brand",
    "unknown-theme-key:crimsonKey",
    "unknown-theme-key:crimsonKey",
    "unknown-theme-key:ghost",
  ]);
});

test("cross-file raw theme palette imported into a painted prop is caught as raw-color-prop", () => {
  const mod = path.join(tempDir("mod-colors-theme-import-"), "theme-import-mod");
  fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
  fs.writeFileSync(path.join(mod, "hooks", "theme.ts"), "export const TINT = '#123456'\nexport const set = ($) => $.theme.set({ glass: { tint: TINT } })\n");
  fs.writeFileSync(path.join(mod, "hooks", "band.tsx"), "import { TINT } from './theme.js'\nexport const view = () => <Text color={TINT}>hi</Text>\n");
  const r = run([mod]);
  assert.equal(r.status, 1);
  assert.ok(r.report.findings.some((f) => f.file === "hooks/band.tsx" && f.rule === "raw-color-prop" && f.value === "#123456"), JSON.stringify(r.report.findings));
});

test("CLI parseArgs: --help exits 0, unknown flag, missing mod dir and missing --exceptions exit 2 without stack traces", () => {
  const help = spawnSync(process.execPath, [SCRIPT, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node scripts\/check-mod-colors\.js/);

  const bogus = spawnSync(process.execPath, [SCRIPT, "--bogus", path.join(FIX, "pass-mod")], { encoding: "utf8" });
  assert.equal(bogus.status, 2);
  assert.doesNotMatch(bogus.stderr, /\n\s+at /);

  const missingMod = spawnSync(process.execPath, [SCRIPT, "--types", TYPES, path.join(FIX, "does-not-exist")], { encoding: "utf8" });
  assert.equal(missingMod.status, 2);
  assert.match(missingMod.stderr, /not found/);
  assert.doesNotMatch(missingMod.stderr, /\n\s+at /);

  const missingEx = spawnSync(process.execPath, [SCRIPT, "--types", TYPES, "--exceptions", path.join(FIX, "nope.json"), path.join(FIX, "pass-mod")], { encoding: "utf8" });
  assert.equal(missingEx.status, 2);
  assert.match(missingEx.stderr, /--exceptions/);
  assert.doesNotMatch(missingEx.stderr, /\n\s+at /);
});

test("OBJ[dyn].prop resolves only the named property without false positives on sibling fields", () => {
  const mod = path.join(tempDir("mod-colors-dynprop-"), "dynprop-mod");
  fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
  fs.writeFileSync(
    path.join(mod, "hooks", "register.tsx"),
    [
      "const MARK: Record<string, { glyph: string; label: string; color: string }> = {",
      "  running: { glyph: '●', label: 'Running', color: 'success' },",
      "  idle: { glyph: '○', label: 'Idle', color: 'subtle' },",
      "} as const",
      "const NESTED = {",
      "  dark: { ok: { title: 'Clean', fg: 'success' }, bad: { title: 'Warn', fg: 'crimsonKey' } },",
      "}",
      "const ENTRY = { glyph: '!', color: 'warning' }",
      "const BY_KIND = { a: ENTRY }",
      "export const view = (status: string, mode: string, state: string, kind: string) => [",
      "  <Text color={MARK[status].color} borderColor={MARK[status]?.['color']} />,",
      "  <Text color={BY_KIND[kind].color} />,",
      "  <Text backgroundColor={NESTED[mode][state].fg} />,",
      "]",
    ].join("\n") + "\n"
  );
  const r = run([mod]);
  assert.equal(r.status, 1, JSON.stringify(r.report));
  const got = r.report.findings.map((f) => `${f.rule}:${f.value}`);
  assert.deepEqual(got, ["unknown-theme-key:crimsonKey"]);
});

test("in-process checkModColors export matches CLI and normalizes backslash and ./ paths in flat exceptions", () => {
  const { checkModColors } = require(SCRIPT);
  const file = path.join(tempDir("mod-colors-norm-"), "allow.json");
  const entry = (filePath, value) => ({ file: filePath, value, reason: "Svg icon fill", by: "fixture owner", approved: "2026-11-03" });
  fs.writeFileSync(
    file,
    JSON.stringify([
      entry(".\\pass-mod\\hooks\\register.tsx", "#184f95"),
      entry("./hooks/register.tsx", "#6da7ec"),
    ])
  );
  const res = checkModColors({ mods: [path.join(FIX, "pass-mod")], types: TYPES, exceptionsFile: file });
  assert.equal(res.exitCode, 0, JSON.stringify(res.findings));
  assert.equal(res.findings.length, 0);
});

test("a painted color put together from pieces is a raw color, whatever its pieces are named", () => {
  const mod = path.join(tempDir("mod-colors-built-"), "built-mod");
  fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
  fs.writeFileSync(
    path.join(mod, "hooks", "register.tsx"),
    [
      "const hex = 'a1b2c3', tone = 'success'",
      "export const a = <Text color={`#${hex}`} />",
      "export const b = <Text color={'#' + hex} />",
      "export const c = <Text color={`#a1b2c3${'80'}`} />",
      "export const d = <Text color={`rgb(${hex})`} />",
      "export const e = <Text color={tone} />",
      "export const f = <Text color={`${tone}`} />",
    ].join("\n") + "\n"
  );
  const r = run([mod]);
  assert.equal(r.status, 1);
  assert.deepEqual(
    r.report.findings.map((f) => `${f.line}:${f.rule}:${f.value}`),
    ["2:raw-color-prop:#${hex}", "3:raw-color-prop:'#' + hex", "4:raw-color-prop:#a1b2c3${'80'}", "5:raw-color-literal:rgb"]
  );
  const flat = path.join(path.dirname(mod), "allow.json");
  const values = ["#${hex}", "'#' + hex", "#a1b2c3${'80'}", "rgb"];
  fs.writeFileSync(flat, JSON.stringify(values.map((value) => ({ file: "hooks/register.tsx", value, reason: "x", by: "x", approved: "2026-01-02" }))));
  const allowed = run(["--exceptions", flat, mod]);
  assert.equal(allowed.status, 0, JSON.stringify(allowed.report));
});
