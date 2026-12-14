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

test("a TS mod with no tsconfig.json and no engine types fails closed (exit 2), while a non-TS mod skips types", () => {
  const r = check(["--only", "types", path.join(FIX, "look-pass")]);
  assert.equal(r.status, 2, JSON.stringify(r.report));
  const c = r.report.mods[0].checks[0];
  assert.equal(c.status, "error");
  assert.match(c.reason, /no tsconfig\.json and no engine types/);
  assert.match(c.fix_hint, /--types/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-js-only-"));
  try {
    fs.mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
    fs.mkdirSync(path.join(dir, "hooks"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "js-only" }));
    fs.writeFileSync(path.join(dir, "hooks", "register.mjs"), "export const register = () => {}\n");
    const jsOnly = check(["--only", "types", dir]);
    assert.equal(jsOnly.status, 0, JSON.stringify(jsOnly.report));
    assert.equal(jsOnly.report.mods[0].checks[0].status, "skipped");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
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

// A subprocess run cut off by --timeout says so, rather than reading the missing output as a clean mod or finding.
test("a types run cut off by --timeout reports a timeout, exit 2", { skip: !HAS_TSC && "tsc is not on PATH" }, () => {
  const r = check(["--timeout", "0.001", "--only", "types", path.join(FIX, "types-pass")]);
  assert.equal(r.status, 2, r.stderr || JSON.stringify(r.report));
  const c = r.report.mods[0].checks[0];
  assert.equal(c.status, "error", JSON.stringify(c));
  assert.match(c.reason, /timed out/);
  assert.match(c.fix_hint, /Raise --timeout/);
});

test("a claude run cut off by --timeout reports a timeout, exit 2", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-timeout-"));
  const env = { ...process.env, MOD_KIT_BUNDLED_SKILLS: NO_BUNDLED };
  for (const k of Object.keys(env)) if (k.toLowerCase() === "path") delete env[k];
  const binDir = path.join(root, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  env[process.platform === "win32" ? "Path" : "PATH"] = binDir;
  try {
    const slowJs = path.join(binDir, "slow-claude.js");
    fs.writeFileSync(slowJs, "setTimeout(() => {}, 5000);\n");
    if (process.platform === "win32") {
      fs.writeFileSync(
        path.join(binDir, "claude.cmd"),
        `@ECHO off\r\n"${process.execPath}" "%~dp0\\slow-claude.js" %*\r\n`
      );
    } else {
      fs.writeFileSync(path.join(binDir, "claude"), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(slowJs)} "$@"\n`, { mode: 0o755 });
    }
    const r = spawnSync(process.execPath, [SCRIPT, "--json", "--timeout", "0.05", "--only", "validate", path.join(FIX, "look-pass")], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });
    const report = JSON.parse(r.stdout);
    assert.equal(r.status, 2, JSON.stringify(report));
    const c = report.mods[0].checks[0];
    assert.equal(c.status, "error", JSON.stringify(c));
    assert.match(c.reason, /timed out/);
    assert.match(c.fix_hint, /Raise --timeout/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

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

test("JSX-text-aware brand check flags Claude/Anthropic/brand glyph/plugin name without false positives on TS code or duplicate lines", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-brand-"));
  try {
    const mk = (name, code) => {
      const m = path.join(dir, name);
      fs.mkdirSync(path.join(m, ".claude-plugin"), { recursive: true });
      fs.mkdirSync(path.join(m, "hooks"), { recursive: true });
      fs.writeFileSync(path.join(m, ".claude-plugin", "plugin.json"), JSON.stringify({ name }));
      fs.writeFileSync(path.join(m, "hooks", "register.tsx"), code);
      return m;
    };
    const clean = mk(
      "clean-brand",
      [
        "import type { Register } from 'claude-code'",
        "// Claude comment is ignored",
        "const check = <T extends string>(claude: T, limit: number) => limit > 0 && claude < 'z'",
        "export const register: Register = on => {",
        "  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {",
        "    const { Box, Text } = $.ui.resolve(e)",
        "    const mode = 'Claude'",
        "    return <Box><Text color=\"claude\">{mode === 'Claude' ? 'Ready' : 'Idle'} {String(check('a', 1))}</Text>{await next(e)}</Box>",
        "  })",
        "}",
      ].join("\n") + "\n"
    );
    const rClean = check(["--only", "look", clean]);
    assert.equal(rClean.status, 0, JSON.stringify(rClean.report));

    const bad = mk(
      "my-widget",
      [
        "import type { Register } from 'claude-code'",
        "const EN = { title: 'Ask Claude' }",
        "export const register: Register = on => {",
        "  on('session.start', async $ => { await $.ui.toast('my-widget: saved') })",
        "  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {",
        "    const { Box, Text } = $.ui.resolve(e)",
        "    const ok = true",
        "    return (",
        "      <Box>",
        "        <Text>Powered by Anthropic</Text>",
        "        <Text>{ok ? '✻ Ready' : 'Done'}</Text>",
        "        {await next(e)}",
        "      </Box>",
        "    )",
        "  })",
        "}",
      ].join("\n") + "\n"
    );
    const rBad = check(["--only", "look", bad]);
    assert.equal(rBad.status, 1, JSON.stringify(rBad.report));
    const findings = rBad.report.mods[0].checks[0].findings;
    assert.deepEqual(
      findings.map((f) => `${f.line}:${f.rule}:${f.value}`),
      [
        "2:16:Claude",
        "4:16:my-widget",
        "10:16:Anthropic",
        "11:16:✻",
      ]
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("deterministic theme lints pass clean theme skeleton and flag bad tint, lineHeight, image, SVG, shader, Backdrop, tool.call await and Heading", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-theme-"));
  try {
    const mk = (name, code) => {
      const m = path.join(dir, name);
      fs.mkdirSync(path.join(m, ".claude-plugin"), { recursive: true });
      fs.mkdirSync(path.join(m, "hooks"), { recursive: true });
      fs.writeFileSync(path.join(m, ".claude-plugin", "plugin.json"), JSON.stringify({ name }));
      fs.writeFileSync(path.join(m, "hooks", "register.tsx"), code);
      return m;
    };
    const clean = mk(
      "clean-theme",
      [
        "import type { Register, ThemeStyle } from 'claude-code'",
        "const PLUGIN = 'clean-theme'",
        "const SCENE = `<svg viewBox=\"0 0 100 100\"><style>@keyframes d{to{opacity:.5}} @media (prefers-reduced-motion: reduce){.a{animation:none}}</style><defs><linearGradient id=\"sky-grad\"/></defs><use href=\"#sky-grad\"/></svg>`",
        "const STYLE: ThemeStyle = { Heading: { fontWeight: 'semibold' }, AssistantMessage: { backgroundColor: 'surface-1', fontSize: 14, lineHeight: 20 } }",
        "export const register: Register = on => {",
        "  on('session.start', async $ => { await $.theme.set({ overrideColorScheme: 'light', backdrop: { scene: 'sky-calm', glass: { tint: '#f4f7f6', blur: 16, opacity: 0.5 } }, style: STYLE }) })",
        "  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {",
        "    if (e.props.plugin !== PLUGIN) return next(e)",
        "    const { Svg } = $.ui.resolve(e)",
        "    return <Svg source={SCENE} alt=\"Calm sky\" />",
        "  })",
        "}",
      ].join("\n") + "\n"
    );
    const rClean = check(["--only", "look", clean]);
    assert.equal(rClean.status, 0, JSON.stringify(rClean.report));

    const bad = mk(
      "bad-theme",
      [
        "import type { Register, ThemeStyle } from 'claude-code'",
        "const SCENE = `<svg viewBox=\"0 0 100 100\"><style>@keyframes spin{to{opacity:0}}</style><defs><linearGradient id=\"open\"/></defs><use href=\"https://example.com/a.svg\"/></svg>`",
        "const STYLE: ThemeStyle = { AssistantMessage: { fontSize: 16, lineHeight: 1.5 }, UserMessage: { fontSize: 18, lineHeight: 14 } }",
        "const shaderPath = './scenes/a.ts'",
        "export const register: Register = on => {",
        "  on('session.start', async $ => {",
        "    $.command.register({ name: 'theme', run: () => {} })",
        "    await $.theme.set({ overrideColorScheme: 'light', backdrop: { image: 'x.png', glass: { tint: '#111111' } }, style: STYLE })",
        "  })",
        "  on('tool.call', async ($, e, next) => { await $.state.get('k'); return next(e) })",
        "  on('ui.render', { component: 'Backdrop' }, ($, e) => {",
        "    const { Shader, Svg } = $.ui.resolve(e)",
        "    return <Shader module={shaderPath} values={{ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 }}><Svg source={SCENE} alt=\"Scene\" /></Shader>",
        "  })",
        "}",
      ].join("\n") + "\n"
    );
    const rBad = check(["--only", "look", bad]);
    assert.equal(rBad.status, 1, JSON.stringify(rBad.report));
    const got = rBad.report.mods[0].checks[0].findings.map((f) => `${f.message.split(":")[0]}:${f.rule}:${f.value}`).sort();
    assert.deepEqual(got, [
      "theme-backdrop-guard:themes:Backdrop",
      "theme-command:themes:theme",
      "theme-heading:themes:AssistantMessage",
      "theme-image:themes:backdrop.image",
      "theme-line-height:themes:lineHeight:1.5",
      "theme-line-height:themes:lineHeight:14<fontSize:18",
      "theme-shader-anim:themes:@keyframes",
      "theme-shader-module:themes:module={shaderPath}",
      "theme-shader-values:themes:9 values",
      "theme-svg-href:themes:https://example.com/a.svg",
      "theme-svg-id:themes:open",
      "theme-tint:themes:light:#111111",
      "theme-tool-await:themes:tool.call",
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing --exceptions and parseArgs errors still emit valid JSON under --json with exit 2", () => {
  const missingEx = check(["--only", "colors", "--types", path.join(COLORS, "types.d.ts"), "--exceptions", path.join(COLORS, "missing.json"), path.join(COLORS, "pass-mod")]);
  assert.equal(missingEx.status, 2);
  assert.equal(missingEx.report?.ok, false);
  assert.equal(missingEx.report?.error?.code, "USAGE_ERROR");
  assert.match(missingEx.report?.error?.message ?? "", /--exceptions/);

  const unknownFlag = check(["--bogus-flag", path.join(FIX, "look-pass")]);
  assert.equal(unknownFlag.status, 2);
  assert.equal(unknownFlag.report?.ok, false);
  assert.equal(unknownFlag.report?.error?.code, "USAGE_ERROR");

  const nanTimeout = check(["--timeout", "NaN", path.join(FIX, "look-pass")]);
  assert.equal(nanTimeout.status, 2);
  assert.equal(nanTimeout.report?.ok, false);
});

test("types runs shell-free on Windows (handles spaces and & in folder path, and passes --types through)", { skip: !HAS_TSC && "tsc is not on PATH" }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-shellfree-"));
  try {
    const typesFile = path.join(root, "claude-code.d.ts");
    fs.writeFileSync(typesFile, "declare module 'claude-code' { export const version: string }\n");
    const mod = path.join(root, "my & mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "amp-mod" }));
    fs.writeFileSync(path.join(mod, "hooks", "register.ts"), "import { version } from 'claude-code'\nexport const v: string = version\n");
    const r = check(["--only", "types", "--types", typesFile, mod]);
    assert.equal(r.status, 0, JSON.stringify(r.report));
    assert.equal(r.report.mods[0].checks[0].status, "pass");
    assert.equal(r.report.mods[0].checks[0].types_from, typesFile);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("filters leaving zero checks fail closed with exit 2 and USAGE_ERROR", () => {
  const mod = path.join(FIX, "look-pass");
  for (const args of [
    ["--only", "look", "--skip", "look", mod],
    ["--skip", "validate,test,colors,look,types", mod],
    ["--only", "colors,look", "--skip", "look,colors", mod],
  ]) {
    const r = check(args);
    assert.equal(r.status, 2, args.join(" "));
    assert.equal(r.report?.ok, false, args.join(" "));
    assert.equal(r.report?.error?.code, "USAGE_ERROR", args.join(" "));
    assert.match(r.report?.error?.message ?? "", /leave no checks/);
    assert.ok(r.report?.error?.fix_hint, JSON.stringify(r.report));

    const plain = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.equal(plain.status, 2, args.join(" "));
    assert.match(plain.stderr, /leave no checks/);
  }
});

test("claudeCheck resolves claude shell-free (handles spaces and & in folder path) and errors cleanly when absent", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-claude-shellfree-"));
  const envWithPath = (pathVal) => {
    const env = { ...process.env, MOD_KIT_BUNDLED_SKILLS: NO_BUNDLED };
    for (const k of Object.keys(env)) if (k.toLowerCase() === "path") delete env[k];
    env[process.platform === "win32" ? "Path" : "PATH"] = pathVal;
    return env;
  };
  try {
    const mod = path.join(root, "my & mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.mkdirSync(path.join(mod, "hooks"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "amp-mod" }));

    const binDir = path.join(root, "bin");
    fs.mkdirSync(binDir, { recursive: true });
    const logFile = path.join(root, "argv.json");
    const fakeJs = path.join(binDir, "fake-claude.js");
    fs.writeFileSync(
      fakeJs,
      `const fs = require("node:fs");\nfs.writeFileSync(${JSON.stringify(logFile)}, JSON.stringify(process.argv.slice(2)));\nprocess.exit(process.argv[4] === ${JSON.stringify(mod)} ? 0 : 1);\n`
    );
    if (process.platform === "win32") {
      fs.writeFileSync(
        path.join(binDir, "claude.cmd"),
        `@ECHO off\r\nIF EXIST "%~dp0\\node.exe" (SET "_prog=%~dp0\\node.exe") ELSE (SET "_prog=node")\r\n"%_prog%" "%~dp0\\fake-claude.js" %*\r\n`
      );
    } else {
      const sh = path.join(binDir, "claude");
      fs.writeFileSync(sh, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fakeJs)} "$@"\n`, { mode: 0o755 });
    }

    const r = spawnSync(process.execPath, [SCRIPT, "--json", "--only", "validate", mod], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: envWithPath(binDir),
    });
    const report = JSON.parse(r.stdout);
    assert.equal(r.status, 0, JSON.stringify(report) + "\n" + r.stderr);
    assert.equal(report.mods[0].checks[0].status, "pass");
    assert.deepEqual(JSON.parse(fs.readFileSync(logFile, "utf8")), ["plugin", "validate", mod]);

    const emptyBin = path.join(root, "empty-bin");
    fs.mkdirSync(emptyBin, { recursive: true });
    const missingRes = spawnSync(process.execPath, [SCRIPT, "--json", "--only", "validate", mod], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: envWithPath(emptyBin),
    });
    const missingReport = JSON.parse(missingRes.stdout);
    assert.equal(missingRes.status, 2, JSON.stringify(missingReport));
    assert.equal(missingReport.mods[0].checks[0].status, "error");
    assert.match(missingReport.mods[0].checks[0].reason, /claude.*not on PATH/i);

    if (process.platform === "win32") {
      // A broken npm-style .cmd shim referencing node.exe with a missing entrypoint must not accidentally execute node.exe.
      const brokenBin = path.join(root, "broken-bin");
      fs.mkdirSync(brokenBin, { recursive: true });
      fs.copyFileSync(process.execPath, path.join(brokenBin, "node.exe"));
      fs.writeFileSync(
        path.join(brokenBin, "claude.cmd"),
        `@ECHO off\r\nIF EXIST "%~dp0\\node.exe" (SET "_prog=%~dp0\\node.exe")\r\n"%_prog%" "%~dp0\\missing-cli.js" %*\r\n`
      );
      const brokenRes = spawnSync(process.execPath, [SCRIPT, "--json", "--only", "validate", mod], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: envWithPath(brokenBin),
      });
      const brokenReport = JSON.parse(brokenRes.stdout);
      assert.equal(brokenRes.status, 2, JSON.stringify(brokenReport));
      assert.equal(brokenReport.mods[0].checks[0].status, "error");
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("--allow normalizes path separators, prefixes and ./, rejects loose suffix matches, and flags stale entries", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-allow-"));
  const entry = (file, value) => ({ file, value, reason: "fixture", by: "owner", approved: "2026-12-14" });
  try {
    // Backslashes, leading ./, and repo-prefixed mod paths all normalize cleanly; unrelated mod entries are ignored.
    for (const filePath of [
      "./hooks/register.tsx",
      "hooks\\register.tsx",
      "look-gap-fail/hooks/register.tsx",
      "mods\\look-gap-fail\\hooks\\register.tsx",
    ]) {
      const allow = path.join(dir, "ok.json");
      fs.writeFileSync(
        allow,
        JSON.stringify([
          entry(filePath, 'gap key="actions"'),
          entry("other-mod/hooks/register.tsx", "unused-in-other-mod"),
        ])
      );
      const r = look("look-gap-fail", ["--allow", allow]);
      assert.equal(r.status, 0, `${filePath}: ${JSON.stringify(r.report)}`);
    }

    // Partial filename suffix must NOT match hooks/register.tsx.
    const loose = path.join(dir, "loose.json");
    fs.writeFileSync(loose, JSON.stringify([entry("register.tsx", 'gap key="actions"')]));
    assert.equal(look("look-gap-fail", ["--allow", loose]).status, 1);

    // Unused entries targeting this mod are flagged as stale-allow (exit 1).
    const stale = path.join(dir, "stale.json");
    fs.writeFileSync(
      stale,
      JSON.stringify([
        entry("look-pass/hooks/register.tsx", "OLD_VALUE"),
        entry("./hooks\\register.tsx", "OTHER_OLD"),
        entry("unrelated-mod/hooks/register.tsx", "NOT_THIS_MOD"),
      ])
    );
    const rStale = look("look-pass", ["--allow", stale]);
    assert.equal(rStale.status, 1, JSON.stringify(rStale.report));
    assert.deepEqual(values(rStale), [
      "stale-allow:allow:OLD_VALUE",
      "stale-allow:allow:OTHER_OLD",
    ]);

    // Multi-mod run: unscoped entry used by mod A is not flagged on mod B, while unused unscoped entry is flagged once.
    const multi = path.join(dir, "multi.json");
    fs.writeFileSync(
      multi,
      JSON.stringify([
        entry("hooks/register.tsx", 'gap key="actions"'),
        entry("hooks/register.tsx", "NEVER_USED"),
      ])
    );
    const rMulti = check(["--only", "look", "--allow", multi, path.join(FIX, "look-gap-fail"), path.join(FIX, "look-pass")]);
    assert.equal(rMulti.status, 1, JSON.stringify(rMulti.report));
    const allFindings = rMulti.report.mods.flatMap((m) => m.checks[0].findings);
    assert.deepEqual(
      allFindings.map((f) => `${f.message.split(":")[0]}:${f.value}`),
      ["stale-allow:NEVER_USED"]
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("signal kills and null-status exits map to error (exit 2) rather than fail (exit 1)", async () => {
  const { pathToFileURL } = require("node:url");
  const modCheck = await import(pathToFileURL(SCRIPT).href);
  const fakeResolver = () => ({ cmd: "fake", prefix: [] });

  const cSig = modCheck.claudeCheck(
    "validate",
    path.join(FIX, "look-pass"),
    5000,
    () => ({ status: null, signal: "SIGKILL", out: "partial output", error: undefined }),
    fakeResolver
  );
  assert.equal(cSig.status, "error");
  assert.match(cSig.reason, /killed by signal SIGKILL/);
  assert.ok(cSig.fix_hint);

  const tSig = modCheck.tscCheck(
    path.join(FIX, "types-pass"),
    path.join(FIX, "types-pass"),
    5000,
    () => ({ status: null, signal: "SIGTERM", out: "hooks/register.ts(1,1): error TS2322: partial", error: undefined }),
    fakeResolver
  );
  assert.equal(tSig.status, "error");
  assert.match(tSig.reason, /killed by signal SIGTERM/);

  const cNull = modCheck.claudeCheck(
    "test",
    path.join(FIX, "look-pass"),
    5000,
    () => ({ status: null, signal: null, out: "", error: undefined }),
    fakeResolver
  );
  assert.equal(cNull.status, "error");
  assert.match(cNull.reason, /without a status code/);

  // Timeout still takes precedence when both ETIMEDOUT and SIGTERM are present.
  const cTimeout = modCheck.claudeCheck(
    "validate",
    path.join(FIX, "look-pass"),
    2000,
    () => ({ status: null, signal: "SIGTERM", out: "", error: Object.assign(new Error("etimedout"), { code: "ETIMEDOUT" }) }),
    fakeResolver
  );
  assert.equal(cTimeout.status, "error");
  assert.match(cTimeout.reason, /timed out after 2 s/);
});

test("colors check runs in-process without spawning child node processes", () => {
  const src = fs.readFileSync(SCRIPT, "utf8");
  assert.match(src, /import\s+colorChecker\s+from\s+['"]\.\/check-mod-colors\.js['"]/);
  assert.doesNotMatch(src, /check-mod-colors\.js['"],\s*\.\.\./);
  const r = check(["--only", "colors", "--types", path.join(COLORS, "types.d.ts"), "--exceptions", path.join(COLORS, "exceptions.json"), path.join(COLORS, "pass-mod")]);
  assert.equal(r.status, 0, JSON.stringify(r.report));
  assert.equal(r.report.mods[0].checks[0].status, "pass");
});
