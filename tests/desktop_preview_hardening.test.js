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
  const runCli = (...args) => {
    const r = cp.spawnSync(process.execPath, [PREVIEW_SCRIPT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 5000 });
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
      const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("validateCost hung on open parent stdin")); }, 5000);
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
  test("builds pair specs for ok non-transcript items, serves pair html, and clears pair artifacts", async () => {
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
    fs.writeFileSync(path.join(saveDir, "tree-0000-pair.html"), "<html>pair</html>");
    fs.writeFileSync(path.join(saveDir, "evil.html"), "<html>no</html>");
    const server = await startServer({ bundle, input: { tree: null, site: "pane" }, saveDir });
    const { port } = server.address();
    const get = (p) => new Promise((ok, no) => {
      http.get({ host: "127.0.0.1", port, path: p, headers: { host: `127.0.0.1:${port}` } }, (res) => {
        let body = ""; res.on("data", (d) => { body += d; }); res.on("end", () => ok({ status: res.statusCode, body }));
      }).on("error", no);
    });
    try {
      assert.strictEqual((await get("/__out/tree-0000-pair.html")).status, 200);
      assert.strictEqual((await get("/__out/evil.html")).status, 404);
    } finally {
      server.close();
    }

    fs.writeFileSync(path.join(saveDir, "tree-0000-pair.png"), "png");
    fs.writeFileSync(path.join(saveDir, "keep.txt"), "ok");
    clearTestShots(saveDir);
    assert.deepStrictEqual(fs.readdirSync(saveDir).sort(), ["evil.html", "keep.txt"]);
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
    assert.match(guideSkill, /\/mod-kit:preview/);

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
