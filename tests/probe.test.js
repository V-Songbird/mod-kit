"use strict";

// The probe mod's shape recorder, its size bounds and its reader, on synthetic input.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const PROBE = path.join(__dirname, "..", "scripts", "probe");
const load = (file) => import(pathToFileURL(path.join(PROBE, file)).href);

const SECRET = "hunter2-private-text";

describe("shapeOf", () => {
  test("names keys and types and never a value", async () => {
    const { shapeOf } = await load("hooks/recorder.mjs");
    const shape = shapeOf({ text: SECRET, n: 3, ok: true, none: null, list: [1, 2, 3], deep: { a: [{ b: "x" }] }, f() {} });
    assert.strictEqual(shape, "{deep:{a:[{b:string}]x1},f:function,list:[number]x3,n:number,none:null,ok:boolean,text:string}");
    assert.ok(!shape.includes(SECRET));
  });

  test("lists the distinct element shapes of an array and counts all of it", async () => {
    const { shapeOf } = await load("hooks/recorder.mjs");
    assert.strictEqual(shapeOf([1, "a", 2, "b"]), "[number|string]x4");
    assert.strictEqual(shapeOf([]), "[]");
    assert.strictEqual(shapeOf({}), "{}");
  });

  test("stops at the depth, the key count and the length bounds, and survives a cycle and a throwing getter", async () => {
    const { shapeOf, LIMITS } = await load("hooks/recorder.mjs");
    assert.strictEqual(shapeOf({ a: { b: { c: { d: { e: 1 } } } } }), "{a:{b:{c:{d:{…}}}}}");
    const wide = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${String(i).padStart(2, "0")}`, 1]));
    assert.match(shapeOf(wide, { ...LIMITS, shapeLength: 5000 }), /…\+10\}$/);
    assert.ok(shapeOf(wide).length <= LIMITS.shapeLength);
    const loop = { name: "x" };
    loop.self = loop;
    assert.ok(shapeOf(loop).startsWith("{name:string,self:{"));
    const trap = { get boom() { throw new Error("no"); }, fine: 1 };
    assert.strictEqual(shapeOf(trap), "{boom:?,fine:number}");
  });
});

describe("createRecorder", () => {
  test("counts events by name and shape and keeps ui.render ids and props keys", async () => {
    const { createRecorder } = await load("hooks/recorder.mjs");
    const rec = createRecorder();
    rec.recordEvent("tool.call", { tool: "Bash", command: SECRET });
    rec.recordEvent("tool.call", { tool: "Read", command: "other" });
    rec.recordEvent("tool.call", { tool: "Read", path: "p" });
    rec.recordRender("AssistantMessage", "msg_1", { text: SECRET, onScreen: null }, "desktop");
    rec.recordRender("AssistantMessage", "msg_1", { text: "again", onScreen: null }, "desktop");
    rec.recordRender("AssistantMessage", "msg_2", { text: "x", onScreen: { first: 0, last: 3 } }, "desktop");
    const out = rec.toJSON();
    assert.strictEqual(out.events["tool.call"].n, 3);
    assert.deepStrictEqual(out.events["tool.call"].shapes, { "{command:string,tool:string}": 2, "{path:string,tool:string}": 1 });
    const draw = out.renders.AssistantMessage;
    assert.strictEqual(draw.n, 3);
    assert.deepStrictEqual(draw.ids, ["msg_1", "msg_2"]);
    assert.deepStrictEqual(draw.surfaces, { desktop: 3 });
    assert.deepStrictEqual(draw.props, { "{onScreen:null,text:string}": 2, "{onScreen:{first:number,last:number},text:string}": 1 });
    assert.ok(!JSON.stringify(out).includes(SECRET));
  });

  test("keeps at most the bounded number of shapes, names and ids, and counts the rest", async () => {
    const { createRecorder, LIMITS } = await load("hooks/recorder.mjs");
    const rec = createRecorder({ ...LIMITS, shapesPerName: 3, names: 2, ids: 2 });
    for (let i = 0; i < 6; i += 1) rec.recordEvent("a", { [`k${i}`]: 1 });
    rec.recordEvent("b", {});
    rec.recordEvent("c", {});
    for (let i = 0; i < 5; i += 1) rec.recordRender("Pane", `id${i}`, {}, "desktop");
    const out = rec.toJSON();
    assert.strictEqual(Object.keys(out.events.a.shapes).length, 3);
    assert.strictEqual(out.events.a.other, 3);
    assert.strictEqual(out.events.a.n, 6);
    assert.deepStrictEqual(Object.keys(out.events).sort(), ["a", "b"]);
    assert.strictEqual(out.dropped, 1);
    assert.deepStrictEqual(out.renders.Pane.ids, ["id0", "id1"]);
  });

  test("stays under the byte bound however many shapes arrive", async () => {
    const { createRecorder, LIMITS } = await load("hooks/recorder.mjs");
    const limits = { ...LIMITS, bytes: 4000, shapesPerName: 1000, names: 1000 };
    const rec = createRecorder(limits);
    for (let i = 0; i < 2000; i += 1) {
      rec.recordEvent(`event.${i}`, { [`key${i}`]: i, other: [i] });
      rec.recordRender(`Component${i}`, `request-${i}`, { [`prop${i}`]: "x" }, "desktop");
    }
    const text = JSON.stringify(rec.toJSON());
    assert.ok(text.length <= limits.bytes + 2000, `${text.length} bytes`);
    assert.ok(rec.toJSON().dropped > 0);
  });

  test("resumes a saved record and ignores one of another format", async () => {
    const { createRecorder } = await load("hooks/recorder.mjs");
    const first = createRecorder();
    first.recordEvent("session.start", { cwd: "/" });
    const second = createRecorder(undefined, first.toJSON());
    second.recordEvent("session.start", { cwd: "/" });
    assert.strictEqual(second.toJSON().events["session.start"].n, 2);
    assert.deepStrictEqual(createRecorder(undefined, { format: "other", events: { x: 1 } }).toJSON().events, {});
    assert.deepStrictEqual(createRecorder(undefined, "junk").toJSON().events, {});
  });
});

describe("reader", () => {
  const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), "probe-read-"));

  async function sampleRecord() {
    const { createRecorder } = await load("hooks/recorder.mjs");
    const rec = createRecorder();
    rec.recordEvent("turn.complete", { turnId: "t", durationMs: 5 });
    rec.recordRender("AssistantMessage", "msg_9", { text: SECRET }, "desktop");
    return rec.toJSON();
  }

  test("summarizes a probe record found under any wrapper in a store file", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    const file = path.join(dir, "store.json");
    fs.writeFileSync(file, JSON.stringify({ meta: 1, data: { probe: await sampleRecord() } }));
    for (const argv of [[file], ["summary", file]]) {
      const { code, text } = run(argv);
      assert.strictEqual(code, 0);
      assert.match(text, /turn\.complete {2}x1 {2}1 shapes/);
      assert.match(text, /\{durationMs:number,turnId:string\}/);
      assert.match(text, /AssistantMessage {2}x1 {2}surfaces: desktop 1/);
      assert.match(text, /requestId: msg_9/);
      assert.ok(!text.includes(SECRET));
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("dumps a store file whole, or as shapes with no values", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    const file = path.join(dir, "other.json");
    fs.writeFileSync(file, JSON.stringify({ notes: [{ text: SECRET }], count: 2 }));
    const whole = run(["dump", file]);
    assert.deepStrictEqual(JSON.parse(whole.text), { notes: [{ text: SECRET }], count: 2 });
    const shapes = run(["dump", file, "--shapes"]);
    assert.deepStrictEqual(JSON.parse(shapes.text), { notes: "[{text:string}]x1", count: "number" });
    assert.ok(!shapes.text.includes(SECRET));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("says what a file without a probe record holds, and fails clearly on a missing or broken file", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    const file = path.join(dir, "plain.json");
    fs.writeFileSync(file, JSON.stringify({ a: 1 }));
    const none = run(["summary", file]);
    assert.strictEqual(none.code, 1);
    assert.match(none.text, /no probe record/);
    const bad = path.join(dir, "bad.json");
    fs.writeFileSync(bad, "{nope");
    assert.strictEqual(run([bad]).code, 1);
    assert.match(run([path.join(dir, "missing.json")]).text, /cannot read/);
    assert.strictEqual(run([]).code, 2);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("finds json files and marks the one that holds a probe record", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    fs.mkdirSync(path.join(dir, "a", "b"), { recursive: true });
    fs.writeFileSync(path.join(dir, "a", "b", "probe.json"), JSON.stringify({ x: await sampleRecord() }));
    fs.writeFileSync(path.join(dir, "plain.json"), "{}");
    fs.writeFileSync(path.join(dir, "note.txt"), "x");
    const { code, text } = run(["find", dir]);
    assert.strictEqual(code, 0);
    const lines = text.split("\n");
    assert.strictEqual(lines.length, 2);
    assert.ok(lines.find((line) => line.startsWith("probe") && line.endsWith("probe.json")));
    assert.ok(lines.find((line) => line.startsWith("     ") && line.endsWith("plain.json")));
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("probe mod files", () => {
  test("the manifest, the hooks file and the module agree, and the module only passes events on", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(PROBE, ".claude-plugin", "plugin.json"), "utf8"));
    assert.strictEqual(manifest.name, "mod-kit-probe");
    const hooks = JSON.parse(fs.readFileSync(path.join(PROBE, "hooks", "hooks.json"), "utf8"));
    assert.deepStrictEqual(hooks.modules, ["./register.ts"]);
    const source = fs.readFileSync(path.join(PROBE, "hooks", "register.ts"), "utf8");
    assert.match(source, /export const register: Register/);
    assert.match(source, /on\('\*'/);
    assert.match(source, /on\('ui\.render', \{ plugin: '\*' \}/);
    assert.ok(!/deny|next\(\{/.test(source), "the probe must pass every event on unchanged");
  });
});
