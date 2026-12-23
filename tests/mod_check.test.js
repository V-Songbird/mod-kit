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
const { pathToFileURL } = require("node:url");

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
    const found = (r) => r.report.mods[0].checks[0].findings?.map((f) => [f.file, f.line, f.rule]);
    assert.deepEqual(found(bad), [["hooks/register.ts", 2, "TS2322"]]);
    // A mod just written extends the engine's config before any session has laid it, which tsc alone cannot read.
    fs.writeFileSync(path.join(mod, "tsconfig.json"), JSON.stringify({ extends: "./.claude-plugin/types/tsconfig.json", include: ["hooks"] }));
    const waiting = check(["--only", "types", mod], root);
    assert.equal(waiting.status, 1, JSON.stringify(waiting.report));
    assert.deepEqual(found(waiting), [["hooks/register.ts", 2, "TS2322"]]);
    fs.writeFileSync(src, "import { version } from 'claude-code'\nexport const v: string = version\n");
    assert.equal(check(["--only", "types", mod], root).report.mods[0].checks[0].status, "pass");
    // What that file covers is covered here too, and one this check cannot read is an error, never a pass.
    fs.mkdirSync(path.join(mod, "src"));
    fs.writeFileSync(path.join(mod, "src", "broken.ts"), "const x: number = 'bad'\nexport {}\n");
    const covers = (config) => { fs.writeFileSync(path.join(mod, "tsconfig.json"), typeof config === "string" ? config : JSON.stringify({ extends: "./.claude-plugin/types/tsconfig.json", ...config })); return check(["--only", "types", mod], root); };
    for (const config of [{ include: ["hooks", "./src"] }, {}, { files: ["src/broken.ts"] }]) assert.deepEqual(found(covers(config)), [["src/broken.ts", 1, "TS2322"]], JSON.stringify(config));
    assert.equal(covers({ include: ["hooks"] }).status, 0, "a file it leaves out stays out");
    assert.equal(covers({ include: ["hooks", "src"], compilerOptions: { strict: false, noUnusedLocals: true } }).report.mods[0].checks[0].findings.length, 2, "its own options hold");
    for (const config of ['{ "extends": "./.claude-plugin/types/tsconfig.json", /* mine */ "include": ["hooks"] }', { compilerOptions: { paths: { "~/*": ["./src/*"] } } }]) assert.equal(covers(config).report.mods[0].checks[0].status, "error", JSON.stringify(config));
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
    for (const k of Object.keys(env)) if (["path", "claude_code_execpath"].includes(k.toLowerCase())) delete env[k];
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

/** A mod folder of its own under a temp folder: `files` maps a path inside it to its text. */
function makeMod(name, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-made-"));
  after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mod = path.join(root, name);
  const all = { ".claude-plugin/plugin.json": JSON.stringify({ name, version: "0.1.0", description: "x" }), ...files };
  for (const [file, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(mod, file)), { recursive: true });
    fs.writeFileSync(path.join(mod, file), Array.isArray(text) ? `${text.join("\n")}\n` : text);
  }
  return mod;
}
const lookOf = (mod, extra = []) => check(["--only", "look", ...extra, mod]);

test("a regex that holds a comment's opening or a quote hides nothing below it from the look and colors checks", () => {
  const mod = makeMod("regex-mod", {
    "hooks/register.tsx": [
      "import type { Register } from 'claude-code'",
      "const GLOB = /[/*]/, QUOTE = /[\"'`]/",
      "const share = (used: number, all: number) => used / all // kept: a division, then a comment",
      "export const register: Register = (on) => {",
      "  on('ui.render', { component: 'Pane', requestId: 'x' }, async ($, e) => { const { Text } = $.ui.resolve(e); return <Text color=\"#123456\">USAGE</Text> })",
      "}",
    ],
  });
  const r = check(["--only", "look,colors", "--types", path.join(COLORS, "types.d.ts"), mod]);
  assert.equal(r.status, 1, JSON.stringify(r.report));
  assert.deepEqual(
    r.report.mods[0].checks.flatMap((c) => c.findings.map((f) => `${c.check}:${f.line}:${f.value}`)).sort(),
    ["colors:5:#123456", "look:5:USAGE"]
  );
});

test("a URL, a path and an apostrophe in JSX text hide nothing after them", () => {
  const mod = makeMod("url-mod", {
    "hooks/register.tsx": [
      "import type { Register } from 'claude-code'",
      "export const register: Register = (on) => {",
      "  on('ui.render', { component: 'Pane', requestId: 'x' }, async ($, e) => { const { Box, Text } = $.ui.resolve(e); return <Box>",
      "    <Text>https://example.com</Text><Text>MONTHLY</Text>",
      "    <Text>Don't open https://example.com/* yet</Text>",
      "    <Text>Kept in: /home</Text><Text>USAGE</Text><Text>{e.surface}: /tmp</Text><Text>TOTAL</Text>",
      "  </Box> })",
      "}",
    ],
  });
  const r = lookOf(mod);
  assert.equal(r.status, 1, JSON.stringify(r.report));
  assert.deepEqual(values(r), ["caps:9:MONTHLY", "caps:9:TOTAL", "caps:9:USAGE"]);
});

test("words in parentheses, a bare < and a tag this check does not know are read as text, and the check ends", () => {
  const mod = makeMod("paren-mod", {
    "hooks/register.tsx": [
      "import type { Register } from 'claude-code'",
      "export const register: Register = (on) => {",
      "  on('ui.render', { component: 'Pane', requestId: 'x' }, async ($, e) => { const { Box, Text } = $.ui.resolve(e); return <Box>",
      "    <Text>(EMPTY)</Text><Text>1 < 2 </div></Text><Text>USAGE</Text>",
      "  </Box> })",
      "}",
    ],
  });
  // Its own process with a limit: the fault this guards against never came back.
  const r = spawnSync(process.execPath, [SCRIPT, "--json", "--only", "look", mod], { encoding: "utf8", timeout: 20000, env: { ...process.env, MOD_KIT_BUNDLED_SKILLS: NO_BUNDLED } });
  assert.equal(r.status, 1, r.error?.message ?? r.stdout + r.stderr);
  assert.deepEqual(values({ report: JSON.parse(r.stdout) }), ["caps:9:EMPTY", "caps:9:USAGE"]);
});

test("the look check reads every folder the mod's code is in, but not its tests, and an allow entry can name a file there", () => {
  const mod = makeMod("src-mod", {
    "hooks/register.tsx": ["export { register } from '../src/band'"],
    "tests/sample.ts": ["export const run = async ($) => { await $.ui.toast('DONE') }"],
    "src/band.tsx": [
      "import type { Register } from 'claude-code'",
      "export const register: Register = (on) => { on('session.start', async ($) => { await $.ui.toast('USAGE is high') }) }",
    ],
  });
  const r = lookOf(mod);
  assert.equal(r.status, 1, JSON.stringify(r.report));
  assert.deepEqual(r.report.mods[0].checks[0].findings.map((f) => `${f.file}:${f.line}:${f.value}`), ["src/band.tsx:2:USAGE"]);
  for (const file of ["src/band.tsx", "src-mod/src/band.tsx"]) {
    const allow = path.join(path.dirname(mod), "allow.json");
    fs.writeFileSync(allow, JSON.stringify([{ file, value: "USAGE", reason: "x", by: "x", approved: "2026-01-02" }]));
    assert.equal(lookOf(mod, ["--allow", allow]).status, 0, file);
  }
  const lib = makeMod("lib-mod", { "lib/ui/toasts.ts": ["export const run = async ($) => { await $.ui.toast('DONE') }"] });
  assert.deepEqual(values(lookOf(lib)), ["caps:9:DONE"]);
});

test("a mod with no test file is skipped by test with the reason, and one whose only test is in node_modules too", () => {
  const files = { "hooks/hooks.json": '{ "modules": ["./register.ts"] }', "hooks/register.ts": "export const register = () => {}" };
  for (const mod of [makeMod("no-tests", files), makeMod("package-tests", { ...files, "node_modules/x/x.test.ts": "" })]) {
    const r = check(["--only", "test", mod]);
    assert.equal(r.status, 0);
    assert.deepEqual(r.report.mods[0].checks.map((c) => `${c.status}:${c.reason}`), ["skipped:no *.test.ts or *.test.tsx, so nothing replayed its hooks. To write one, start from examples/pane.test.tsx of the plugin-authoring skill"]);
  }
});

test("a mod with no code is skipped by look and colors, never passed", () => {
  const r = check(["--only", "look,colors", makeMod("words-only", { "skills/x/SKILL.md": "x" })]);
  assert.equal(r.status, 0);
  assert.deepEqual(r.report.mods[0].checks.map((c) => `${c.check}:${c.status}:${c.reason}`).sort(), ["colors:skipped:no source files", "look:skipped:no source files"]);
});

test("a label in capitals fails beside a number, and a standard's name beside its number does not", () => {
  const mod = (text) => makeMod("caps-mod", { "hooks/register.ts": [`export const register = (on) => { on('session.start', async ($) => { await $.ui.toast('${text}') }) }`] });
  for (const [text, want] of [["USAGE 5h", ["caps:9:USAGE"]], ["3 FILES CHANGED", ["caps:9:FILES"]], ["Follows WCAG 2.2 and ISO 8601", []], ["DONE", ["caps:9:DONE"]]]) {
    assert.deepEqual(values(lookOf(mod(text))), want, text);
  }
});

test("a glass tint is judged against its own theme's scheme, in hex and in hsl()", () => {
  const theme = (scheme, tint) => `{ style: {}, backdrop: { overrideColorScheme: '${scheme}', glass: { tint: '${tint}' } } }`;
  const tints = (lines) => values(lookOf(makeMod("tint-mod", {
    "hooks/register.ts": [...lines, "export const register = (on) => { on('session.start', async ($) => { await $.theme.set(DAY) }) }"],
  }))).filter((v) => v.startsWith("theme-tint"));
  const dark = "#10151c", pale = "#e8eef2";
  // Side by side in one file, each theme's own scheme decides: neither borrows the first one's.
  assert.deepEqual(tints([`const DAY = ${theme("light", pale)}`, `const NIGHT = ${theme("dark", dark)}`]), []);
  assert.deepEqual(tints([`const DAY = ${theme("light", pale)}`, `const NIGHT = ${theme("dark", pale)}`]), [`theme-tint:themes:dark:${pale}`]);
  assert.deepEqual(tints([`const NIGHT = ${theme("dark", dark)}`, `const DAY = ${theme("light", dark)}`]), [`theme-tint:themes:light:${dark}`]);
  assert.deepEqual(tints([`const DAY = ${theme("light", "hsl(210, 30%, 92%)")}`]), []);
  assert.deepEqual(tints([`const DAY = ${theme("light", "hsl(210 30% 9%)")}`]), ["theme-tint:themes:light:hsl(210 30% 9%)"]);
  assert.deepEqual(tints([`const DAY = ${theme("dark", "hsl(0 0% 50%)")}`]), ["theme-tint:themes:dark:hsl(0 0% 50%)"]);
});

test("one SVG's reduced-motion rule does not excuse another SVG in the same file", () => {
  const svg = (rule) => `\`<svg viewBox="0 0 9 9"><style>@keyframes d{to{opacity:.5}}${rule}</style></svg>\``;
  const still = "@media (prefers-reduced-motion: reduce){.a{animation:none}}";
  const motion = (lines) => values(lookOf(makeMod("motion-mod", {
    "hooks/register.ts": [...lines, "export const register = (on) => { on('session.start', async ($) => { await $.theme.set({ style: {} }) }) }"],
  }))).filter((v) => v.startsWith("theme-reduced-motion"));
  assert.deepEqual(motion([`const A = ${svg(still)}`, `const B = ${svg(still)}`]), []);
  assert.deepEqual(motion([`const A = ${svg(still)}`, `const B = ${svg("")}`]), ["theme-reduced-motion:themes:@keyframes"]);
  // A rule kept in a constant and put in with ${...} counts, since the text it lands in is not known here.
  assert.deepEqual(motion([`const STILL = '${still}'`, `const A = ${svg("${STILL}")}`]), []);
});

// What `claude plugin validate` 2.1.354 prints, with exit 0, for a module that does not type-check.
const VALIDATE_WARNS = (mod) => [
  `Validating plugin manifest: ${path.join(mod, ".claude-plugin", "plugin.json")}`,
  "",
  `Validating hooks: ${path.join(mod, "hooks", "hooks.json")}`,
  "",
  "  ❯ ./register.tsx calls: $.ui.resolve",
  "",
  `Validating hooks: ${path.join(mod, "hooks", "register.tsx")}`,
  "",
  "⚠ Found 2 warnings:",
  "",
  "  ❯ line 3, column 9: error TS2322: Type 'string' is not assignable to type 'number'.",
  "  ❯ line 4, column 1: an ordinary warning",
  "",
  "✔ Validation passed with warnings",
].join("\n");

test("a type error that validate prints as a warning, with exit 0, is a finding", async () => {
  const { claudeCheck } = await import(pathToFileURL(SCRIPT).href);
  const mod = path.join(os.tmpdir(), "typed-mod");
  const stub = (out) => claudeCheck("validate", mod, 1000, () => ({ status: 0, signal: null, out }), () => ({ cmd: "claude", prefix: [] }));
  const r = stub(VALIDATE_WARNS(mod));
  assert.equal(r.status, "fail");
  assert.deepEqual(r.findings.map((f) => `${f.file}:${f.line}:${f.rule}`), ["hooks/register.tsx:3:TS2322"]);
  assert.match(r.findings[0].message, /not assignable to type 'number'/);
  assert.deepEqual(stub("✔ Validation passed"), { status: "pass" });
});

test("mod-check never passes a module whose own validate output names a type error", { skip: !HAS_CLAUDE && "claude is not on PATH" }, (t) => {
  const mod = makeMod("typed-mod", {
    "hooks/hooks.json": '{ "modules": ["./register.tsx"] }',
    "hooks/register.tsx": ["import type { Register } from 'claude-code'", "export const register: Register = (on) => {", "  const n: number = 'x'", "  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => (n ? next(e) : next(e)))", "}"],
  });
  const direct = spawnSync("claude", ["plugin", "validate", `"${mod}"`], { shell: true, encoding: "utf8" });
  if (!/error TS\d+/.test(`${direct.stdout}${direct.stderr}`)) return t.skip("this Claude Code's validate does not type-check");
  const r = check(["--only", "validate", mod]);
  assert.equal(r.status, 1, JSON.stringify(r.report));
  assert.deepEqual(r.report.mods[0].checks[0].findings.map((f) => `${f.file}:${f.line}:${f.rule}`), ["hooks/register.tsx:3:TS2322"]);
});

test("a tsc that stops without naming an error never says the mod is clean", async () => {
  const { tscCheck } = await import(pathToFileURL(SCRIPT).href);
  const mod = path.join(FIX, "types-pass");
  const stub = (status, out) => tscCheck(mod, mod, 1000, () => ({ status, signal: null, out }), () => ({ cmd: "tsc", prefix: [] }));
  const crashed = stub(134, "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory");
  assert.equal(crashed.status, "error");
  assert.match(crashed.reason, /exit 134 .*was not checked/);
  assert.match(crashed.output, /heap out of memory/);
  assert.equal(stub(0, "").status, "pass");
});

test("the types check changes no file of the mod and passes no hooks module that tsc left out or did not check", { skip: !HAS_TSC && "tsc is not on PATH" }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-check-types-"));
  try {
    const types = path.join(root, "2.1.341", "h", "plugin-authoring", "types");
    fs.mkdirSync(types, { recursive: true });
    fs.writeFileSync(path.join(types, "claude-code.d.ts"), "declare module 'claude-code' { export const version: string }\n");
    const make = (name, files) => {
      const mod = path.join(root, name);
      for (const [f, text] of Object.entries({ ".claude-plugin/plugin.json": { name }, ...files })) {
        fs.mkdirSync(path.dirname(path.join(mod, f)), { recursive: true });
        fs.writeFileSync(path.join(mod, f), typeof text === "string" ? text : JSON.stringify(text));
      }
      return mod;
    };
    const run = (mod) => check(["--only", "types", mod], root).report.mods[0].checks[0];
    const found = (c) => [c.status, ...(c.findings ?? []).map((f) => `${f.file}:${f.line}:${f.rule}`)];
    const BAD = "export const n: number = 'x'\n", GOOD = "export const n: number = 1\n", HERE = { modules: ["./register.ts"] }, THERE = { modules: ["../src/register.ts"] };
    const ENGINE = "./.claude-plugin/types/tsconfig.json";

    // TypeScript keeps build information in the file the config names, even with --noEmit.
    const kept = make("kept", { "hooks/hooks.json": HERE, "hooks/register.ts": GOOD, "notes.txt": "mine", "tsconfig.json": { compilerOptions: { incremental: true, tsBuildInfoFile: "./notes.txt", types: [] }, include: ["hooks"] } });
    assert.deepEqual(found(run(kept)), ["pass"]);
    assert.equal(fs.readFileSync(path.join(kept, "notes.txt"), "utf8"), "mine");
    const built = make("built", { "hooks/hooks.json": HERE, "hooks/register.ts": GOOD, "tsconfig.json": { compilerOptions: { composite: true, types: [] }, include: ["hooks"] } });
    assert.deepEqual(found(run(built)), ["pass"]);
    assert.deepEqual(fs.readdirSync(built).sort(), [".claude-plugin", "hooks", "tsconfig.json"]);

    const off = run(make("off", { "hooks/hooks.json": HERE, "hooks/register.ts": BAD, "tsconfig.json": { compilerOptions: { noCheck: true, types: [] }, include: ["hooks"] } }));
    assert.equal(off.status, "error", JSON.stringify(off));
    assert.match(off.reason, /"noCheck": true, so tsc would check no types/);
    assert.deepEqual(found(run(make("noted", { "hooks/hooks.json": HERE, "hooks/register.ts": GOOD, "tsconfig.json": '{ // "noCheck": true\n "compilerOptions": { "types": [] }, "include": ["hooks"] }' }))), ["pass"], "a comment sets nothing");

    const left = run(make("left", { "hooks/hooks.json": HERE, "hooks/register.ts": BAD, "types/helper.d.ts": "export {}\n", "tsconfig.json": { compilerOptions: { types: [] }, files: ["types/helper.d.ts"] } }));
    assert.equal(left.status, "error", JSON.stringify(left));
    assert.match(left.reason, /tsc did not read hooks\/register\.ts, so its types were not checked/);

    // The module can be in a folder of any name; hooks.json says which it is.
    assert.deepEqual(found(run(make("src-only", { "hooks/hooks.json": THERE, "src/register.ts": BAD }))), ["fail", "src/register.ts:1:TS2322"]);
    assert.deepEqual(found(run(make("src-too", { "hooks/hooks.json": THERE, "hooks/helper.ts": GOOD, "src/register.ts": BAD }))), ["fail", "src/register.ts:1:TS2322"]);
    const laid = make("src-laid", { "hooks/hooks.json": THERE, "src/register.ts": BAD, "hooks/helper.ts": GOOD, ".claude-plugin/types/tsconfig.json": { compilerOptions: { strict: true, types: [] }, include: ["../../hooks"] } });
    assert.deepEqual(found(run(laid)), ["fail", "src/register.ts:1:TS2322"]);

    // A mod just written: a full path stays one, and a second config it extends is not dropped in silence.
    const full = make("full", { "hooks/hooks.json": THERE, "src/register.ts": BAD });
    fs.writeFileSync(path.join(full, "tsconfig.json"), JSON.stringify({ extends: ENGINE, include: [path.join(full, "src").split(path.sep).join("/")] }));
    assert.deepEqual(found(run(full)), ["fail", "src/register.ts:1:TS2322"]);
    const two = run(make("two", { "hooks/hooks.json": HERE, "hooks/register.ts": GOOD, "strict.json": { compilerOptions: { noUnusedLocals: true } }, "tsconfig.json": { extends: [ENGINE, "./strict.json"], include: ["hooks"] } }));
    assert.equal(two.status, "error", JSON.stringify(two));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("each look finding says what really happens at that place", () => {
  const of = (value) => look("look-fail").report.mods[0].checks[0].findings.find((f) => f.value === value && f.message.startsWith("next:"));
  assert.match(of("AbovePrompt").message, /keeps its row while a survey holds the band/);
  assert.match(of("SessionMode").message, /hides the app's own words and every other mod's chip/);
  assert.match(look("look-gap-fail").report.mods[0].checks[0].findings[0].message, /touch in the terminal, and on Desktop when they are plain/);
});
