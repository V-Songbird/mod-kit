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
