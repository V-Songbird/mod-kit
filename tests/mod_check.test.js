"use strict";

// Tests for scripts/mod-check.mjs on tests/fixtures/mod-check/ and tests/fixtures/mod-colors/. They run only the
// checks that need no Claude Code (colors, look, and types when `tsc` is on PATH), and validate when `claude` is on
// PATH, and assert each exit code and finding.

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "..", "scripts", "mod-check.mjs");
const FIX = path.join(__dirname, "fixtures", "mod-check");
const COLORS = path.join(__dirname, "fixtures", "mod-colors");
const HAS_TSC = spawnSync("tsc", ["--version"], { shell: true }).status === 0;
const HAS_CLAUDE = spawnSync("claude", ["--version"], { shell: true }).status === 0;

// No bundled skills unless a test names a root: the machine's own would change what colors finds.
const NO_BUNDLED = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-bundled-"));
after(() => fs.rmSync(NO_BUNDLED, { recursive: true, force: true }));

function check(args, bundled = NO_BUNDLED) {
  const r = spawnSync(process.execPath, [SCRIPT, "--json", ...args], { encoding: "utf8", env: { ...process.env, MOD_KIT_BUNDLED_SKILLS: bundled } });
  let report = null;
  try { report = JSON.parse(r.stdout); } catch {}
  return { status: r.status, report, stderr: r.stderr };
}
const look = (name, extra = []) => check(["--only", "look", ...extra, path.join(FIX, name)]);
const values = (r) => r.report.mods[0].checks[0].findings.map((f) => `${f.message.split(":")[0]}:${f.rule}:${f.value}`).sort();

for (const name of ["look-pass", "look-caps-pass", "look-gap-pass"]) {
  test(`${name} passes the look check`, () => {
    const r = look(name);
    assert.equal(r.status, 0, JSON.stringify(r.report));
    assert.equal(r.report.ok, true);
  });
}

test("look-fail breaks one rule per check, each with its rule and a fix", () => {
  const r = look("look-fail");
  assert.equal(r.status, 1);
  assert.deepEqual(values(r), [
    "alt:17:alt=\"\"",
    "caps:9:USAGE",
    "child:4:<Box>",
    "fragment:17:<>",
    "glyph:6:▰▰▱▱",
    "locale:15:.toLocaleDateString()",
    "next:sites:AbovePrompt",
    "next:sites:SessionMode",
    "size:2:height=0.3",
    "title:14:Contexto",
  ].sort());
  for (const f of r.report.mods[0].checks[0].findings) {
    assert.ok(f.file.startsWith("hooks/") && f.line > 0 && f.fix, JSON.stringify(f));
  }
});

for (const [name, says] of [
  ["look-caps-fail", "caps"],
  ["look-digit-fail", "caps"],
  ["look-ternary-fail", "caps"],
  ["look-meter-fail", "glyph"],
  ["look-gap-fail", 'gap key="actions"'],
  ["look-wrap-fail", 'rowGap key="band"'],
]) {
  test(`${name} fails with ${says}`, () => {
    const r = look(name);
    assert.equal(r.status, 1);
    assert.ok(values(r).some((v) => v.includes(says)), values(r).join("\n"));
  });
}

test("an allow entry excuses one value, and a malformed one is a usage error", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-"));
  try {
    const ok = path.join(dir, "ok.json");
    fs.writeFileSync(ok, JSON.stringify([{ file: "hooks/register.tsx", value: 'gap key="actions"', reason: "fixture", by: "owner", approved: "2026-12-09" }]));
    assert.equal(look("look-gap-fail", ["--allow", ok]).status, 0);
    const bad = path.join(dir, "bad.json");
    fs.writeFileSync(bad, JSON.stringify([{ file: "hooks/register.tsx", value: "x" }]));
    const r = spawnSync(process.execPath, [SCRIPT, "--only", "look", "--allow", bad, path.join(FIX, "look-gap-fail")], { encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /allow entry needs/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the colors check reports rule 1 findings through mod-check", () => {
  const r = check(["--only", "colors", "--types", path.join(COLORS, "types.d.ts"), "--exceptions", path.join(COLORS, "exceptions.json"), path.join(COLORS, "fail-mod")]);
  assert.equal(r.status, 1);
  const f = r.report.mods[0].checks[0].findings;
  assert.equal(f.length, 4);
  assert.ok(f.every((x) => x.rule === "1" && x.check === "colors"));
});

test("colors with no engine types is an error with a fix hint, exit 2", () => {
  const r = check(["--only", "colors", path.join(FIX, "look-pass")]);
  assert.equal(r.status, 2);
  const c = r.report.mods[0].checks[0];
  assert.equal(c.status, "error");
  assert.match(c.fix_hint, /--types/);
});

test("colors with no engine types takes the bundled plugin-authoring types unpacked last, and names them", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-bundled-"));
  try {
    const put = (version, hash, mtime) => {
      const dir = path.join(root, version, hash, "plugin-authoring", "types");
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(path.join(COLORS, "types.d.ts"), path.join(dir, "claude-code.d.ts"));
      fs.utimesSync(path.join(dir, "claude-code.d.ts"), mtime, mtime);
      return path.join(dir, "claude-code.d.ts");
    };
    put("2.1.300", "old", new Date("2026-01-01"));
    const newest = put("2.1.341", "new", new Date("2026-12-01"));
    const r = check(["--only", "colors", path.join(FIX, "look-pass")], root);
    const c = r.report.mods[0].checks[0];
    assert.equal(c.status, "pass", JSON.stringify(c));
    assert.equal(c.types_from, newest);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a folder that is not a plugin, an unknown check and no mod are usage errors", () => {
  for (const args of [[FIX], ["--only", "nope", path.join(FIX, "look-pass")], []]) {
    assert.equal(spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" }).status, 2, args.join(" "));
  }
});

test("a mod with no tsconfig.json skips types with a reason", () => {
  const r = check(["--only", "types", path.join(FIX, "look-pass")]);
  assert.equal(r.status, 0);
  assert.equal(r.report.mods[0].checks[0].status, "skipped");
});

test("a mod with no tsconfig.json is type-checked against the bundled types, and its own errors are findings", { skip: !HAS_TSC && "tsc is not on PATH" }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-bundled-"));
  try {
    const types = path.join(root, "2.1.341", "h", "plugin-authoring", "types");
    fs.mkdirSync(types, { recursive: true });
    fs.writeFileSync(path.join(types, "claude-code.d.ts"), "declare module 'claude-code' { export const version: string }\n");
    const mod = path.join(root, "my mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.mkdirSync(path.join(mod, "hooks"));
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "m" }));
    const src = path.join(mod, "hooks", "register.ts");
    fs.writeFileSync(src, "import { version } from 'claude-code'\nexport const v: string = version\n");
    const clean = check(["--only", "types", mod], root).report.mods[0].checks[0];
    assert.equal(clean.status, "pass", JSON.stringify(clean));
    assert.equal(clean.types_from, path.join(types, "claude-code.d.ts"));
    fs.writeFileSync(src, "import { version } from 'claude-code'\nexport const v: number = version\n");
    const bad = check(["--only", "types", mod], root);
    assert.equal(bad.status, 1);
    assert.deepEqual(bad.report.mods[0].checks[0].findings.map((f) => [f.file, f.line, f.rule]), [["hooks/register.ts", 2, "TS2322"]]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("a validate error printed ahead of the warnings is a finding, not lost above the tail", { skip: !HAS_CLAUDE && "claude is not on PATH" }, () => {
  const r = check(["--only", "validate", path.join(FIX, "validate-import-fail")]);
  assert.equal(r.status, 1, JSON.stringify(r.report));
  const c = r.report.mods[0].checks[0];
  // When the parse finds nothing, print a fresh run's streams apart: the report keeps only a 20-line tail.
  const raw = () => {
    const v = spawnSync("claude", ["plugin", "validate", path.join(FIX, "validate-import-fail")], { encoding: "utf8", shell: true });
    return `report: ${JSON.stringify(c)}\nrerun status ${v.status}\n--- stdout\n${v.stdout}\n--- stderr\n${v.stderr}`;
  };
  if (c.status !== "fail" || c.findings?.length !== 1) assert.fail(raw());
  const [f] = c.findings;
  assert.equal(f.file, "types");
  assert.equal(f.line, 1);
  assert.equal(f.check, "validate");
  assert.match(f.message, /import/);
  assert.ok(f.rule && f.value && f.fix, JSON.stringify(f));
  assert.ok(c.output, "the tail stays in output");
});

test("--allow that is not a JSON array is a usage error, not a crash", () => {
  const file = path.join(NO_BUNDLED, "allow.json");
  fs.writeFileSync(file, "{}");
  const r = check(["--allow", file, path.join(FIX, "look-pass")]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--allow takes a JSON array/);
});

// A run cut off by --timeout says so, rather than reading the missing output as a clean mod with broken engine types.
for (const [name, args, opts] of [
  ["types", ["--only", "types", path.join(FIX, "types-pass")], { skip: !HAS_TSC && "tsc is not on PATH" }],
  ["colors", ["--only", "colors", "--types", path.join(COLORS, "types.d.ts"), "--exceptions", path.join(COLORS, "exceptions.json"), path.join(COLORS, "fail-mod")], {}],
]) {
  test(`a ${name} run cut off by --timeout reports a timeout, exit 2`, opts, () => {
    const r = check(["--timeout", "0.001", ...args]);
    assert.equal(r.status, 2, r.stderr || JSON.stringify(r.report));
    const c = r.report.mods[0].checks[0];
    assert.equal(c.status, "error", JSON.stringify(c));
    assert.match(c.reason, /timed out/);
    assert.match(c.fix_hint, /Raise --timeout/);
  });
}

for (const [name, want, status] of [
  ["types-pass", 0, "pass"],
  ["types-fail", 1, "fail"],
  ["types-engine-fail", 2, "error"],
  ["types-engine-semantic", 1, "fail"],
  ["types-engine-clean", 2, "error"],
]) {
  test(`${name}: types exits ${want}`, { skip: !HAS_TSC && "tsc is not on PATH" }, () => {
    const r = check(["--only", "types", path.join(FIX, name)]);
    assert.equal(r.status, want, JSON.stringify(r.report));
    assert.equal(r.report.mods[0].checks[0].status, status);
  });
}
