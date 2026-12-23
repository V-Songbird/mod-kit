"use strict";

// The probe mod's shape recorder, its size bounds and its reader, on synthetic input.

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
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

  test("returns whether a call added a name, shape, id or surface", async () => {
    const { createRecorder, LIMITS } = await load("hooks/recorder.mjs");
    const rec = createRecorder({ ...LIMITS, shapesPerName: 2, names: 2 });
    assert.strictEqual(rec.recordEvent("a", { x: 1 }), true);
    assert.strictEqual(rec.recordEvent("a", { x: 2 }), false);
    assert.strictEqual(rec.recordEvent("a", { y: 1 }), true);
    assert.strictEqual(rec.recordEvent("a", { z: 1 }), false, "a shape past shapesPerName is counted in other");
    assert.strictEqual(rec.recordRender("Pane", "p1", { a: 1 }, "desktop"), true);
    assert.strictEqual(rec.recordRender("Pane", "p1", { a: 1 }, "desktop"), false);
    assert.strictEqual(rec.recordRender("Pane", "p2", { a: 1 }, "desktop"), true);
    assert.strictEqual(rec.recordRender("Pane", "p2", { a: 1 }, "terminal"), true);
    assert.strictEqual(rec.recordRender("Pane", "p2", { b: 1 }, "terminal"), true);
    assert.strictEqual(rec.recordEvent("b", {}), true);
    assert.strictEqual(rec.recordEvent("c", {}), false, "a name past names is dropped");
  });

  test("keeps names like __proto__ and constructor as plain entries", async () => {
    const { createRecorder } = await load("hooks/recorder.mjs");
    const rec = createRecorder();
    for (const name of ["__proto__", "constructor", "toString"]) assert.strictEqual(rec.recordEvent(name, {}), true);
    assert.strictEqual(rec.recordRender("hasOwnProperty", "__proto__", {}, "__proto__"), true);
    const out = rec.toJSON();
    assert.deepStrictEqual(Object.keys(out.events).sort(), ["__proto__", "constructor", "toString"]);
    for (const name of ["__proto__", "constructor", "toString"]) assert.strictEqual(out.events[name].n, 1);
    assert.deepStrictEqual(Object.keys(out.renders), ["hasOwnProperty"]);
    assert.deepStrictEqual(out.renders.hasOwnProperty.ids, ["__proto__"]);
    assert.strictEqual(Object.getOwnPropertyDescriptor(out.renders.hasOwnProperty.surfaces, "__proto__").value, 1);
    assert.deepStrictEqual(Object.keys(Object.prototype), []);
    const resumed = createRecorder(undefined, out);
    assert.strictEqual(resumed.recordEvent("__proto__", {}), false);
    const again = resumed.toJSON();
    assert.strictEqual(Object.getOwnPropertyDescriptor(again.events, "__proto__").value.n, 2);
    assert.strictEqual(again.events.constructor.n, 1);
  });

  test("drops a saved record's malformed parts and recounts its bytes", async () => {
    const { createRecorder, FORMAT } = await load("hooks/recorder.mjs");
    const junk = createRecorder(undefined, { format: FORMAT, events: [1], renders: "x", bytes: 5, dropped: -3 }).toJSON();
    assert.deepStrictEqual(junk.events, {});
    assert.deepStrictEqual(junk.renders, {});
    assert.strictEqual(junk.dropped, 0);
    assert.strictEqual(junk.bytes, JSON.stringify({ ...junk, bytes: 0 }).length);
    const saved = {
      format: FORMAT,
      events: { good: { n: 2, shapes: { "{}": 2 }, other: 0 }, bad: { n: "2", shapes: {}, other: 0 }, worse: null },
      renders: {
        Pane: { n: 1, ids: ["p"], props: { "{}": 1 }, other: 0, surfaces: { desktop: 1 } },
        Band: { n: 1, ids: [3], props: {}, other: 0, surfaces: {} },
      },
      dropped: 4,
      bytes: 0,
    };
    const out = createRecorder(undefined, saved).toJSON();
    assert.deepStrictEqual(Object.keys(out.events), ["good"]);
    assert.deepStrictEqual(Object.keys(out.renders), ["Pane"]);
    assert.strictEqual(out.dropped, 4);
    assert.strictEqual(out.bytes, JSON.stringify({ ...out, bytes: 0 }).length);
  });
});

describe("createProbe", () => {
  // An in-memory stand-in for `$.store` under one key; `hold` makes each set wait until it is released.
  function fakeStore(initial) {
    const store = { value: initial, gets: 0, sets: [], hold: false, waiting: [], failGet: 0, failSet: 0 };
    store.api = {
      get: async () => {
        store.gets += 1;
        if (store.failGet > 0) {
          store.failGet -= 1;
          throw new Error("get failed");
        }
        return store.value;
      },
      set: (value) => {
        if (store.failSet > 0) {
          store.failSet -= 1;
          return Promise.reject(new Error("store full"));
        }
        const write = () => {
          store.sets.push(value);
          store.value = value;
        };
        if (!store.hold) return Promise.resolve(write());
        return new Promise((resolve) => store.waiting.push(() => resolve(write())));
      },
    };
    return store;
  }

  test("records another plugin's store events and skips its own dispatches and ui.render", async () => {
    const { createProbe, SELF } = await load("hooks/recorder.mjs");
    const store = fakeStore();
    const probe = createProbe();
    await probe.hear("store.set", { key: "k", value: { a: 1 } }, "other-mod", store.api);
    await probe.hear("store.get", { key: "k" }, "other-mod", store.api);
    await probe.hear("store.set", { key: "probe", value: {} }, SELF, store.api);
    await probe.hear("ui.render", { component: "Pane" }, "engine", store.api);
    const events = store.value.events;
    assert.deepStrictEqual(Object.keys(events).sort(), ["store.get", "store.set"]);
    assert.strictEqual(events["store.set"].n, 1);
    assert.deepStrictEqual(store.value.renders, {});
  });

  test("its SELF is the manifest's name", async () => {
    const { SELF } = await load("hooks/recorder.mjs");
    const manifest = JSON.parse(fs.readFileSync(path.join(PROBE, ".claude-plugin", "plugin.json"), "utf8"));
    assert.strictEqual(SELF, manifest.name);
  });

  test("saves a new shape at once and repeats every flushEvery hits", async () => {
    const { createProbe, LIMITS } = await load("hooks/recorder.mjs");
    const store = fakeStore();
    const probe = createProbe(LIMITS, 3);
    await probe.hear("tool.call", { tool: "Bash" }, "engine", store.api);
    assert.strictEqual(store.sets.length, 1);
    await probe.hear("tool.call", { tool: "Read" }, "engine", store.api);
    await probe.hear("tool.call", { tool: "Edit" }, "engine", store.api);
    assert.strictEqual(store.sets.length, 1);
    await probe.hear("tool.call", { tool: "Grep" }, "engine", store.api);
    assert.strictEqual(store.sets.length, 2);
    assert.strictEqual(store.value.events["tool.call"].n, 4);
  });

  test("a save asked for while one is pending writes once more, with the latest record", async () => {
    const { createProbe } = await load("hooks/recorder.mjs");
    const store = fakeStore();
    store.hold = true;
    const probe = createProbe();
    const first = probe.hear("a", { x: 1 }, "engine", store.api);
    await new Promise((resolve) => setImmediate(resolve));
    assert.strictEqual(store.waiting.length, 1);
    await probe.hear("a", { y: 1 }, "engine", store.api);
    await probe.hear("a", { z: 1 }, "engine", store.api);
    store.hold = false;
    store.waiting.shift()();
    await first;
    assert.strictEqual(store.sets.length, 2);
    assert.deepStrictEqual(Object.keys(store.value.events.a.shapes).sort(), ["{x:number}", "{y:number}", "{z:number}"]);
  });

  test("concurrent first calls share one load, and a failed load is retried without rejecting", async () => {
    const { createProbe } = await load("hooks/recorder.mjs");
    const store = fakeStore();
    store.failGet = 1;
    const probe = createProbe();
    await Promise.all([probe.hear("a", {}, "engine", store.api), probe.hear("b", {}, "engine", store.api)]);
    assert.strictEqual(store.gets, 1);
    assert.strictEqual(store.sets.length, 0);
    await probe.hear("c", {}, "engine", store.api);
    assert.strictEqual(store.gets, 2);
    assert.deepStrictEqual(Object.keys(store.value.events), ["c"]);
    await Promise.all([probe.hear("d", {}, "engine", store.api), probe.hear("e", {}, "engine", store.api)]);
    assert.strictEqual(store.gets, 2);
  });

  test("a failed save never rejects, and a later hit still saves", async () => {
    const { createProbe } = await load("hooks/recorder.mjs");
    const store = fakeStore();
    store.failSet = 1;
    const probe = createProbe();
    await probe.hear("a", {}, "engine", store.api);
    assert.strictEqual(store.sets.length, 0);
    await probe.hear("b", {}, "engine", store.api);
    assert.deepStrictEqual(Object.keys(store.value.events).sort(), ["a", "b"]);
  });

  test("draw records the component, id, props shape and surface", async () => {
    const { createProbe } = await load("hooks/recorder.mjs");
    const store = fakeStore();
    const probe = createProbe();
    await probe.draw({ component: "AssistantMessage", requestId: "msg_1", props: { text: SECRET }, surface: "desktop" }, store.api);
    const draw = store.value.renders.AssistantMessage;
    assert.strictEqual(draw.n, 1);
    assert.deepStrictEqual(draw.ids, ["msg_1"]);
    assert.deepStrictEqual(draw.props, { "{text:string}": 1 });
    assert.deepStrictEqual(draw.surfaces, { desktop: 1 });
    assert.ok(!JSON.stringify(store.value).includes(SECRET));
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

  test("find says which files it could not look into, instead of listing them as holding no record", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    const whole = JSON.stringify({ x: await sampleRecord() });
    fs.writeFileSync(path.join(dir, "cut.json"), whole.slice(0, -5));
    fs.writeFileSync(path.join(dir, "huge.json"), whole + " ".repeat(8 * 1024 * 1024));
    fs.writeFileSync(path.join(dir, "whole.json"), whole);
    const { code, text } = run(["find", dir]);
    assert.strictEqual(code, 1);
    const of = (name) => text.split("\n").find((line) => line.includes(name));
    assert.match(of("cut.json"), /^\? .*\(not looked into: not whole JSON\)$/);
    assert.match(of("huge.json"), new RegExp(`^\\? +${8 * 1024 * 1024 + Buffer.byteLength(whole)} .*\\(not looked into: over 8 MiB; run summary on it\\)$`));
    assert.match(of("whole.json"), /^probe /);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("find names a folder that does not exist, and a file in its place, instead of listing no records", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    const file = path.join(dir, "note.txt");
    fs.writeFileSync(file, "x");
    for (const target of [path.join(dir, "gone"), file]) assert.deepStrictEqual(run(["find", target]), { code: 1, text: `no folder ${target}` });
    const empty = run(["find", dir]);
    assert.strictEqual(empty.code, 0);
    assert.match(empty.text, /^no \.json files under /);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("refuses an unknown flag with exit 2", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    const file = path.join(dir, "x.json");
    fs.writeFileSync(file, "{}");
    const refused = run(["summary", file, "--bogus"]);
    assert.strictEqual(refused.code, 2);
    assert.match(refused.text, /unknown flag --bogus/);
    assert.strictEqual(run(["dump", file, "--shapes"]).code, 0);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("says when find stops at its limit", async () => {
    const { run } = await load("read.mjs");
    const dir = fresh();
    for (let i = 0; i < 200; i += 1) fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, "0")}.json`), "{}");
    const full = run(["find", dir]);
    assert.strictEqual(full.code, 0);
    assert.strictEqual(full.text.split("\n").length, 200);
    assert.doesNotMatch(full.text, /stopped after/);
    fs.writeFileSync(path.join(dir, "f200.json"), "{}");
    const cut = run(["find", dir]);
    assert.strictEqual(cut.code, 0);
    const lines = cut.text.split("\n");
    assert.strictEqual(lines.length, 201);
    assert.match(lines[200], /stopped after 200 \.json files/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("CLI uses parseArgs (--help/-h, short flags, extra positionals, --shapes scope) and writes errors to stderr", () => {
    const readScript = path.join(PROBE, "read.mjs");
    const runCli = (args) => spawnSync(process.execPath, [readScript, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const dir = fresh();
    try {
      const file = path.join(dir, "plain.json");
      fs.writeFileSync(file, JSON.stringify({ a: 1 }));

      for (const flag of ["--help", "-h"]) {
        const help = runCli([flag]);
        assert.strictEqual(help.status, 0);
        assert.match(help.stdout, /read\.mjs summary/);
        assert.strictEqual(help.stderr, "");
      }

      const ok = runCli(["dump", file, "--shapes"]);
      assert.strictEqual(ok.status, 0);
      assert.deepStrictEqual(JSON.parse(ok.stdout), { a: "number" });
      assert.strictEqual(ok.stderr, "");

      for (const [args, wantCode, wantErr] of [
        [["--bogus", file], 2, /unknown flag --bogus/],
        [["-x", file], 2, /unknown flag -x/],
        [["summary", file, "extra.json"], 2, /unexpected argument extra\.json/],
        [["summary", file, "--shapes"], 2, /--shapes only applies to dump/],
        [["summary", file], 1, /no probe record/],
        [[path.join(dir, "missing.json")], 1, /cannot read/],
      ]) {
        const r = runCli(args);
        assert.strictEqual(r.status, wantCode, args.join(" "));
        assert.strictEqual(r.stdout, "", `expected empty stdout for ${args.join(" ")}`);
        assert.match(r.stderr, wantErr, args.join(" "));
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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
    assert.ok(!/\bawait\b/.test(source), "the probe must never wait before next(e)");
    assert.ok(!source.includes("startsWith('store.')"), "the probe must keep other plugins' store events");
    assert.match(source, /next\.origin/);
    assert.match(source, /import \{ createProbe \} from '\.\/recorder\.mjs'/);
    assert.match(manifest.description, /requestId/);
  });
});
