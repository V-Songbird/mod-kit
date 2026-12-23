"use strict";

// Targeted hardening tests for task 009: bounded asar extraction, zero-re-serialization JSONL row parsing,
// preview CLI flag & NaN validation, --test --pair crop specs, CSS load error reporting, and /mod-kit:preview catalog sync.

const { test, describe, after } = require("node:test");
const assert = require("node:assert");
const cp = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const PREVIEW_DIR = path.join(ROOT, "scripts", "desktop-preview");
const PREVIEW_SCRIPT = path.join(PREVIEW_DIR, "preview.mjs");
const load = (rel) => import(pathToFileURL(path.join(PREVIEW_DIR, rel)).href);

let runDir = null;
const tmp = () => fs.mkdtempSync(path.join(runDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-hardening-")), "t-"));
after(() => { if (runDir) fs.rmSync(runDir, { recursive: true, force: true }); });

function buildAsar(node, payload = Buffer.alloc(0), { headerSizeOverride, strLenOverride } = {}) {
  const json = Buffer.from(JSON.stringify(node), "utf8");
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4);
  json.copy(padded);
  const head = Buffer.alloc(16);
  head.writeUInt32LE(4, 0);
  head.writeUInt32LE(headerSizeOverride ?? (8 + padded.length), 4);
  head.writeUInt32LE(4 + padded.length, 8);
  head.writeUInt32LE(strLenOverride ?? json.length, 12);
  const file = path.join(tmp(), "test.asar");
  fs.writeFileSync(file, Buffer.concat([head, padded, payload]));
  return file;
}

describe("asar bounded reads", () => {
  test("rejects truncated archives and out-of-bounds header sizes", async () => {
    const { extractAsar } = await load("asar.mjs");
    const tiny = path.join(tmp(), "tiny.asar");
    fs.writeFileSync(tiny, Buffer.alloc(10));
    assert.throws(() => extractAsar(tiny, tmp()), /header truncated/);

    const badHeader = buildAsar({ files: {} }, Buffer.alloc(0), { headerSizeOverride: 4096 });
    assert.throws(() => extractAsar(badHeader, tmp()), /invalid asar header bounds/);

    const hugeStr = buildAsar({ files: { "a.txt": { size: 0, offset: "0" } } });
    assert.throws(() => extractAsar(hugeStr, tmp(), { maxHeaderBytes: 8 }), /header exceeds limit/);
  });

  test("rejects invalid or out-of-bounds entry sizes and offsets", async () => {
    const { extractAsar } = await load("asar.mjs");
    const pastEof = buildAsar({ files: { "a.txt": { size: 100, offset: "0" } } }, Buffer.from("short"));
    assert.throws(() => extractAsar(pastEof, tmp()), /out of bounds/);

    const negSize = buildAsar({ files: { "a.txt": { size: -1, offset: "0" } } });
    assert.throws(() => extractAsar(negSize, tmp()), /invalid asar entry bounds/);

    const badOffset = buildAsar({ files: { "a.txt": { size: 1, offset: "NaN" } } }, Buffer.from("x"));
    assert.throws(() => extractAsar(badOffset, tmp()), /invalid asar entry bounds/);
  });

  test("enforces maxFileBytes, maxTotalBytes, maxFiles, and maxDepth limits", async () => {
    const { extractAsar } = await load("asar.mjs");
    const twoFiles = buildAsar(
      { files: { "a.bin": { size: 6, offset: "0" }, "b.bin": { size: 6, offset: "6" } } },
      Buffer.from("123456abcdef"),
    );
    assert.throws(() => extractAsar(twoFiles, tmp(), { maxFileBytes: 4 }), /exceeds file size limit/);
    assert.throws(() => extractAsar(twoFiles, tmp(), { maxTotalBytes: 10 }), /extracted size exceeds limit/);
    assert.throws(() => extractAsar(twoFiles, tmp(), { maxFiles: 1 }), /entry count exceeds limit/);

    const nested = buildAsar({ files: { a: { files: { b: { files: { "c.txt": { size: 1, offset: "0" } } } } } } }, Buffer.from("z"));
    assert.throws(() => extractAsar(nested, tmp(), { maxDepth: 1 }), /depth exceeds limit/);
  });

  test("skips unpacked and symlink entries and extracts multi-chunk files identically", async () => {
    const { extractAsar } = await load("asar.mjs");
    const large = crypto.randomBytes(1024 * 1024 + 4096);
    const archive = buildAsar({
      files: {
        "big.bin": { size: large.length, offset: "0" },
        "skip.node": { size: 99, unpacked: true },
        "sym.js": { link: "../outside.js" },
      },
    }, large);
    const out = tmp();
    assert.strictEqual(extractAsar(archive, out), 1);
    const extracted = fs.readFileSync(path.join(out, "big.bin"));
    assert.strictEqual(
      crypto.createHash("sha256").update(extracted).digest("hex"),
      crypto.createHash("sha256").update(large).digest("hex"),
    );
    assert.strictEqual(fs.existsSync(path.join(out, "sym.js")), false);
  });
});

describe("rows direct classification without JSON re-serialization", () => {
  test("parses JSONL records with zero JSON.stringify calls and matches transcript-rows inventory counts", async () => {
    const { rowsFromJsonl } = await load("rows.mjs");
    const { inventory } = await import(pathToFileURL(path.join(ROOT, "scripts", "transcript-rows.mjs")).href);
    const field = (n, bytes) => Buffer.concat([Buffer.from([n * 8 + 2, bytes.length]), bytes]);
    const narrationSig = field(2, field(1, field(8, Buffer.from("narration")))).toString("base64");

    const records = [
      { type: "api-request", n: 1 },
      { uuid: "h0", type: "attachment", attachment: { type: "hook_success", hookName: "SessionStart" } },
      { uuid: "u1", type: "user", message: { role: "user", content: "hello" } },
      { uuid: "a1", type: "assistant", message: { role: "assistant", content: [
        { type: "thinking", thinking: "plan", signature: "not-narration" },
        { type: "text", text: "Checking now." },
        { type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.js" } },
        { type: "server_tool_use", id: "s1", name: "web_search", input: {} },
        { type: "web_search_tool_result", tool_use_id: "s1", content: [] },
        { type: "redacted_thinking", data: "x" },
        { type: "tool_use", id: "t2", name: "Grep", input: { pattern: "x" } },
      ] } },
      { uuid: "h1", type: "attachment", attachment: { type: "hook_success", hookName: "PostToolUse" } },
      { uuid: "r1", type: "user", message: { role: "user", content: [
        { type: "tool_result", tool_use_id: "t1", content: "ok" },
        { type: "tool_result", tool_use_id: "t2", content: "err", is_error: true },
      ] } },
      { uuid: "a2", type: "assistant", message: { role: "assistant", content: [
        { type: "thinking", thinking: "Narration line.", signature: narrationSig },
        { type: "tool_use", id: "t3", name: "Bash", input: { command: "echo 1" } },
      ] } },
      { uuid: "r3", type: "user", message: { role: "user", content: [
        { type: "tool_result", tool_use_id: "t3", content: "1" },
        { type: "text", text: "beside tool result" },
      ] } },
      { uuid: "i1", type: "user", message: { role: "user", content: "[Request interrupted by user]" } },
      { uuid: "o1", type: "user", message: { role: "user", content: "<local-command-stdout>ok</local-command-stdout>" } },
      { uuid: "c1", type: "system", subtype: "compact_boundary" },
      { uuid: "cs", type: "user", isCompactSummary: true, message: { role: "user", content: "summary" } },
      { uuid: "q1", type: "attachment", attachment: { type: "queued_command", prompt: "follow up" } },
      { uuid: "q2", type: "attachment", attachment: { type: "queued_command", prompt: "[Request interrupted by user]" } },
      { uuid: "sh", type: "system", subtype: "hook_warning" },
    ];
    const text = records.map((r) => JSON.stringify(r)).join("\n") + "\nnot-json\n";

    let stringifyCalls = 0;
    const origStringify = JSON.stringify;
    JSON.stringify = (...args) => { stringifyCalls++; return origStringify(...args); };
    let rows;
    try {
      rows = rowsFromJsonl(text);
    } finally {
      JSON.stringify = origStringify;
    }

    assert.strictEqual(stringifyCalls, 0, "rowsFromJsonl must not re-serialize JSONL records");
    const totals = inventory(text).totals;
    const count = (k) => rows.filter((r) => (r.component ?? r.native) === k).length;
    assert.deepStrictEqual(
      [count("UserMessage"), count("AssistantMessage"), count("ToolUse"), count("ToolGroup"), count("ToolResult"), count("narration"), count("compaction"), count("queued"), count("hookNotice")],
      [totals.userPrompt + 1, totals.text, totals.toolUse, totals.toolGroup, 1, totals.narration, totals.compaction, 1, totals.hookRow - 1],
    );
  });
});

describe("preview CLI flag validation and NaN bounds", () => {
  // The limits here only tell a run that hangs from one that ends: a busy computer took over 10 s to start Node (OBS).
  const runCli = (...args) => {
    const r = cp.spawnSync(process.execPath, [PREVIEW_SCRIPT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 });
    assert.ifError(r.error);
    return { status: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
  };

  test("validates size, port, modes, crop, settle, times, pointer, and clickPayload bounds", async () => {
    const { parseSize, parsePort, parseModes, parseCrop, parseSettle, parseTimes, parseActions, clickPayload, readInput } = await load("preview.mjs");

    assert.deepStrictEqual(parseSize("960x600"), [960, 600]);
    for (const bad of ["", "bad", "0x0", "99x600", "9000x600", "100.5x200", "100x200x300", "-100x200"]) {
      assert.throws(() => parseSize(bad), /--size takes/, String(bad));
    }

    assert.strictEqual(parsePort("0"), 0);
    assert.strictEqual(parsePort("4173"), 4173);
    for (const bad of ["", "NaN", "-1", "65536", "80.5", "abc"]) {
      assert.throws(() => parsePort(bad), /--port takes/, String(bad));
    }

    assert.deepStrictEqual(parseModes("light,dark"), ["light", "dark"]);
    assert.deepStrictEqual(parseModes("dark"), ["dark"]);
    for (const bad of ["", "sepia", "light,light", "light,", ",dark"]) {
      assert.throws(() => parseModes(bad), /--modes takes/, String(bad));
    }

    assert.strictEqual(parseCrop("0"), 0);
    assert.strictEqual(parseCrop("24"), 24);
    for (const bad of ["", "-1", "2001", "1.5", "abc"]) {
      assert.throws(() => parseCrop(bad), /--crop takes/, String(bad));
    }

    assert.strictEqual(parseSettle("0"), 0);
    assert.strictEqual(parseSettle("3000"), 3000);
    for (const bad of ["", "-1", "60001", "abc"]) {
      assert.throws(() => parseSettle(bad), /--settle takes/, String(bad));
    }

    assert.deepStrictEqual(parseTimes("0,250,500.5"), [0, 250, 500.5]);
    for (const bad of ["", "0,,500", "500,100", "NaN", "-5"]) {
      assert.throws(() => parseTimes(bad), /--times takes/, String(bad));
    }

    for (const bad of [",", "0.5,", ",0.5", "NaN,1", "-1,0"]) {
      assert.throws(() => parseActions(["--pointer", bad]), /--pointer takes/, String(bad));
    }

    assert.deepStrictEqual(clickPayload({ x: 10, y: 10, hold: 100 }, { width: 0, height: 600 }), { data: null, why: "invalid stage size" });
    assert.deepStrictEqual(clickPayload({ x: 10, y: 10, hold: 100 }, { width: NaN, height: 600 }), { data: null, why: "invalid stage size" });
    assert.throws(() => readInput({ settings: "invalid" }), /--settings takes/);
    assert.throws(() => readInput({ times: "0,,500" }), /--times takes/);
  });

  test("fails closed with exit 2 on unknown flags, positional args, invalid bounds, and bad --pair combos before Desktop lookup", () => {
    assert.strictEqual(runCli("--help").status, 0);
    for (const [args, re] of [
      [["--bogus"], /unknown flag: --bogus/],
      [["stray-arg"], /unexpected argument: stray-arg/],
      [["--size", "badx100"], /--size takes/],
      [["--port", "70000"], /--port takes/],
      [["--modes", "light,light"], /--modes takes/],
      [["--crop", "-5"], /--crop takes/],
      [["--crop", "abc"], /--crop takes/],
      [["--times", "0,,10"], /--times takes/],
      [["--pair"], /--pair needs --test/],
      [["--video", "--plugin", "x", "--shots", "out"], /--video needs --timeline, --times or --step-frames/],
      [["--video", "--step-frames", "--plugin", "x", "--shots", "out"], /--video with --step-frames needs a step: --press, --input, --submit, --select or --pointer/],
      [["--video", "--times", "0,500", "--plugin", "x"], /--video needs --shots <dir>/],
      [["--test", "a.test.tsx", "--shots", "out", "--pair", "--modes", "light"], /--pair needs at least two --modes/],
    ]) {
      const r = runCli(...args);
      assert.strictEqual(r.status, 2, `${args.join(" ")} -> status ${r.status} (${r.stderr})`);
      assert.match(r.stderr, re, args.join(" "));
    }
  });

  test("passes closed stdin stdio on child invocations in preview.mjs", () => {
    const src = fs.readFileSync(PREVIEW_SCRIPT, "utf8");
    const syncCalls = src.split(/\r?\n/).filter((l) => /\b(spawnSync|execFileSync)\s*\(/.test(l));
    assert.ok(syncCalls.length >= 9, `expected >=9 sync child calls, found ${syncCalls.length}`);
    for (const line of syncCalls) {
      assert.match(line, /stdio:\s*(?:'ignore'|"ignore"|\[\s*['"]ignore['"])/, `missing closed stdin stdio: ${line.trim()}`);
    }

    const dir = tmp();
    const stub = path.join(dir, "eof-check.js");
    fs.writeFileSync(
      stub,
      `const fs = require("node:fs");\nconst n = fs.readFileSync(0).length;\nconsole.log("  > shader hooks/a.ts: pass 1 p: frame ms 1.0 weak, 0.5 fast; bytes=" + n);\n`
    );
    const runner = path.join(dir, "run.mjs");
    fs.writeFileSync(
      runner,
      `import { validateCost } from ${JSON.stringify(pathToFileURL(PREVIEW_SCRIPT).href)};\nconsole.log(JSON.stringify(validateCost("plugin", [process.execPath, ${JSON.stringify(stub)}])));\n`
    );
    return new Promise((resolve, reject) => {
      const child = cp.spawn(process.execPath, [runner], { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "", stderr = "";
      child.stdout.setEncoding("utf8").on("data", (d) => { stdout += d; });
      child.stderr.setEncoding("utf8").on("data", (d) => { stderr += d; });
      const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("validateCost hung on open parent stdin")); }, 60000);
      child.on("error", (e) => { clearTimeout(timer); reject(e); });
      child.on("close", (code) => {
        clearTimeout(timer);
        try {
          assert.strictEqual(code, 0, stderr);
          const parsed = JSON.parse(stdout.trim());
          assert.strictEqual(parsed.passes.length, 1);
          assert.match(parsed.lines[0], /bytes=0$/);
          resolve();
        } catch (err) { reject(err); }
      });
    });
  });
});

describe("--test --pair crop helpers and server allowlist", () => {
  test("builds pair specs for ok non-transcript items, serves the pair page from memory, and clears pair pictures", async () => {
    const { testPairJobs, startServer, clearTestShots } = await load("preview.mjs");
    const items = [
      { n: 0, site: "band" },
      { n: 1, site: "transcript" },
      { n: 2, site: "pane" },
    ];
    const shotMap = new Map([
      ["tree-0000-light", { file: "/out/tree-0000-light.png", status: "ok" }],
      ["tree-0000-dark", { file: "/out/tree-0000-dark.png", status: "ok" }],
      ["tree-0001-light", { file: "/out/tree-0001-light.png", status: "ok" }],
      ["tree-0001-dark", { file: "/out/tree-0001-dark.png", status: "ok" }],
      ["tree-0002-light", { file: "/out/tree-0002-light.png", status: "ok" }],
      ["tree-0002-dark", { file: "/out/tree-0002-dark.png", status: "timeout" }],
    ]);
    const jobs = testPairJobs(items, ["light", "dark"], shotMap, "http://127.0.0.1:4173");
    assert.strictEqual(jobs.length, 1);
    assert.deepStrictEqual(jobs[0].files, ["tree-0000-light.png", "tree-0000-dark.png"]);
    assert.deepStrictEqual(jobs[0].shot, { url: "http://127.0.0.1:4173/__out/tree-0000-pair.html", name: "tree-0000-pair", mode: "light", crop: 0 });
    assert.deepStrictEqual(testPairJobs(items, ["light"], shotMap, "http://127.0.0.1:4173"), []);

    const bundle = tmp();
    const saveDir = tmp();
    fs.writeFileSync(path.join(saveDir, "tree-0002-pair.html"), "<html>the person's own</html>");
    fs.writeFileSync(path.join(saveDir, "evil.html"), "<html>no</html>");
    const server = await startServer({ bundle, input: { tree: null, site: "pane" }, saveDir, pages: new Map([[jobs[0].htmlFile, "<html>pair</html>"]]) });
    const { port } = server.address();
    const get = (p) => new Promise((ok, no) => {
      http.get({ host: "127.0.0.1", port, path: p, headers: { host: `127.0.0.1:${port}` } }, (res) => {
        let body = ""; res.on("data", (d) => { body += d; }); res.on("end", () => ok({ status: res.statusCode, body }));
      }).on("error", no);
    });
    try {
      assert.strictEqual((await get("/__out/tree-0000-pair.html")).body, "<html>pair</html>");
      for (const f of ["tree-0002-pair.html", "evil.html"]) assert.strictEqual((await get(`/__out/${f}`)).status, 404, f);
    } finally {
      server.close();
    }

    fs.writeFileSync(path.join(saveDir, "tree-0000-pair.png"), "png");
    fs.writeFileSync(path.join(saveDir, "tree-0000-light.json"), JSON.stringify({ mode: "light", site: "band", steps: [], diagnostics: [] }));
    fs.writeFileSync(path.join(saveDir, "keep.txt"), "ok");
    clearTestShots(saveDir);
    assert.deepStrictEqual(fs.readdirSync(saveDir).sort(), ["evil.html", "keep.txt", "tree-0002-pair.html"]);
  });
});

describe("preview.js CSS load error reporting", () => {
  test("loadStylesheets returns failed stylesheet hrefs and preview.js emits STYLESHEET_LOAD_FAILED", async () => {
    const src = fs.readFileSync(path.join(PREVIEW_DIR, "page", "preview.js"), "utf8");
    const fnMatch = src.match(/^async function loadStylesheets\([\s\S]*?\n\}/m);
    assert.ok(fnMatch, "preview.js defines loadStylesheets");
    const loadStylesheets = new Function(`${fnMatch[0]}\nreturn loadStylesheets`)();

    const prepended = [];
    const fakeDoc = {
      createElement: () => ({ rel: "", href: "", onload: null, onerror: null }),
      head: {
        prepend: (el) => {
          prepended.push(el.href);
          queueMicrotask(() => {
            if (el.href.includes("missing")) el.onerror();
            else el.onload();
          });
        },
      },
    };
    const failed = await loadStylesheets(["/assets/v1/a.css", "/assets/v1/missing.css"], fakeDoc);
    assert.deepStrictEqual(prepended, ["/assets/v1/missing.css", "/assets/v1/a.css"]);
    assert.deepStrictEqual(failed, ["/assets/v1/missing.css"]);
    assert.deepStrictEqual(await loadStylesheets(["/assets/v1/a.css"], fakeDoc), []);

    assert.match(src, /STYLESHEET_LOAD_FAILED/);
    assert.match(src, /report\.failedSheets = failedSheets/);
  });
});

describe("skill, CI, and catalog sync", () => {
  test("ships /mod-kit:preview with allowed-tools, syncs guide/README/how-it-works, and aligns CI CLI version", () => {
    const previewSkill = fs.readFileSync(path.join(ROOT, "skills", "preview", "SKILL.md"), "utf8");
    assert.match(previewSkill, /^name:\s*preview$/m);
    assert.match(previewSkill, /^disable-model-invocation:\s*true$/m);
    assert.match(previewSkill, /allowed-tools:.*Bash\(node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/desktop-preview\/preview\.mjs" \*\)/);
    assert.match(previewSkill, /allowed-tools:.*PowerShell\(node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/desktop-preview\/preview\.mjs" \*\)/);
    assert.match(previewSkill, /--pair/);

    const guideSkill = fs.readFileSync(path.join(ROOT, "skills", "mod-native-guide", "SKILL.md"), "utf8");
    assert.match(guideSkill, /allowed-tools:.*scripts\/desktop-preview\/preview\.mjs/);

    const ci = fs.readFileSync(path.join(ROOT, ".github", "workflows", "test.yml"), "utf8");
    assert.match(ci, /@anthropic-ai\/claude-code@2\.1\.346/);
    assert.doesNotMatch(ci, /@anthropic-ai\/claude-code@2\.1\.332/);

    const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
    assert.match(readme, /\/mod-kit:preview/);

    const how = fs.readFileSync(path.join(ROOT, "docs", "knowledge", "how-it-works.md"), "utf8");
    assert.match(how, /skills\/preview\/SKILL\.md/);
    assert.match(how, /\/mod-kit:preview/);
  });
});

describe("task 017: shared Windows .cmd unwrapping, shader JSON guards, --preflight/--json, deduped session, Node checkWireTree, and mod-check severity ordering", () => {
  const runPreview = (...args) => {
    const r = cp.spawnSync(process.execPath, [PREVIEW_SCRIPT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 });
    assert.ifError(r.error);
    return { status: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim() };
  };

  test("shares resolveWindowsBin/resolveClaude with preview.mjs and unwraps Windows .cmd shims shell-free", async () => {
    const modCheck = await import(pathToFileURL(path.join(ROOT, "scripts", "mod-check.mjs")).href);
    const preview = await load("preview.mjs");

    const dir = tmp();
    const binDir = path.join(dir, "bin");
    fs.mkdirSync(binDir, { recursive: true });
    const entryJs = path.join(binDir, "fake-claude.js");
    fs.writeFileSync(entryJs, "console.log('claude-shim-1.0');\n");
    const cmdShim = path.join(binDir, "claude.cmd");
    fs.writeFileSync(
      cmdShim,
      `@ECHO off\r\nIF EXIST "%~dp0\\node.exe" (SET "_prog=%~dp0\\node.exe") ELSE (SET "_prog=node")\r\n"%_prog%" "%~dp0\\fake-claude.js" %*\r\n`
    );

    // PATH-based resolution on win32 unwraps claude.cmd to [execPath, entryJs].
    const viaPath = modCheck.resolveClaude({ env: { Path: binDir }, platform: "win32", execPath: process.execPath });
    assert.deepStrictEqual(viaPath, { cmd: process.execPath, prefix: [entryJs] });

    const viaPreview = preview.resolveCommand(["claude"], { env: { Path: binDir }, platform: "win32", execPath: process.execPath });
    assert.deepStrictEqual(viaPreview, [process.execPath, entryJs]);

    // A session names the Claude Code it runs on, which Claude Desktop keeps off PATH: that one is used, on any system,
    // and PATH only when the name leads to no such program.
    const own = path.join(dir, process.platform === "win32" ? "claude.exe" : "claude"), runtime = path.join(dir, "node.exe");
    for (const f of [own, runtime]) fs.writeFileSync(f, "");
    const inSession = (CLAUDE_CODE_EXECPATH, platform = "win32") => preview.resolveCommand(["claude"], { env: { Path: binDir, CLAUDE_CODE_EXECPATH }, platform, execPath: process.execPath });
    assert.deepStrictEqual([inSession(own), inSession(own, "darwin")], [[own], [own]]);
    for (const other of [path.join(dir, "gone", "claude.exe"), dir, runtime, ""]) assert.deepStrictEqual(inSession(other), [process.execPath, entryJs], other);

    // Explicit .cmd path unwraps directly without a shell too.
    const viaExplicit = preview.resolveCommand([cmdShim, "--flag"], { env: {}, platform: "win32", execPath: process.execPath });
    assert.deepStrictEqual(viaExplicit, [process.execPath, entryJs, "--flag"]);

    // Missing binary fails closed with CLAUDE_NOT_FOUND + fix_hint.
    const emptyDir = path.join(dir, "empty");
    fs.mkdirSync(emptyDir, { recursive: true });
    assert.strictEqual(preview.tryResolveCommand(["claude"], { env: { PATH: emptyDir }, platform: "win32", execPath: process.execPath }), null);
    assert.throws(
      () => preview.resolveCommand(["claude"], { env: { PATH: emptyDir }, platform: "win32", execPath: process.execPath }),
      (e) => e.code === "CLAUDE_NOT_FOUND" && /not on PATH/.test(e.message) && Boolean(e.fix_hint)
    );

    // End-to-end validateCost with a real .cmd shim on Windows (or unwrapped script on POSIX).
    const costJs = path.join(binDir, "cost-cli.js");
    fs.writeFileSync(costJs, 'console.log("  > shader hooks/a.ts: pass 1 p: frame ms 2.5 weak, 0.8 fast");\n');
    const costCmd = path.join(binDir, "cost-claude.cmd");
    fs.writeFileSync(costCmd, `@ECHO off\r\n"${process.execPath}" "%~dp0\\cost-cli.js" %*\r\n`);
    const cost = preview.validateCost("plugin", process.platform === "win32" ? [costCmd] : [process.execPath, costJs]);
    assert.strictEqual(cost.exit, 0);
    assert.deepStrictEqual(cost.passes, [{ pass: 1, weakMs: 2.5, fastMs: 0.8 }]);
  });

  test("guards missing, corrupt, or incomplete shader preview JSON reads without throwing", async () => {
    const { readPreviewReport, processShaderModeReport } = await load("preview.mjs");
    const out = tmp();

    // Missing report JSON -> structured failure, no ENOENT crash.
    const missing = processShaderModeReport({ out, mode: "light", shaderSpec: { frames: [0, 30] } });
    assert.strictEqual(missing.ok, false);
    assert.strictEqual(missing.failed, true);
    assert.strictEqual(missing.missing, true);
    assert.match(missing.lines[0], /shader light: report missing/);

    // Corrupt JSON -> structured failure, no SyntaxError crash.
    fs.writeFileSync(path.join(out, "preview-dark.json"), "{not-valid-json");
    const corrupt = processShaderModeReport({ out, mode: "dark", shaderSpec: {} });
    assert.strictEqual(corrupt.ok, false);
    assert.strictEqual(corrupt.failed, true);
    assert.strictEqual(corrupt.missing, false);
    assert.match(corrupt.error, /invalid report JSON/);
    assert.strictEqual(readPreviewReport(path.join(out, "preview-dark.json")).ok, false);

    // Valid JSON missing shader payload -> structured failure.
    fs.writeFileSync(path.join(out, "preview-light.json"), JSON.stringify({ mode: "light", diagnostics: [] }));
    const noShader = processShaderModeReport({ out, mode: "light", shaderSpec: {} });
    assert.strictEqual(noShader.ok, false);
    assert.match(noShader.error, /no shader payload/);

    // Valid shader payload with null click.cell (out-of-stage click) and missing frame PNG -> guarded cleanly.
    fs.writeFileSync(path.join(out, "preview-light.json"), JSON.stringify({
      mode: "light",
      shader: {
        status: "click outside the stage",
        size: null,
        sharpness: null,
        stage: { width: 800, height: 600, ratio: 1 },
        driver: "preview",
        desktop: "19.0",
        gpu: "test-gpu",
        frames: [{ n: 0, t: 0, file: "missing-frame.png", size: [100, 100], pixel: [1, 2, 3, 255] }],
        click: { x: 900, y: 700, t: 100, hold: 50, cell: null, pressedAt: null, liftedAt: null, samples: [] },
      },
    }));
    const guarded = processShaderModeReport({ out, mode: "light", shaderSpec: { frames: [0] } });
    assert.strictEqual(guarded.failed, true);
    assert.ok(guarded.lines.some((l) => /missing-frame\.png\tframe 0 missing/.test(l)));
    assert.ok(guarded.lines.some((l) => /frost cell none/.test(l)));
    assert.ok(guarded.lines.some((l) => /frost mean none/.test(l)));
  });

  test("runPreflight and --preflight/--json enforce structured diagnostic contracts", async () => {
    const { runPreflight, formatPreflightText } = await load("preview.mjs");
    const fakeDir = tmp();
    const fakeAsar = path.join(fakeDir, "ion-dist.asar");
    const fakeBrowser = path.join(fakeDir, "msedge.exe");
    fs.writeFileSync(fakeAsar, "");
    fs.writeFileSync(fakeBrowser, "");

    const ready = {
      asar: fakeAsar,
      cache: fakeDir,
      findAsarFn: () => ({ asar: fakeAsar, version: "19.0.0" }),
      findBrowserFn: () => fakeBrowser,
      assertOutsideGitFn: () => {},
      prepareBundleFn: () => ({ found: { engineFile: "engine.js" } }),
      resolveCommandFn: () => [process.execPath, "cli.js"],
      probeVersionFn: () => "2.1.346 (Claude Code)",
      probeFfmpegFn: () => false,
    };
    const okRes = runPreflight(ready);
    assert.strictEqual(okRes.ok, true);
    assert.strictEqual(okRes.preflight, true);
    assert.strictEqual(okRes.meter.passed, 5);
    assert.strictEqual(okRes.meter.failed, 0);
    assert.strictEqual(okRes.meter.skipped, 1);
    assert.match(formatPreflightText(okRes), /^preflight\tok\t\d+ ms/);

    // Everything is installed, but this build's drawing code is not where the preview reads it: it cannot draw.
    const newBuild = runPreflight({ ...ready, prepareBundleFn: () => { throw new Error('anchor "siteClass" not found in engine.js'); } });
    assert.strictEqual(newBuild.ok, false);
    const renderer = newBuild.checks.find((c) => c.check === "renderer");
    assert.deepStrictEqual([renderer.status, renderer.reason], ["error", 'anchor "siteClass" not found in engine.js']);
    assert.match(renderer.fix_hint, /Update Mod Kit/);

    // Missing browser + missing claude (when required) + missing ffmpeg (when --video) all fail with fix_hint.
    const failRes = runPreflight({
      asar: fakeAsar,
      cache: fakeDir,
      needsClaude: true,
      needsVideo: true,
      findAsarFn: () => { throw new Error("desktop missing"); },
      findBrowserFn: () => path.join(fakeDir, "nope.exe"),
      assertOutsideGitFn: () => { throw new Error("inside git"); },
      resolveCommandFn: () => { throw new Error("claude missing"); },
      probeFfmpegFn: () => false,
    });
    assert.strictEqual(failRes.ok, false);
    assert.strictEqual(failRes.meter.failed, 5);
    for (const c of failRes.checks) {
      // What it could not look at is not checked, and it says so.
      assert.strictEqual(c.status, c.check === "renderer" ? "skipped" : "error", c.check);
      assert.ok(c.reason && c.fix_hint, JSON.stringify(c));
    }

    // With needsClaude: false (e.g., --tree), missing claude warns instead of failing preflight.
    // A busy computer took up to 17 s to start a CLI that was there all along (OBS).
    const slowCli = path.join(fakeDir, "slow-cli.js");
    fs.writeFileSync(slowCli, 'setTimeout(() => console.log("2.1.355 (Claude Code)"), 5500);');
    const slow = runPreflight({ ...ready, command: [process.execPath, slowCli], resolveCommandFn: (c) => c, probeVersionFn: undefined }).checks.find((c) => c.check === "claude");
    assert.deepStrictEqual([slow.status, slow.version], ["pass", "2.1.355 (Claude Code)"], slow.reason);
    // One that is slower still, up to 42 s there, is told apart from one that is not installed; so is ffmpeg.
    const late = () => { throw Object.assign(new Error("spawnSync ffmpeg ETIMEDOUT"), { code: "ETIMEDOUT" }); };
    const tooSlow = runPreflight({ ...ready, startMs: 500, needsVideo: true, command: [process.execPath, slowCli], resolveCommandFn: (c) => c, probeVersionFn: undefined, probeFfmpegFn: late }).checks;
    for (const name of ["claude", "ffmpeg"]) {
      const c = tooSlow.find((x) => x.check === name);
      assert.deepStrictEqual([c.status, c.reason, c.fix_hint], ["error", "no answer within 0.5 s", "If this computer is busy, run this again in a moment"], name);
    }
    const gone = () => { throw Object.assign(new Error("spawnSync x ENOENT"), { code: "ENOENT" }); };
    const absent = runPreflight({ ...ready, needsVideo: true, probeVersionFn: gone, probeFfmpegFn: gone }).checks;
    assert.match(absent.find((x) => x.check === "claude").fix_hint, /^Install Claude Code/);
    assert.deepStrictEqual((({ reason, fix_hint }) => [reason, fix_hint])(absent.find((x) => x.check === "ffmpeg")), ["ffmpeg is not on PATH", "Install ffmpeg to enable --video MP4 export"]);
    // One that is there and fails, or may not be run, is not called missing either: its own words are the reason.
    const failing = path.join(fakeDir, "failing-cli.js");
    fs.writeFileSync(failing, 'console.error("bad license\\nask your admin"); process.exitCode = 3;');
    const barred = () => { throw Object.assign(new Error("spawnSync ffmpeg EACCES"), { code: "EACCES", syscall: "spawnSync ffmpeg" }); };
    const broken = runPreflight({ ...ready, needsVideo: true, command: [process.execPath, failing], resolveCommandFn: (c) => c, probeVersionFn: undefined, probeFfmpegFn: barred }).checks;
    for (const [name, reason, ask] of [["claude", /^Command failed: .*failing-cli\.js --version bad license ask your admin$/, "claude --version"], ["ffmpeg", /^spawnSync ffmpeg EACCES$/, "ffmpeg -version"]]) {
      const c = broken.find((x) => x.check === name);
      assert.match(c.reason, reason);
      assert.deepStrictEqual([c.status, c.fix_hint], ["error", `Run \`${ask}\` in a terminal to see why it fails`], name);
    }

    const treeOnlyRes = runPreflight({ ...ready, needsClaude: false, resolveCommandFn: () => { throw new Error("claude missing"); }, probeFfmpegFn: () => true });
    assert.strictEqual(treeOnlyRes.ok, true);
    assert.strictEqual(treeOnlyRes.checks.find((c) => c.check === "claude").status, "warn");

    // Cold CLI --preflight --json with missing --asar and git-inside --cache exits 1 with valid JSON.
    const cliFail = runPreview("--preflight", "--json", "--asar", path.join(fakeDir, "missing.asar"), "--cache", ROOT);
    assert.strictEqual(cliFail.status, 1, cliFail.stderr);
    const cliPre = JSON.parse(cliFail.stdout);
    assert.strictEqual(cliPre.ok, false);
    assert.strictEqual(cliPre.preflight, true);
    assert.strictEqual(cliPre.checks.find((c) => c.check === "desktop").status, "error");
    assert.strictEqual(cliPre.checks.find((c) => c.check === "cache").status, "error");

    // Cold CLI usage errors under --json exit 2 with structured USAGE_ERROR envelope.
    const cliBadFlag = runPreview("--json", "--bogus-flag");
    assert.strictEqual(cliBadFlag.status, 2);
    const badJson = JSON.parse(cliBadFlag.stdout);
    assert.strictEqual(badJson.ok, false);
    assert.strictEqual(badJson.error.code, "USAGE_ERROR");
    assert.ok(badJson.error.fix_hint);

    const cliBadAsar = runPreview("--json", "--asar", path.join(fakeDir, "missing.asar"));
    assert.strictEqual(cliBadAsar.status, 2);
    const badAsarJson = JSON.parse(cliBadAsar.stdout);
    assert.strictEqual(badAsarJson.ok, false);
    assert.strictEqual(badAsarJson.error.code, "USAGE_ERROR");
  });

  test("dedupes fetchPlugin and fetchShader onto one shared session harness", () => {
    const src = fs.readFileSync(PREVIEW_SCRIPT, "utf8");
    assert.match(src, /async function withPluginSession\(/);
    const spawnCalls = src.match(/spawn\(cmd, \[\.\.\.pre, '-p'/g) ?? [];
    assert.strictEqual(spawnCalls.length, 1, "fetchPlugin and fetchShader must share one claude -p session harness");
  });

  test("exposes checkWireTree and wire helpers directly from page/preview.js for Node imports", async () => {
    const page = await load("page/preview.js");
    assert.strictEqual(typeof page.checkWireTree, "function");
    assert.strictEqual(typeof page.wireVerdict, "function");
    assert.strictEqual(typeof page.treeToDraw, "function");
    assert.strictEqual(typeof page.withWireHandles, "function");
    assert.strictEqual(typeof page.loadStylesheets, "function");

    const checked = page.checkWireTree({ type: "Box", props: {}, children: [{ type: "Text", props: {}, children: ["hi"] }] }, (arg) => ({ tree: arg.tree }), false);
    assert.strictEqual(checked.limitsOk, true);
    assert.strictEqual(checked.accepted, true);
    assert.strictEqual(checked.nodes, 3);
    assert.deepStrictEqual(checked.degraded, []);
  });

  test("orders mod-check text output by severity (error > fail > pass > skipped) without mutating JSON order", async () => {
    const modCheck = await import(pathToFileURL(path.join(ROOT, "scripts", "mod-check.mjs")).href);
    const report = {
      ok: false,
      mods: [
        {
          mod: "clean-mod",
          ok: true,
          checks: [
            { check: "validate", status: "pass", ms: 10 },
            { check: "test", status: "skipped", reason: "no hooks/hooks.json", ms: 0 },
          ],
        },
        {
          mod: "fail-mod",
          ok: false,
          checks: [
            { check: "validate", status: "pass", ms: 5 },
            { check: "look", status: "fail", findings: [{ file: "hooks/r.tsx", line: 3, rule: "3", value: "gap", message: "gap: msg", fix: "add gap" }], ms: 2 },
          ],
        },
        {
          mod: "error-mod",
          ok: false,
          checks: [
            { check: "test", status: "skipped", reason: "none", ms: 0 },
            { check: "look", status: "pass", ms: 1 },
            { check: "colors", status: "fail", findings: [{ file: "hooks/r.tsx", line: 1, rule: "1", value: "#fff", message: "raw-hex", fix: "use ThemeKey" }], ms: 3 },
            { check: "types", status: "error", reason: "no tsconfig.json", fix_hint: "Pass --types", ms: 1 },
          ],
        },
      ],
    };
    const origModOrder = report.mods.map((m) => m.mod);
    const origCheckOrder = report.mods[2].checks.map((c) => c.check);

    const text = modCheck.formatTextReport(report);
    assert.deepStrictEqual(report.mods.map((m) => m.mod), origModOrder, "must not mutate report.mods");
    assert.deepStrictEqual(report.mods[2].checks.map((c) => c.check), origCheckOrder, "must not mutate checks");

    const errIdx = text.indexOf("error-mod\tFAIL");
    const failIdx = text.indexOf("fail-mod\tFAIL");
    const cleanIdx = text.indexOf("clean-mod\tok");
    assert.ok(errIdx >= 0 && errIdx < failIdx && failIdx < cleanIdx, text);

    const errModBlock = text.slice(errIdx, failIdx);
    const posTypes = errModBlock.indexOf("  types\terror");
    const posColors = errModBlock.indexOf("  colors\tfail");
    const posLook = errModBlock.indexOf("  look\tpass");
    const posTest = errModBlock.indexOf("  test\tskipped");
    assert.ok(posTypes < posColors && posColors < posLook && posLook < posTest, errModBlock);

    // End-to-end CLI text vs --json order check.
    const modCheckScript = path.join(ROOT, "scripts", "mod-check.mjs");
    const lookPass = path.join(ROOT, "tests", "fixtures", "mod-check", "look-pass");
    const lookFail = path.join(ROOT, "tests", "fixtures", "mod-check", "look-fail");
    const noBundled = tmp();
    const env = { ...process.env, MOD_KIT_BUNDLED_SKILLS: noBundled };

    const txtMulti = cp.spawnSync(process.execPath, [modCheckScript, "--only", "look", lookPass, lookFail], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env });
    assert.strictEqual(txtMulti.status, 1);
    assert.ok(txtMulti.stdout.indexOf(`${lookFail}\tFAIL`) < txtMulti.stdout.indexOf(`${lookPass}\tok`), txtMulti.stdout);

    const txtChecks = cp.spawnSync(process.execPath, [modCheckScript, "--only", "look,types", lookPass], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env });
    assert.strictEqual(txtChecks.status, 2);
    assert.ok(txtChecks.stdout.indexOf("  types\terror") < txtChecks.stdout.indexOf("  look\tpass"), txtChecks.stdout);

    const jsonChecks = cp.spawnSync(process.execPath, [modCheckScript, "--json", "--only", "look,types", lookPass], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env });
    assert.strictEqual(jsonChecks.status, 2);
    const parsedJson = JSON.parse(jsonChecks.stdout);
    assert.deepStrictEqual(parsedJson.mods[0].checks.map((c) => c.check), ["look", "types"]);
  });
});
