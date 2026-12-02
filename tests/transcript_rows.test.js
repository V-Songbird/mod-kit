"use strict";

// The transcript inventory script: it counts row kinds per turn, splits thinking by thinkingDisplay, and skips the
// engine's non-message records. The transcript is synthetic.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const { pathToFileURL } = require("node:url");

const SCRIPT = path.join(__dirname, "..", "scripts", "transcript-rows.mjs");
const asst = (content, extra) => ({ type: "assistant", message: { role: "assistant", content }, ...extra });
const user = (content, extra) => ({ type: "user", message: { role: "user", content }, ...extra });
const call = (id) => ({ type: "tool_use", id, name: "Read", input: {} });
const done = (id) => user([{ type: "tool_result", tool_use_id: id, content: "ok" }]);

const RECORDS = [
  { type: "api-request", n: 1 },
  { type: "data-flow-records", n: 1 },
  { type: "attachment", attachment: { type: "hook_success" } },
  user("first prompt"),
  asst([{ type: "thinking", thinking: "", signature: "s" }], { thinkingDisplay: "omitted" }),
  asst([{ type: "thinking", thinking: "", signature: "s" }], { thinkingDisplay: "summarized" }),
  asst([{ type: "thinking", thinking: "", signature: "s" }]),
  asst([{ type: "text", text: "hello" }, call("a"), call("b")]),
  done("a"),
  done("b"),
  { type: "api-request-blob" },
  { type: "api-request-shape" },
  { type: "attachment", attachment: { type: "queued_command" } },
  { type: "attachment", attachment: { type: "date" } },
  user([{ type: "text", text: "second prompt" }]),
  asst([call("c")]),
  done("c"),
  { type: "system", subtype: "compact_boundary" },
  user("summary", { isCompactSummary: true }),
  asst([{ type: "server_tool_use", id: "s", name: "x", input: {} }]),
];

const run = (text, ...args) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-rows-test-"));
  try {
    const file = path.join(dir, "session.jsonl");
    fs.writeFileSync(file, text);
    return cp.spawnSync(process.execPath, [SCRIPT, file, ...args], { encoding: "utf8" });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

test("counts every row kind in total and per turn", () => {
  const res = run(RECORDS.map((r) => JSON.stringify(r)).join("\n") + "\nnot json\n", "--json");
  assert.strictEqual(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.deepStrictEqual(out.totals, {
    userPrompt: 2, "thinking:omitted": 1, "thinking:summarized": 1, "thinking:unset": 1, text: 1,
    toolUse: 3, toolGroup: 1, toolResult: 3, queuedCommand: 1, hookRow: 1, compaction: 1, serverToolUse: 1,
  });
  assert.deepStrictEqual(out.skipped, {
    "api-request": 1, "data-flow-records": 1, "api-request-blob": 1, "api-request-shape": 1, "attachment:date": 1,
    "user:compactSummary": 1,
  });
  assert.strictEqual(out.bad, 1);
  assert.strictEqual(out.turns.length, 3, "engine records open no turn; hook row before the first prompt is turn 0");
  assert.deepStrictEqual(out.turns[0].counts, { hookRow: 1 });
  assert.strictEqual(out.turns[1].counts.toolGroup, 1);
  assert.strictEqual(out.turns[2].counts.userPrompt, 1);
});

const inventoryOf = async (records) => {
  const { inventory } = await import(pathToFileURL(SCRIPT).href);
  return inventory(records.map((r) => JSON.stringify(r)).join("\n"));
};

test("counts one compaction once, at its boundary", async () => {
  const out = await inventoryOf([
    user("prompt"),
    { type: "system", subtype: "compact_boundary" },
    user("summary", { isCompactSummary: true }),
    user([{ type: "text", text: "summary" }], { isCompactSummary: true }),
  ]);
  assert.strictEqual(out.totals.compaction, 1);
  assert.strictEqual(out.skipped["user:compactSummary"], 2);
  assert.strictEqual(out.turns.length, 1);
});

test("does not count engine-written user records as prompts or turns", async () => {
  const out = await inventoryOf([
    user("real prompt"),
    asst([call("a")]),
    user([{ type: "tool_result", tool_use_id: "a", content: "ok" }, { type: "text", text: "sent beside" }]),
    user("[Request interrupted by user]"),
    user([{ type: "text", text: "[Request interrupted by user for tool use]" }]),
    user("<local-command-stdout>done</local-command-stdout>"),
    user([{ type: "text", text: "<local-command-stdout></local-command-stdout><local-command-stderr>err</local-command-stderr>" }]),
    user("<bash-stdout>out</bash-stdout><bash-stderr></bash-stderr>"),
  ]);
  assert.strictEqual(out.totals.userPrompt, 1);
  assert.strictEqual(out.totals.toolResult, 1);
  assert.strictEqual(out.turns.length, 1);
  assert.deepStrictEqual(out.skipped, {
    "user:textBesideToolResult": 1, "user:interrupt": 2, "user:commandOutput": 3,
  });
});

test("keeps a tool run across invisible thinking and ends it at visible text", async () => {
  const out = await inventoryOf([
    user("prompt"),
    asst([call("a")]),
    done("a"),
    asst([{ type: "thinking", thinking: "", signature: "s" }], { thinkingDisplay: "omitted" }),
    asst([{ type: "redacted_thinking", data: "x" }]),
    asst([call("b")]),
    done("b"),
    asst([{ type: "thinking", thinking: "  ", signature: "s" }, call("c")]),
    done("c"),
    asst([{ type: "text", text: "between" }]),
    asst([call("d")]),
  ]);
  assert.strictEqual(out.totals.toolUse, 4);
  assert.strictEqual(out.totals.toolGroup, 1, "a, b and c are one run; text ends it before d");
});

test("matches many output tag pairs in linear time", async () => {
  const pairs = "<local-command-stdout>out</local-command-stdout><local-command-stderr></local-command-stderr>".repeat(2000);
  const started = Date.now();
  const out = await inventoryOf([user(pairs + "then a prompt"), user(pairs + "  \n"), user("<local-command-stdout>open")]);
  // A backtracking match takes minutes at about 40 pairs; the bound only leaves room for a loaded machine.
  assert.ok(Date.now() - started < 10000, `took ${Date.now() - started} ms`);
  assert.strictEqual(out.totals.userPrompt, 2, "trailing text and an unclosed tag make prompts");
  assert.strictEqual(out.skipped["user:commandOutput"], 1);
});

test("reads bash output by its start tag and local-command output by whole pairs", async () => {
  const out = await inventoryOf([
    user("<bash-stdout>a</bash-stdout>b</bash-stdout>"),
    user(" <bash-stderr>open"),
    user("<local-command-stdout>a</local-command-stdout>b</local-command-stdout>"),
  ]);
  assert.strictEqual(out.skipped["user:commandOutput"], 2, "anything that starts with a bash tag is output");
  assert.strictEqual(out.totals.userPrompt, 1, "a local-command body with its own close tag inside is a prompt");
});

test("skips empty text blocks without ending a tool run", async () => {
  for (const text of ["", " \n"]) {
    const out = await inventoryOf([user("prompt"), asst([call("a"), { type: "text", text }, call("b")])]);
    assert.strictEqual(out.totals.text, undefined);
    assert.strictEqual(out.totals.toolGroup, 1, JSON.stringify(text));
  }
});

test("ends a tool run at an engine-written user record", async () => {
  for (const between of [
    user("[Request interrupted by user]"),
    user("<local-command-stdout>done</local-command-stdout>"),
    user([{ type: "tool_result", tool_use_id: "a", content: "ok" }, { type: "text", text: "sent beside" }]),
  ]) {
    const out = await inventoryOf([user("prompt"), asst([call("a")]), between, asst([call("b")])]);
    assert.strictEqual(out.totals.toolUse, 2);
    assert.strictEqual(out.totals.toolGroup, undefined, JSON.stringify(between));
  }
});

// A thinking signature whose field 2.1.8 holds `kind`, the shape Desktop decodes to find a narration.
const field = (n, bytes) => Buffer.concat([Buffer.from([n * 8 + 2, bytes.length]), bytes]);
const signature = (kind) => field(2, field(1, field(8, Buffer.from(kind)))).toString("base64");
const thought = (text, kind) => ({ type: "thinking", thinking: text, signature: signature(kind) });

test("tells narrations apart and ends a tool run only at one with text", async () => {
  const runAcross = async (block) => (await inventoryOf([user("prompt"), asst([call("a"), block, call("b")])])).totals;
  const narrated = await runAcross(thought("I will read the next file", "narration"));
  assert.strictEqual(narrated.toolGroup, undefined, "a narration with text ends the run");
  assert.strictEqual(narrated.narration, 1);
  assert.strictEqual(narrated["thinking:unset"], undefined);
  const empty = await runAcross(thought(" ", "narration"));
  assert.strictEqual(empty.toolGroup, 1, "an empty narration draws no row");
  assert.strictEqual(empty.narration, undefined);
  assert.strictEqual(empty["thinking:unset"], 1);
  const thinking = await runAcross(thought("weighing options", "thinking"));
  assert.strictEqual(thinking.toolGroup, 1, "other thinking text joins the next tool");
  assert.strictEqual(thinking["thinking:unset"], 1);
  assert.strictEqual((await runAcross({ type: "thinking", thinking: "x", signature: "not base64!" })).toolGroup, 1);
  const refused = { ...thought("x", "narration"), signature: signature("narration") + "!" };
  assert.strictEqual((await runAcross(refused)).narration, undefined, "a signature atob refuses is no narration");
});

test("prints the prompt-turn count and names turn 0", () => {
  const res = run([{ type: "attachment", attachment: { type: "hook_success" } }, user("a"), user("b")].map((r) => JSON.stringify(r)).join("\n"));
  assert.strictEqual(res.status, 0, res.stderr);
  assert.match(res.stdout, /^3 lines, 0 unreadable, 2 turns plus turn 0$/m);
  const bare = run(JSON.stringify(user("a")));
  assert.match(bare.stdout, /^1 lines, 0 unreadable, 1 turns$/m);
});

test("reserves turn 0 for rows before the first prompt", async () => {
  const bare = await inventoryOf([user("first"), user("second")]);
  assert.deepStrictEqual(bare.turns.map((t) => t.turn), [1, 2]);
  const hooked = await inventoryOf([{ type: "attachment", attachment: { type: "hook_success" } }, user("first"), user("second")]);
  assert.deepStrictEqual(hooked.turns.map((t) => t.turn), [0, 1, 2]);
});

test("keeps a tool run across hook rows and a compaction", async () => {
  const out = await inventoryOf([
    user("prompt"),
    asst([call("a")]),
    done("a"),
    { type: "attachment", attachment: { type: "hook_success" } },
    { type: "system", subtype: "compact_boundary" },
    user("summary", { isCompactSummary: true }),
    asst([call("b")]),
  ]);
  assert.strictEqual(out.totals.toolGroup, 1);
});

test("opens a turn and ends a tool run at a delivered queued send, and not at one whose text is no prompt", async () => {
  const queued = (prompt) => ({ type: "attachment", attachment: { type: "queued_command", ...(prompt !== undefined && { prompt }) } });
  const delivered = await inventoryOf([user("prompt"), asst([call("a")]), queued([{ type: "text", text: "also this" }]), asst([call("b")])]);
  assert.strictEqual(delivered.totals.queuedCommand, 1);
  assert.strictEqual(delivered.totals.toolGroup, undefined, "the queued send ends the run");
  assert.deepStrictEqual(delivered.turns.map((t) => t.counts), [{ userPrompt: 1, toolUse: 1 }, { queuedCommand: 1, toolUse: 1 }]);
  const beside = [{ type: "tool_result", tool_use_id: "a", content: "ok" }, { type: "text", text: "also this" }];
  for (const prompt of ["[Request interrupted by user]", undefined, beside]) {
    const out = await inventoryOf([user("prompt"), asst([call("a")]), queued(prompt), asst([call("b")])]);
    assert.strictEqual(out.turns.length, 1, JSON.stringify(prompt));
    assert.strictEqual(out.totals.queuedCommand, 1);
    assert.strictEqual(out.totals.toolGroup, 1, `${JSON.stringify(prompt)} keeps the run`);
  }
});

test("names server-tool results and keeps the tool run across them", async () => {
  const out = await inventoryOf([
    user("prompt"),
    asst([
      call("a"),
      { type: "server_tool_use", id: "s", name: "web_search", input: {} },
      { type: "web_search_tool_result", tool_use_id: "s", content: [] },
      call("b"),
    ]),
  ]);
  assert.strictEqual(out.totals.serverToolResult, 1);
  assert.strictEqual(out.totals.toolGroup, 1);
  assert.ok(!Object.keys(out.totals).some((k) => k.startsWith("other:")));
});

test("reads a file that starts with a byte-order mark", () => {
  const res = run("﻿" + JSON.stringify(user("prompt")) + "\n", "--json");
  assert.strictEqual(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.strictEqual(out.bad, 0);
  assert.strictEqual(out.totals.userPrompt, 1);
});

test("refuses an unknown flag", () => {
  const res = run(JSON.stringify(user("prompt")), "--jsno");
  assert.strictEqual(res.status, 2);
  assert.match(res.stderr, /--jsno/);
});

test("prints a text table and never transcript text", () => {
  const res = run(RECORDS.map((r) => JSON.stringify(r)).join("\n"));
  assert.strictEqual(res.status, 0, res.stderr);
  assert.match(res.stdout, /thinking:omitted/);
  assert.doesNotMatch(res.stdout, /first prompt|hello/);
});

test("exits 2 without a readable file", () => {
  const bare = cp.spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
  assert.strictEqual(bare.status, 2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-rows-test-"));
  try {
    const missing = cp.spawnSync(process.execPath, [SCRIPT, path.join(dir, "none.jsonl")], { encoding: "utf8" });
    assert.strictEqual(missing.status, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("can be imported without running", async () => {
  const { inventory } = await import(pathToFileURL(SCRIPT).href);
  assert.deepStrictEqual(inventory("").turns, []);
});
