"use strict";

// What the preview says it saw. A hook that fails, a module that does not load, a pane nothing opens and a mod that
// draws nothing each used to end in "ok"; every test here holds one of them to a picture or a reason. The plugin
// sessions run a stand-in CLI that answers from a scenario; the last group runs the real one with the installed app.

const assert = require("node:assert");
const cp = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { after, describe, test } = require("node:test");
const { pathToFileURL } = require("node:url");

const scripts = path.join(__dirname, "..", "scripts", "desktop-preview");
const load = (f) => import(pathToFileURL(path.join(scripts, f)).href);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-places-test-"));
const tmp = () => fs.mkdtempSync(path.join(root, "t-"));
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const LOG = {
  threw: (mod) => `2026-12-22T10:00:00.000Z [ERROR] ${mod}: ui.render hook skipped: threw Error: boom`,
  shape: (mod) => `2026-12-22T10:00:00.000Z [ERROR] ${mod}: ui.render hook skipped: returned the wrong shape (a tree AbovePrompt refuses: "Nope" is not an element)`,
  load: (mod, dir) => `2026-12-22T10:00:00.000Z [ERROR] ${mod}: hooks module did not load: ${dir}${path.sep}hooks${path.sep}register.tsx does not parse: Unexpected end of file (line 4, column 2)`,
};
const text = (words) => ({ type: "Text", props: {}, children: [words] });
const button = (key, plugin = "m") => ({ type: "Button", props: { key, label: key }, press: { plugin, handle: 1 } });
const box = (...children) => ({ type: "Box", props: {}, children });
const hook = (component, requestId) => ({ pattern: "ui.render", matcher: { has: { component: { is: component }, ...(requestId && { requestId: { is: requestId } }) } } });
const report = (...hooks) => ({ success: true, contents: [{ modules: [{ hooks }] }] });

describe("the engine's log", () => {
  test("names a hook that threw, a tree the engine refused and a module that did not load, with paths from the mod's folder", async () => {
    const { engineFailures } = await load("places.mjs");
    const dir = path.join(root, "session", "m");
    const log = [LOG.threw("m"), LOG.shape("m"), LOG.load("m", dir)].join("\n");
    assert.deepStrictEqual(engineFailures(log, "m", dir), [
      { event: "ui.render", reason: "threw Error: boom" },
      { event: "ui.render", reason: 'returned the wrong shape (a tree AbovePrompt refuses: "Nope" is not an element)' },
      { event: "load", reason: "hooks/register.tsx does not parse: Unexpected end of file (line 4, column 2)" },
    ]);
  });

  test("leaves out other mods, the engine's second line for the same failure, and lines that are no failure", async () => {
    const { engineFailures } = await load("places.mjs");
    const log = [LOG.threw("other"), LOG.threw("m2"), "t [ERROR] hook failed: m: errorKind=Error", "t [ERROR] hooks module m@inline failed to load: x", "t [ERROR] m: ui.open: no-surface: no surface is attached", "t [DEBUG] m: ui.render hook skipped: threw Error: quoted", "m: ui.render hook skipped: no time"].join("\r\n");
    assert.deepStrictEqual(engineFailures(log, "m"), []);
    assert.deepStrictEqual(engineFailures("", "m"), []);
    assert.deepStrictEqual(engineFailures(LOG.threw("a.b").replace("a.b", "axb"), "a.b"), [], "the name is text, not a pattern");
  });

  test("gives the mod's own log lines once, a text with a line break whole, and never another mod's", async () => {
    const { modLog } = await load("places.mjs");
    const log = ["t [DEBUG] [m] $.ui.log (to debug): Theme not set: no paint", "t [DEBUG] [m] $.ui.log (to debug): Theme not set: no paint", 't [DEBUG] "[m] $.ui.log (to debug): two\\nlines, one \\"quoted\\""', "t [DEBUG] [m] $.ui.log: plain", "t [DEBUG] [m2] $.ui.log: other", "t [DEBUG] m: $.ui.log: no brackets"].join("\r\n");
    assert.deepStrictEqual(modLog(log, "m"), ["Theme not set: no paint", 'two\nlines, one "quoted"', "plain"]);
    assert.deepStrictEqual(modLog(undefined, "m"), []);
  });

  test("lists the processes the mod waits for, and not another mod's, the end of one, or one that only streams", async () => {
    const { modProcesses } = await load("places.mjs");
    const at = "2026-12-22T10:00:00.000Z [DEBUG] ";
    const log = [`${at}$.process.run (m): git with 5 args in X:\\a (b) (pid 12)`, `${at}$.process.run (m): git exited 128 in 120ms, 0 + 69 chars`, `${at}$.process.run (m): C:\\My Tools\\rg.exe with 1 arg in /a (pid 7)`, `${at}$.process.run (m2): git with 1 args in /a (pid 3)`, `${at}$.process.spawn (m): tail with 2 args in /a (pid 4)`].join("\r\n");
    assert.deepStrictEqual(modProcesses(log, "m"), [{ command: "git", pid: 12 }, { command: "C:\\My Tools\\rg.exe", pid: 7 }]);
    assert.deepStrictEqual(modProcesses(null, "m"), []);
  });

  test("the same failure is told once", async () => {
    const { uniqueFailures } = await load("places.mjs");
    const one = { event: "ui.render", reason: "threw Error: boom" };
    assert.deepStrictEqual(uniqueFailures([one, { ...one }, { event: "load", reason: "x" }]), [one, { event: "load", reason: "x" }]);
  });
});

describe("the places a mod hooks", () => {
  test("reads one component, a list, a pattern and a pane's fixed id, each place once", async () => {
    const { declaredPlaces } = await load("places.mjs");
    const list = declaredPlaces(report(
      hook("AbovePrompt"), hook("AbovePrompt"), hook("Pane", "git"), hook("Pane", "log"), hook("Pane"),
      { pattern: "ui.render", matcher: { has: { component: { anyOf: [{ is: "SessionMode" }, { is: "BesidePrompt" }] } } } },
      { pattern: "ui.render", matcher: { has: { component: { regex: "^Tool(Use|Group)$", flags: "" }, requestId: { regex: ".*", flags: "" } } } },
      { pattern: "tool.call", matcher: { has: {} } }));
    assert.deepStrictEqual(list, [
      { component: "AbovePrompt", id: null }, { component: "Pane", id: "git" }, { component: "Pane", id: "log" }, { component: "Pane", id: null },
      { component: "SessionMode", id: null }, { component: "BesidePrompt", id: null },
      { component: "ToolUse", id: null }, { component: "ToolGroup", id: null },
    ]);
  });

  test("a hook that names no component is kept as such, a mod with no drawing hook gives an empty list, and a report without modules gives null", async () => {
    const { declaredPlaces } = await load("places.mjs");
    assert.deepStrictEqual(declaredPlaces(report({ pattern: "ui.render", matcher: { has: {} } })), [{ component: null, id: null }]);
    assert.deepStrictEqual(declaredPlaces(report({ pattern: "tool.call", matcher: { has: {} } })), []);
    for (const none of [null, {}, { success: false, contents: [{ errors: [{ message: "x" }] }] }]) assert.strictEqual(declaredPlaces(none), null);
  });
});

describe("what one place holds", () => {
  const answer = (tree, extra = {}) => ({ hooked: true, drawn_by: ["m"], tree, ...extra });

  test("drawn, empty, passed and not hooked are four different things", async () => {
    const { placeState } = await load("places.mjs");
    assert.strictEqual(placeState(answer(box(text("hi"))), "m"), "drawn");
    assert.strictEqual(placeState(answer("words"), "m"), "drawn");
    for (const tree of [box(), box(text("  "), null, false), box(box(), { type: "engine", ref: 0 }), ""]) assert.strictEqual(placeState(answer(tree), "m"), "empty", JSON.stringify(tree));
    for (const tree of [{ type: "engine", ref: 1 }, null, undefined]) assert.strictEqual(placeState(answer(tree), "m"), "passed");
    assert.strictEqual(placeState(answer(box(text("hi")), { drawn_by: ["another"] }), "m"), "not hooked", "another plugin's drawing is not this mod's");
    for (const none of [null, { hooked: false, drawn_by: [] }]) assert.strictEqual(placeState(none, "m"), "not hooked");
  });

  test("a colored box, a picture and an element it does not know count as something to see", async () => {
    const { isBlank } = await load("places.mjs");
    for (const node of [{ type: "Box", props: { backgroundColor: "red" }, children: [] }, { type: "Svg", props: {} }, box({ type: "Later", props: {} })]) assert.strictEqual(isBlank(node), false, JSON.stringify(node));
  });

  test("only the mod's own buttons are named as ways to open something", async () => {
    const { controlKeys } = await load("places.mjs");
    assert.deepStrictEqual(controlKeys(box(button("a"), box(button("b")), button("x", "other"), { type: "Button", props: { label: "no key" }, press: { plugin: "m" } }), "m"), ["a", "b"]);
    assert.deepStrictEqual(controlKeys(null, "m"), []);
  });

  test("each place it did not ask for keeps its reason, and one it asked for does not come back", async () => {
    const { unseenPlaces } = await load("places.mjs");
    const looked = [{ site: "band", component: "AbovePrompt", id: null }, { site: "pane", component: "Pane", id: "git" }, { site: "theme", component: "Theme", id: null }];
    const declared = [["AbovePrompt", null], ["Pane", "git"], ["Backdrop", null], ["Pane", "log"], ["ToolGroup", null], ["StatusLine", null], ["ContextMenu", null], [null, null]].map(([component, id]) => ({ component, id }));
    const unseen = unseenPlaces(declared, looked);
    assert.deepStrictEqual(unseen.map((u) => u.component), ["Pane", "ToolGroup", "StatusLine", "ContextMenu", null]);
    assert.match(unseen[1].reason, /row of the conversation/);
    assert.match(unseen[2].reason, /only the terminal/);
    assert.match(unseen[4].reason, /names no component/);
    assert.deepStrictEqual(unseenPlaces(null, looked), []);
  });
});

describe("what the run prints and how it ends", () => {
  test("each place gets one line that says what was seen", async () => {
    const { placeLine } = await load("places.mjs");
    const line = (p) => placeLine({ id: null, ...p });
    assert.strictEqual(line({ site: "band", state: "drawn" }), "looked at band");
    assert.strictEqual(line({ site: "pane", id: "git", title: "Git", opened: true, state: "drawn" }), 'looked at pane git ("Git")');
    assert.strictEqual(line({ site: "pane", id: "git", opened: false, state: "drawn" }), "looked at pane git, as it draws before anything opens it");
    assert.strictEqual(line({ site: "band", state: "passed", failure: { event: "ui.render", reason: "threw Error: boom" } }), "FAILED band: its hook threw Error: boom. The app shows this place as if the mod were not there");
    assert.match(line({ site: "footer", state: "passed" }), /^nothing to see in footer: its hook drew nothing/);
    assert.match(line({ site: "footer", state: "empty" }), /^nothing to see in footer: the mod drew an empty tree/);
    assert.match(line({ site: "tool", state: "passed" }), /left the sample row as it was/);
    assert.match(line({ site: "band", state: "not hooked" }), /does not draw there/);
    assert.strictEqual(line({ site: "theme", state: "drawn", sets: ["colors", "backdrop"] }), "looked at theme: it sets colors, backdrop");
    assert.strictEqual(line({ site: "theme", state: "drawn", sets: ["colors", "sound"] }), "looked at theme: it sets colors; its sounds were not played, so listen to them in the app");
    assert.match(line({ site: "theme", state: "passed", sets: [] }), /^nothing to see in theme/);
  });

  test("the next steps are calls to add, each once: the button that opens a pane, a project folder, the mod's own test, a real session", async () => {
    const { nextSteps } = await load("places.mjs");
    const pane = { site: "pane", id: "git", opened: false, state: "drawn" };
    assert.deepStrictEqual(nextSteps([{ ...pane, openers: ["git-toggle"] }], [], { cwd: true }), ["to see pane git opened, press the button that opens it, if one does. A press does what the mod wired to it, and the mod drew: --press git-toggle"]);
    assert.match(nextSteps([{ ...pane, openers: ["open log", "x"] }], [], { cwd: true, test: "tests/my pane.test.tsx" })[0], /: --press "open log", --press x$/);
    assert.match(nextSteps([pane], [], { cwd: true, test: "tests/my pane.test.tsx" })[0], /--test "tests\/my pane\.test\.tsx"$/, "a name with a space stays one word");
    assert.deepStrictEqual(nextSteps([pane, { site: "footer", id: null, state: "passed" }], [], { test: "tests/a.test.tsx" }), [
      "this session ran in an empty folder; if the mod reads the project, add --cwd <project folder>",
      "footer had 3 s to draw; if the mod takes longer to load its data, add --settle 30000",
      "to see pane git opened and footer with content, draw the mod's own test: --test tests/a.test.tsx",
    ]);
    assert.deepStrictEqual(nextSteps([{ site: "band", id: null, state: "drawn" }], [], { running: ["git", "rg"] }), ["the mod still ran git and rg when this run looked, so it may draw more; add --settle 30000 to wait longer"]);
    const says = (words) => nextSteps([{ site: "band", id: null, state: "drawn", tree: box(text("main"), box(text(words))) }], [], { settleMs: 4200 });
    for (const words of ["Scanning…", "Reading the project..."]) assert.deepStrictEqual(says(words), [`band still says "${words}" after 4.2 s, so this may not be its finished drawing; if the mod is still loading there, add --settle 50000 to wait longer`]);
    for (const words of ["3 files", "feature/rename-the-set…", "Move the email option of section 0 to the new…"]) assert.deepStrictEqual(says(words), [], words);
    const blank = [{ site: "band", id: null, state: "empty" }];
    assert.match(nextSteps(blank, [], { cwd: true, settleMs: 0 })[0], /^--settle 0 took the first answer; without it, band gets 3 s/);
    assert.match(nextSteps(blank, [], { cwd: true, settleMs: 9000 })[0], /add --settle 60000$/);
    assert.match(nextSteps(blank, [], { cwd: true, settleMs: 60000 })[0], /^to see band with content/, "the longest wait has no longer one");
    assert.match(nextSteps([{ site: "band", id: null, state: "drawn", tree: text("Loading…") }], [], { settleMs: 60000 })[0], /^band still says "Loading…" after 60 s, so this may not be its finished drawing; the run waited the longest it can$/);
    assert.match(nextSteps(blank, [], { cwd: true, settleMs: 9000, waitedMs: 1200 })[0], /^band had 1\.2 s to draw/, "the time it had, not the most it could have had");
    const rows = nextSteps([], [{ component: "UserMessage", id: null }], { cwd: true });
    assert.match(rows[0], /^to see UserMessage, write a test .*--test <file>$/);
    assert.match(rows[1], /--from-jsonl <file>$/);
    assert.deepStrictEqual(nextSteps([{ site: "band", id: null, state: "passed", failure: { reason: "x" } }, { site: "band", id: null, state: "drawn" }], []), [], "a failed place needs its fix, not another run");
  });

  test("a run passes only when no hook failed and it saw something", async () => {
    const { outcome } = await load("places.mjs");
    const of = (look, seen) => { const { failed, isBlank, line } = outcome(look, { plugin: "m", ...seen }); return [failed, isBlank, line?.replace(/^.*: m /, "") ?? null]; };
    const failures = [{ event: "ui.render", reason: "threw Error: boom" }], band = [{ component: "AbovePrompt" }];
    assert.deepStrictEqual(of({ places: band, failures: [], declared: band }, { hasPicture: true }), [false, false, null]);
    assert.deepStrictEqual(of({ places: band, failures, declared: band }, { hasPicture: true }), [true, false, null], "a picture of the rest does not hide a hook that failed");
    assert.deepStrictEqual(of({ places: band, failures, declared: band }, { hasPicture: false }), [true, true, "failed before it drew anything"]);
    assert.deepStrictEqual(of({ places: band, failures: [], declared: band }, { hasPicture: false }), [true, true, "drew nothing in this session"]);
    assert.deepStrictEqual(of({ failures: [], declared: null }, { hasPicture: false }), [true, true, "drew nothing in this session"], "without the list of places it claims no more than it saw");
    assert.match(of({ failures: [], declared: [] }, { hasPicture: false })[2], /^hooks no place that draws/);
    assert.deepStrictEqual(of({ failures: [], declared: [] }, { hasPicture: false, hasText: true }), [false, true, null], "a status line is read as text");
    assert.strictEqual(of({ places: band, failures: [], declared: band }, { hasPicture: false, hasText: true })[0], true, "a status line does not stand in for a band that drew nothing");
    assert.match(of({ failures: [], declared: null }, { hasPicture: false, isRows: true })[2], /none of these rows/);
  });

  test("pictures keep the first place's name and never share one, and a sheet starts when the next row would not fit", async () => {
    const { placeFile, groupRows } = await load("places.mjs");
    const places = [{ site: "band", id: null }, { site: "pane", id: "a/b" }, { site: "pane", id: "A b" }, { site: "footer", id: null }];
    assert.deepStrictEqual(places.map((_, n) => placeFile(places, n)), ["preview", "place-pane-a-b", "place-pane-A-b-2", "place-footer"]);
    // An id that reads like the number a namesake got takes the next one, and a long id stays a name a disk accepts.
    const twins = [{ site: "band", id: null }, ...["a-b", "a_b", "a-b-2", "x".repeat(300), "x".repeat(301)].map((id) => ({ site: "pane", id }))];
    const names = twins.map((_, n) => placeFile(twins, n));
    assert.deepStrictEqual(names.slice(0, 4), ["preview", "place-pane-a-b", "place-pane-a-b-2", "place-pane-a-b-2-2"]);
    assert.strictEqual(new Set(names).size, names.length);
    assert.ok(names.every((n) => n.length < 80), names.join(" "));
    assert.deepStrictEqual(groupRows([900, 1100, 1, 5000, 10], 2000), [[0, 1], [2], [3], [4]]);
    assert.deepStrictEqual(groupRows([], 2000), []);
  });
});

/** A stand-in CLI: it answers from a scenario file, writes the scenario's log lines before the answer they belong to, and records what it was asked. */
const STUB = path.join(root, "cli.js");
fs.writeFileSync(STUB, `
const fs = require("node:fs");
const [scenarioFile, ...args] = process.argv.slice(2);
const s = JSON.parse(fs.readFileSync(scenarioFile, "utf8"));
if (args.includes("--version")) { console.log("2.1.354 (stub)"); process.exit(0); }
// Leaves a process that outlives this one and holds its output open: detached, as Windows ends the others with it.
const holdOutput = () => fs.writeFileSync(scenarioFile + ".pids", JSON.stringify([process.pid, require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: ["ignore", "inherit", "ignore"], detached: true }).pid]));
if (args[0] === "plugin" && s.validate === "NEVER") { holdOutput(); return void setInterval(() => {}, 1000); }
if (args[0] === "plugin") { process.stdout.write(typeof s.validate === "string" ? s.validate : JSON.stringify(s.validate ?? null)); process.exit(s.validateExit ?? 0); }
const log = args[args.indexOf("--debug-file") + 1];
const writeLog = (lines) => { if (!s.noLog && lines) fs.appendFileSync(log, lines.join("\\n") + "\\n"); };
const send = (o) => console.log(JSON.stringify(o));
const asked = [];
let buf = "", opened = false, busy = null, paneAsks = 0, themeAsks = 0;
process.stdin.on("end", () => fs.writeFileSync(scenarioFile + ".ended", ""));
// The process the mod waits for: it ends after \`busyAsks\` drawings, or with this stand-in.
if (s.busyAsks) busy = require("node:child_process").spawn(process.execPath, ["-e", "process.stdin.resume().on('end', () => process.exit())"], { stdio: ["pipe", "ignore", "ignore"] });
if (s.holdsOutput) holdOutput();
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.type !== "control_request") continue;
    const q = m.request, ok = (response) => send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response } });
    fs.appendFileSync(scenarioFile + ".asked", [q.subtype, q.component, q.instance_id].filter(Boolean).join(" ") + "\\n");
    if (q.subtype === "initialize") { writeLog(s.startLog); if (busy) writeLog(["t [DEBUG] $.process.run (m): git with 5 args in /a (b) (pid " + busy.pid + ")"]); for (const t of s.status ?? []) send({ type: "system", subtype: "ui_status", plugin: "m", text: t }); ok({}); }
    else if (q.subtype === "ui_panes") { const now = opened || ++paneAsks > (s.opensAt ?? Infinity) ? s.opens ?? [] : s.panes ?? []; ok({ panes: now, shown_id: now[0]?.id ?? null }); }
    else if (q.subtype === "ui_press") { opened = true; if (s.afterPress) { s.render = s.afterPress; asked.length = 0; } ok({ handled: true }); }
    else if (q.component === "Theme" && q.instance_id === "theme" && s.themes) ok({ hooked: true, rewritten: false, drawn_by: ["m"], props: s.themes[Math.min(themeAsks++, s.themes.length - 1)], tree: { type: "engine", ref: 0 } });
    else if (q.subtype === "ui_render") {
      const key = [q.component + " " + q.instance_id, q.component].find((k) => k in (s.render ?? {}));
      const n = asked.filter((k) => k === key).length; asked.push(key);
      if (key === undefined) return ok({ hooked: false, rewritten: false, drawn_by: [], props: {}, tree: { type: "engine", ref: 0 } });
      if (busy && n + 1 >= s.busyAsks) busy.kill();
      const r = s.render[key], tree = Array.isArray(r) ? r[Math.min(n, r.length - 1)] : r;
      if (tree === "FAILS") { if (n === 0) writeLog(s.renderLog); return ok({ hooked: true, rewritten: false, drawn_by: ["m"], props: {}, tree: { type: "engine", ref: 1 } }); }
      ok({ hooked: true, rewritten: false, drawn_by: ["m"], props: {}, tree });
    } else ok({});
  }
});
setInterval(() => {}, 1000);
`);

const modFolder = (name = "m") => {
  const dir = path.join(tmp(), name);
  fs.mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".claude-plugin", "plugin.json"), JSON.stringify({ name, version: "0.1.0" }));
  return dir;
};
/** Runs a plain preview session against the stand-in and returns its result and what the CLI was asked. */
const look = async (scenario, options = {}) => {
  const { fetchPlugin, readDeclared } = await load("preview.mjs");
  const file = path.join(tmp(), "scenario.json"), command = [process.execPath, STUB, file], pluginDir = modFolder();
  fs.writeFileSync(file, JSON.stringify(scenario));
  const res = await fetchPlugin({ pluginDir, command, settleMs: 0, everywhere: true, declared: readDeclared(pluginDir, { command }), ...options });
  return { ...res, asked: fs.readFileSync(`${file}.asked`, "utf8").trim().split("\n"), isEnded: fs.existsSync(`${file}.ended`) };
};
const seen = (res) => res.look.places.map((p) => [p.site, p.id, p.state]);

describe("a plain --plugin session", () => {
  test("a hook that throws is a failure of its place, though the engine answers as if the mod had passed", async () => {
    const res = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: "FAILS" }, renderLog: [LOG.threw("m")] });
    assert.deepStrictEqual(res.look.failures, [{ event: "ui.render", reason: "threw Error: boom" }]);
    assert.deepStrictEqual(seen(res), [["band", null, "passed"]]);
    assert.strictEqual(res.look.places[0].failure.reason, "threw Error: boom");
  });

  test("a hook that passes on purpose is no failure", async () => {
    const res = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: { type: "engine", ref: 1 } }, startLog: ["t [DEBUG] ready"] });
    assert.deepStrictEqual(res.look.failures, []);
    assert.strictEqual(res.look.places[0].failure, undefined);
  });

  test("a session is stopped and not told to end, so what the mod does at its end does not run", async () => {
    const res = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: box(text("fine")) } });
    assert.deepStrictEqual([seen(res), res.isEnded], [[["band", null, "drawn"]], false]);
  });

  test("a failure belongs to the place that was asked, not to the ones that draw", async () => {
    const res = await look({ validate: report(hook("AbovePrompt"), hook("SessionMode")), render: { AbovePrompt: box(text("fine")), SessionMode: "FAILS" }, renderLog: [LOG.shape("m")] });
    assert.deepStrictEqual(res.look.places.map((p) => [p.site, p.state, Boolean(p.failure)]), [["band", "drawn", false], ["footer", "passed", true]]);
    assert.strictEqual(res.site, "band");
  });

  test("a module that did not load is named, and no log at all is told apart from a clean one", async () => {
    const res = await look({ validate: { success: false, contents: [{ errors: [{ message: "x" }] }] }, validateExit: 1, startLog: ["t [ERROR] m: hooks module did not load: register boom"] });
    assert.deepStrictEqual(res.look.failures, [{ event: "load", reason: "register boom" }]);
    assert.strictEqual(res.look.declared, null);
    assert.strictEqual((await look({ noLog: true, validate: report() })).look.failures, null);
  });

  test("a pane nothing opened is drawn by its declared id with the buttons that may open it, and no button is pressed", async () => {
    const res = await look({ validate: report(hook("Pane", "git"), hook("SessionMode")), render: { "Pane git": box(text("Reading")), SessionMode: box(button("git-toggle"), button("x", "other")) } });
    assert.deepStrictEqual(seen(res), [["footer", null, "drawn"], ["pane", "git", "drawn"]]);
    assert.deepStrictEqual([res.look.places[1].opened, res.look.places[1].openers], [false, ["git-toggle"]]);
    assert.ok(!res.asked.some((a) => a.startsWith("ui_press")), res.asked.join("\n"));
  });

  test("an opened pane comes first with its title, and the places around it are still drawn", async () => {
    const { parseActions } = await load("preview.mjs");
    const res = await look({ opens: [{ id: "git", title: "Git", plugin: "m" }], validate: report(hook("Pane", "git"), hook("SessionMode")), render: { "Pane git": box(text("main")), SessionMode: box(button("git-toggle")) } }, { actions: parseActions(["--press", "git-toggle"]) });
    assert.deepStrictEqual(seen(res), [["pane", "git", "drawn"], ["footer", null, "drawn"]]);
    assert.deepStrictEqual([res.look.places[0].title, res.look.places[0].opened, res.site], ["Git", true, "pane"]);
  });

  test("the last picture waits for every place to stop changing", async () => {
    const res = await look({ validate: report(hook("AbovePrompt"), hook("SessionMode")), render: { AbovePrompt: box(text("still")), SessionMode: [box(text("loading")), box(text("loading")), box(text("done"))] } }, { settleMs: 3000 });
    assert.deepStrictEqual(res.look.places.find((p) => p.site === "footer").tree, box(text("done")));
  });

  test("a place that draws nothing at first gets the whole wait, and one that never draws ends with it", async () => {
    const passes = { type: "engine", ref: 1 }, late = [...Array(8).fill(passes), box(text("main"))];
    for (const options of [{}, { everywhere: false, site: "band" }]) {
      const res = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: late } }, { settleMs: 6000, ...options });
      assert.deepStrictEqual(seen(res), [["band", null, "drawn"]], JSON.stringify(options));
      assert.ok(res.live.settle.waitedMs >= 1500 && res.live.settle.waitedMs < 6000, JSON.stringify(res.live.settle));
    }
    const never = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: passes } }, { settleMs: 1500 });
    assert.deepStrictEqual(seen(never), [["band", null, "passed"]]);
    assert.ok(never.live.settle.waitedMs >= 1500 && never.live.settle.waitedMs < 4000, JSON.stringify(never.live.settle));
    const failed = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: "FAILS" }, renderLog: [LOG.threw("m")] }, { settleMs: 6000 });
    assert.ok(failed.live.settle.waitedMs < 3000, "a hook that failed is not waited for");
  });

  test("a loading state is not the last picture while a process the mod started still runs, and one that outlives the wait is named", async () => {
    const validate = report(hook("AbovePrompt")), scanning = box(text("Scanning"));
    const res = await look({ validate, busyAsks: 6, render: { AbovePrompt: [...Array(6).fill(scanning), box(text("3 files"))] } }, { settleMs: null });
    assert.deepStrictEqual([res.tree, res.live.settle.running], [box(text("3 files")), undefined], JSON.stringify(res.live.settle));
    const late = await look({ validate, busyAsks: 1e9, render: { AbovePrompt: scanning } }, { settleMs: 1500 });
    assert.deepStrictEqual([late.tree, late.live.settle.running], [scanning, ["git"]]);
    assert.ok(late.live.settle.waitedMs >= 1500, "it waits as long as it was told");
  });

  // Ten asks take 2.5 s or more, and with this limit a drawing that stays the same for 2 s was once the last one.
  const LATE = { settleMs: 12000 }, nothing = { type: "engine", ref: 1 };

  test("a loading state is waited for though no process runs, and so is a place a press emptied", async () => {
    const { parseActions } = await load("preview.mjs");
    const validate = report(hook("AbovePrompt"));
    const loaded = await look({ validate, render: { AbovePrompt: [...Array(10).fill(box(text("Loading…"))), box(text("3 files"))] } }, LATE);
    assert.deepStrictEqual(loaded.look.places[0].tree, box(text("3 files")), JSON.stringify(loaded.live.settle));
    const again = await look({ validate, render: { AbovePrompt: box(button("refresh")) }, afterPress: { AbovePrompt: [...Array(10).fill(nothing), box(text("4 files"))] } }, { ...LATE, actions: parseActions(["--press", "refresh"]) });
    assert.deepStrictEqual(again.look.places[0].tree, box(text("4 files")), JSON.stringify(again.live.settle));
  });

  test("the newest answer is the one told, though it draws the same: a pane the mod opens late is open", async () => {
    const res = await look({ opens: [{ id: "git", title: "Git", plugin: "m" }], opensAt: 2, validate: report(hook("Pane", "git")), render: { "Pane git": box(text("main")) } }, { settleMs: 3000, everywhere: false, site: "pane" });
    assert.deepStrictEqual([res.look.places[0].opened, res.look.places[0].title], [true, "Git"]);
  });

  test("a theme the mod sets late is waited for where the theme is all there is to see", async () => {
    const themes = [...Array(10).fill({}), { colors: { text: "#111111" }, plugin: "m" }];
    for (const [validate, options] of [[report(), { everywhere: false, site: "theme" }], [report(hook("Backdrop")), {}]]) {
      const res = await look({ validate, themes }, { ...LATE, ...options });
      assert.deepStrictEqual(seen(res), [["theme", null, "drawn"]], JSON.stringify([options, res.live.settle]));
    }
  });

  test("a hook that failed on its first ask and draws later stays in the failures", async () => {
    const res = await look({ validate: report(hook("AbovePrompt")), render: { AbovePrompt: ["FAILS", box(text("ok"))] }, renderLog: [LOG.threw("m")] }, { settleMs: 1000 });
    assert.deepStrictEqual([res.look.places[0].state, res.look.places[0].failure, res.look.failures.length], ["drawn", undefined, 1]);
  });

  test("what the mod hooks and this run cannot draw is listed, and a CLI that lists nothing is told apart from a mod that hooks nothing", async () => {
    const res = await look({ validate: report(hook("UserMessage"), hook("StatusLine"), hook("AbovePrompt")), render: { AbovePrompt: box(text("hi")) } });
    assert.deepStrictEqual(res.look.unseen.map((u) => u.component), ["UserMessage", "StatusLine"]);
    assert.strictEqual((await look({ validate: "error: unknown option '--json'", validateExit: 1 })).look.declared, null);
    assert.deepStrictEqual((await look({ validate: report({ pattern: "tool.call", matcher: { has: {} } }) })).look.declared, []);
  });

  test("--site pane without an id draws the pane the mod declares, not a name it made up", async () => {
    const res = await look({ validate: report(hook("Pane", "git")), render: { "Pane git": box(text("main")) } }, { everywhere: false, site: "pane" });
    assert.deepStrictEqual(seen(res), [["pane", "git", "drawn"]]);
    assert.strictEqual(res.look.places[0].opened, false);
  });

  test("a site the mod does not draw is not hooked, and a theme it never set is nothing to see", async () => {
    const scenario = { validate: report(hook("SessionMode")), render: { SessionMode: box(text("x")) } };
    assert.deepStrictEqual(seen(await look(scenario, { everywhere: false, site: "band" })), [["band", null, "not hooked"]]);
    assert.deepStrictEqual(seen(await look(scenario, { everywhere: false, site: "theme" })), [["theme", null, "passed"]]);
  });

  // At 100 % of CPU taskkill took up to 5.4 s and gets 3 (OBS): the CLI stayed alive, and this file never ended. Without
  // a PATH it cannot start, which leaves the run in the same place every time.
  for (const [name, scenario, call, said] of [
    ["a run", { holdsOutput: true, render: { AbovePrompt: box(text("fine")) } }, "(await fetchPlugin({ pluginDir, command, settleMs: 0, everywhere: true })).look.places.map((p) => p.site)", "band"],
    ["a check of the places a mod draws that gets no answer", { validate: "NEVER" }, "await readDeclared(pluginDir, { command, timeoutMs: 4000 })", "null"],
  ]) test(`${name} ends its CLI and then ends itself, though taskkill does not work and a process the CLI started holds its output`, { skip: process.platform !== "win32" && "only Windows stops a process with taskkill" }, () => {
    const file = path.join(tmp(), "scenario.json"), script = path.join(tmp(), "run.mjs");
    fs.writeFileSync(file, JSON.stringify(scenario));
    fs.writeFileSync(script, `
import fs from "node:fs";
import { fetchPlugin, readDeclared } from ${JSON.stringify(pathToFileURL(path.join(scripts, "preview.mjs")).href)};
process.env.PATH = "";
const pluginDir = ${JSON.stringify(modFolder())}, command = ${JSON.stringify([process.execPath, STUB, file])};
const said = ${call};
const [cli] = JSON.parse(fs.readFileSync(${JSON.stringify(`${file}.pids`)}, "utf8"));
const isAlive = () => { try { return process.kill(cli, 0); } catch { return false; } };
for (let i = 0; i < 100 && isAlive(); i++) await new Promise((ok) => setTimeout(ok, 50));
console.log(said + ", the CLI is " + (isAlive() ? "alive" : "ended"));
`);
    const run = cp.spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 120000 });
    try {
      assert.deepStrictEqual([run.error?.code, run.status, run.stdout.trim()], [undefined, 0, `${said}, the CLI is ended`], run.stderr);
    } finally {
      for (const pid of JSON.parse(fs.readFileSync(`${file}.pids`, "utf8"))) try { process.kill(pid); } catch {}
    }
  });
});

describe("pictures of several places", () => {
  const post = (port, name, headers) => new Promise((ok, no) => {
    const req = http.request({ host: "127.0.0.1", port, method: "POST", path: `/__save?name=${name}`, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => { res.resume(); res.on("end", () => ok(res.statusCode)); });
    req.on("error", no); req.end("{}");
  });
  const get = (port, p) => new Promise((ok, no) => http.get({ host: "127.0.0.1", port, path: p }, (res) => { let b = ""; res.on("data", (d) => { b += d; }); res.on("end", () => ok({ status: res.statusCode, body: b })); }).on("error", no));

  test("the server saves only what its own page posts", async () => {
    const { startServer } = await load("preview.mjs");
    const saveDir = tmp();
    const server = await startServer({ bundle: tmp(), input: { tree: null, site: "pane" }, saveDir });
    const { port } = server.address();
    try {
      for (const headers of [{ origin: "https://attacker.example" }, { origin: "null" }, { origin: `http://localhost:${port}` }, {}]) assert.strictEqual(await post(port, "evil", headers), 403, JSON.stringify(headers));
      assert.deepStrictEqual(fs.readdirSync(saveDir), []);
      assert.strictEqual(await post(port, "own", { origin: `http://127.0.0.1:${port}` }), 204);
      assert.deepStrictEqual(fs.readdirSync(saveDir), ["own.json"]);
    } finally { server.close(); }
  });

  test("each place gets its own tree with the run's theme, and only the first keeps the Shader", async () => {
    const { startServer } = await load("preview.mjs");
    const input = { site: "band", tree: box(text("a")), theme: { colors: { text: "#111111" } }, shader: { worker: "w" }, live: { plugin: "m", panes: [] }, places: [{ site: "band", id: null, tree: box(text("a")) }, { site: "pane", id: "git", tree: box(text("b")) }] };
    const saveDir = tmp();
    fs.writeFileSync(path.join(saveDir, "preview-2.html"), "the person's own page");
    const server = await startServer({ bundle: tmp(), input, saveDir, pages: new Map([["preview.html", "joined"]]) });
    const { port } = server.address();
    try {
      const first = JSON.parse((await get(port, "/__input.json")).body), second = JSON.parse((await get(port, "/__input.json?place=1")).body);
      assert.deepStrictEqual([first.site, first.tree, first.shader, first.places], ["band", box(text("a")), { worker: "w" }, undefined]);
      assert.deepStrictEqual([second.site, second.tree, second.shader, second.theme, second.live.shownPaneId], ["pane", box(text("b")), undefined, input.theme, "git"]);
      assert.strictEqual((await get(port, "/__out/preview.html")).body, "joined");
      assert.strictEqual((await get(port, "/__out/preview-2.html")).status, 404, "a page in the folder is not the preview's to serve");
    } finally { server.close(); }
  });

  test("a joined picture is as wide as its parts need, never narrower than the window and never wider than Claude reads", async () => {
    const { joinedWidth } = await load("preview.mjs");
    const dir = tmp();
    const png = (name, width) => { const b = Buffer.alloc(24); b.writeUInt32BE(width, 16); b.writeUInt32BE(100, 20); fs.writeFileSync(path.join(dir, name), b); return name; };
    const pair = (width) => [png(`l${width}.png`, width), png(`d${width}.png`, width)];
    assert.strictEqual(joinedWidth(dir, [pair(442)], 470), 900);
    assert.strictEqual(joinedWidth(dir, [pair(60), pair(816)], 1628), 1648);
    assert.strictEqual(joinedWidth(dir, [[png("thin.png", 100), png("wide.png", 700)]], 800), 1416);
    assert.strictEqual(joinedWidth(dir, [pair(60)], 1628), 1628);
    assert.strictEqual(joinedWidth(dir, [pair(1628)], 1628), 2560);
    assert.strictEqual(joinedWidth(dir, [pair(5000)], 5000), 5000);
    assert.strictEqual(joinedWidth(dir, [], 1628, { gap: 12, extra: 36 }), 1628);
  });

  test("the sheet names each place over its pictures and escapes what a mod chose", async () => {
    const { sheetPage } = await load("preview.mjs");
    const html = sheetPage([{ label: "band", files: ["preview-light.png", "preview-dark.png"] }, { label: "pane <b>", files: ["place-pane-b-light.png", "place-pane-b-dark.png"] }]);
    assert.deepStrictEqual([...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1]), ["band", "pane &lt;b&gt;"]);
    assert.strictEqual([...html.matchAll(/<img /g)].length, 4);
    assert.match(html, /window\.__cropClip = /);
  });

  test("an earlier run's pictures go before a new one, and pictures that are not this preview's stay", async () => {
    const { clearPreviewShots } = await load("preview.mjs");
    const own = tmp(), foreign = tmp();
    const saved = JSON.stringify({ mode: "light", site: "band", steps: [], diagnostics: [] });
    for (const [f, body] of [["preview-light.json", saved], ["preview-light.png", "p"], ["place-pane-git-dark.json", saved], ["place-pane-git-dark.png", "p"], ["preview.png", "p"], ["preview-2.png", "p"], ["preview-light-1.png", "p"], ["frame-0003-light.json", saved], ["frame-0003-light.png", "p"], ["frames.json", JSON.stringify({ reducedMotion: false, frames: [] })], ["video-light.mp4", "v"], ["place-mine.png", "keep"], ["notes.txt", "keep"], ["tree-0000-light.png", "keep"]]) fs.writeFileSync(path.join(own, f), body);
    clearPreviewShots(own);
    assert.deepStrictEqual(fs.readdirSync(own).sort(), ["notes.txt", "place-mine.png", "tree-0000-light.png"]);
    for (const f of ["preview.png", "preview-2.png", "preview-light.png"]) fs.writeFileSync(path.join(foreign, f), "keep");
    fs.writeFileSync(path.join(foreign, "preview-light.json"), '{"mine":true}');
    clearPreviewShots(foreign);
    assert.strictEqual(fs.readdirSync(foreign).length, 4);
    clearPreviewShots(path.join(foreign, "none"));
    // Beside a plain picture of this preview, a video and a frames.json are the person's own: that run drew no frames.
    const plain = tmp();
    for (const [f, body] of [["preview-light.json", saved], ["preview-light.png", "p"], ["video-dark.mp4", "mine"], ["frames.json", '{"frames":"mine"}']]) fs.writeFileSync(path.join(plain, f), body);
    clearPreviewShots(plain);
    assert.deepStrictEqual(fs.readdirSync(plain).sort(), ["frames.json", "video-dark.mp4"]);
    for (const body of ["null", "42", '"mine"', "[]"]) {
      fs.writeFileSync(path.join(plain, "frames.json"), body);
      clearPreviewShots(plain);
      assert.strictEqual(fs.readFileSync(path.join(plain, "frames.json"), "utf8"), body);
    }
  });

  test("the first test file of a mod is found outside node_modules, and a mod without one gives null", async () => {
    const { firstTest } = await load("preview.mjs");
    const dir = modFolder();
    assert.strictEqual(firstTest(dir), null);
    for (const f of ["node_modules/x/a.test.ts", "tests/pane.test.tsx", "tests/zz.test.ts"]) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), ""); }
    assert.match(firstTest(dir), /\/tests\/pane\.test\.tsx$/);
  });
});

describe("a tree file", () => {
  test("one that holds no tree is refused, instead of a picture of the preview's own sample", async () => {
    const { readInput } = await load("preview.mjs");
    const of = (body) => { const f = path.join(tmp(), "tree.json"); fs.writeFileSync(f, JSON.stringify(body)); return () => readInput({ tree: f, site: "band" }); };
    for (const body of [{}, null, { tree: null }, { tree: {} }, { children: [] }]) assert.throws(of(body), /holds no tree; it takes a node such as/, JSON.stringify(body));
    for (const body of [box(text("hi")), { tree: box(text("hi")) }]) assert.strictEqual(of(body)().tree.type, "Box");
  });

  test("a timeline file that holds none is refused, and so is one for a place the preview does not draw", async () => {
    const { readInput } = await load("preview.mjs");
    const of = (body, more) => { const f = path.join(tmp(), "timeline.json"); fs.writeFileSync(f, JSON.stringify(body)); return () => readInput({ timeline: f, ...more }); };
    const frames = [{ t: 0, tree: box(text("hi")) }];
    for (const body of [null, false, 0, "frames", [frames]]) assert.throws(of(body), /holds no timeline; it takes \{ "frames":/, JSON.stringify(body));
    assert.throws(of({ tree: false, frames: [{ t: 0 }] }), /timeline: tree holds no tree/);
    assert.throws(of({ site: "beside", frames }), /take no site beside/);
    assert.throws(() => readInput({ site: "beside", times: "0,500" }), /take no site beside/);
    assert.strictEqual(of({ site: "band", frames })().frames.length, 1);
    // A frame that says it draws nothing is told apart from one that names no tree at all.
    assert.deepStrictEqual(of({ frames: [{ t: 0 }, { t: 1, tree: null }, { t: 2 }, { t: 3, tree: box(text("hi")) }] })().frames.map((f) => f.blank ?? false), [false, true, true, false]);
  });
});

describe("the prepared copy of the app", () => {
  const isWhole = (dir) => fs.existsSync(path.join(dir, "index.html"));

  test("an extraction that stops halfway leaves nothing behind, and half a copy is replaced", async () => {
    const { extractWhole } = await load("asar.mjs");
    const cache = tmp(), dir = path.join(cache, "bundle");
    assert.throws(() => extractWhole("a.asar", dir, isWhole, (_, out) => { fs.writeFileSync(path.join(out, "a.js"), "1"); throw new Error("disk full"); }), /disk full/);
    assert.deepStrictEqual(fs.readdirSync(cache), []);
    assert.throws(() => extractWhole("a.asar", dir, isWhole, (_, out) => fs.writeFileSync(path.join(out, "a.js"), "1")), /does not hold the files/);
    assert.deepStrictEqual(fs.readdirSync(cache), []);
    fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, "half.js"), "1");
    extractWhole("a.asar", dir, isWhole, (_, out) => fs.writeFileSync(path.join(out, "index.html"), "ok"));
    assert.deepStrictEqual([fs.readdirSync(cache), fs.readdirSync(dir)], [["bundle"], ["index.html"]]);
  });

  test("runs that start together all end with one whole copy", async () => {
    const cache = tmp(), dir = path.join(cache, "bundle"), gate = path.join(cache, "go");
    const script = path.join(tmp(), "race.mjs");
    fs.writeFileSync(script, `
import fs from "node:fs"; import path from "node:path"
import { extractWhole, writeWhole } from ${JSON.stringify(pathToFileURL(path.join(scripts, "asar.mjs")).href)}
const [dir, gate] = process.argv.slice(2)
fs.writeFileSync(gate + "-" + process.pid, "")
while (!fs.existsSync(gate)) await new Promise((r) => setTimeout(r, 1))
const isWhole = (d) => fs.existsSync(path.join(d, "index.html"))
if (!isWhole(dir)) extractWhole("x", dir, isWhole, (_, out) => { for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(out, i + ".js"), "x".repeat(2000)); fs.writeFileSync(path.join(out, "index.html"), "ok") })
const bad = Array.from({ length: 60 }, (_, i) => fs.readFileSync(path.join(dir, i + ".js"), "utf8").length).filter((n) => n !== 2000)
const body = String(process.pid % 10).repeat(200000), torn = []
for (let i = 0; i < 25; i++) { writeWhole(path.join(dir, "names.json"), body); const now = fs.readFileSync(path.join(dir, "names.json"), "utf8"); if (now.length !== 200000 || new Set(now).size !== 1) torn.push(now.length) }
console.log(JSON.stringify({ bad: bad.length, torn: torn.length }))
`);
    const runs = Array.from({ length: 4 }, () => new Promise((ok) => {
      const p = cp.spawn(process.execPath, [script, dir, gate], { stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "";
      p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
      p.on("close", (code) => ok({ code, out: out.trim(), err: err.slice(0, 400) }));
    }));
    while (fs.readdirSync(cache).filter((f) => f.startsWith("go-")).length < 4) await new Promise((r) => setTimeout(r, 5));
    fs.writeFileSync(gate, "");
    for (const r of await Promise.all(runs)) assert.deepStrictEqual(r, { code: 0, out: '{"bad":0,"torn":0}', err: "" });
    assert.deepStrictEqual([fs.readdirSync(cache).filter((f) => !f.startsWith("go")), fs.readdirSync(dir).length], [["bundle"], 62]);
  });
});

/** The pixels of a PNG the browser saved (8 bits each, RGB or RGBA): a Buffer for each row, with `size` bytes a pixel. */
function pixels(file) {
  const buf = fs.readFileSync(file), packed = [];
  let width, height, size;
  for (let at = 8; at < buf.length;) {
    const length = buf.readUInt32BE(at), type = buf.toString("latin1", at + 4, at + 8), data = buf.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") [width, height, size] = [data.readUInt32BE(0), data.readUInt32BE(4), data[9] === 6 ? 4 : 3];
    if (type === "IDAT") packed.push(data);
    at += length + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(packed)), row = width * size, rows = [];
  let above = Buffer.alloc(row);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)], line = Buffer.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let i = 0; filter && i < row; i++) {
      const a = i < size ? 0 : line[i - size], b = above[i], c = i < size ? 0 : above[i - size];
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      line[i] += filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    rows.push(above = line);
  }
  return { size, rows };
}

/** How many pixels of a PNG have exactly this color, and the last row with one. */
function countColor(file, want) {
  const { size, rows } = pixels(file);
  let n = 0, last = -1;
  rows.forEach((row, y) => { for (let i = 0; i < row.length; i += size) if (want.every((v, k) => row[i + k] === v)) [n, last] = [n + 1, y]; });
  return { n, last, height: rows.length };
}

/** A PNG of one color in base64, with no chunk but the header, the pixels and the end, as Claude Code writes it. */
function png(width, height, color) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13), row = Buffer.concat([Buffer.alloc(1), Buffer.alloc(width * 3, Buffer.from(color))]);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(height).fill(row)))), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

describe("the real app", () => {
  const REGISTER = (body) => `import type { Register } from 'claude-code'\nexport const register: Register = (on) => {\n${body}\n}\n`;
  const realMod = (name, source) => {
    const dir = modFolder(name);
    fs.mkdirSync(path.join(dir, "hooks"));
    fs.writeFileSync(path.join(dir, "hooks", "hooks.json"), '{ "modules": ["./register.tsx"] }');
    fs.writeFileSync(path.join(dir, "hooks", "register.tsx"), source);
    return dir;
  };
  const missing = async () => {
    const { findBrowser } = await load("capture.mjs");
    const { findAsar } = await load("preview.mjs");
    try { findBrowser(); } catch { return "no Edge, Chrome or Chromium here"; }
    try { findAsar(); } catch { return "no Claude Desktop install here"; }
    return cp.spawnSync("claude", ["--version"], { stdio: "ignore", shell: process.platform === "win32" }).status === 0 ? null : "no claude CLI on the PATH";
  };
  const run = (args) => new Promise((ok) => cp.execFile(process.execPath, [path.join(scripts, "preview.mjs"), ...args], { encoding: "utf8", timeout: 120000 }, (error, stdout, stderr) => ok({ code: error ? error.code : 0, stdout, stderr })));

  test("a mod whose hook throws and one that does not load fail with the reason and leave no picture", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const threw = realMod("threw", REGISTER("  on('ui.render', { component: 'AbovePrompt' }, async () => { throw new Error('boom') })"));
    const broken = realMod("unloaded", REGISTER("  on('ui.render', { component: 'AbovePrompt' }, async ($, e) => { const { Box = $.ui.resolve(e)"));
    const out = tmp();
    const [a, b] = await Promise.all([run(["--plugin", threw, "--crop", "--shots", path.join(out, "a")]), run(["--plugin", broken, "--json", "--shots", path.join(out, "b")])]);
    assert.strictEqual(a.code, 1, a.stdout + a.stderr);
    assert.match(a.stdout, /^FAILED band: its hook threw Error: boom\./m, a.stdout + a.stderr);
    assert.match(a.stdout, /^NOTHING TO LOOK AT, so no picture was saved: threw failed before it drew anything$/m);
    const json = JSON.parse(b.stdout);
    assert.deepStrictEqual([b.code, json.ok, json.shots, json.failures.map((f) => f.event)], [1, false, [], ["load"]]);
    assert.match(json.failures[0].reason, /^hooks\/register\.tsx does not parse/);
    for (const d of ["a", "b"]) assert.ok(!fs.existsSync(path.join(out, d)), "no picture folder for a mod that drew nothing");
  });

  test("a mod with a footer button and a pane nobody opened shows both in one picture and names the button", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const dir = realMod("notes", REGISTER(`  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => { const { Box, Button } = $.ui.resolve(e); return <Box flexDirection="row" gap={1}>{await next(e)}<Button key="notes-toggle" plain onPress={() => $.ui.open({ id: 'notes', title: 'Notes' })}>Notes</Button></Box> })
  on('ui.render', { component: 'Pane', requestId: 'notes' }, async ($, e) => { const { Text } = $.ui.resolve(e); return <Text>First note</Text> })`));
    const out = path.join(tmp(), "shots");
    const r = await run(["--plugin", dir, "--crop", "--shots", out]);
    assert.strictEqual(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^looked at footer$/m);
    assert.match(r.stdout, /^looked at pane notes, as it draws before anything opens it$/m);
    assert.match(r.stdout, /^next: to see pane notes opened, press the button that opens it, if one does\. .*, and the mod drew: --press notes-toggle$/m);
    assert.match(r.stdout, /preview\.png\tok\t[0-9a-f]{64}\t\(light \| dark: footer, pane notes\)$/m);
    assert.deepStrictEqual(fs.readdirSync(out).filter((f) => f.endsWith(".png")).sort(), ["place-pane-notes-dark.png", "place-pane-notes-light.png", "preview-dark.png", "preview-light.png", "preview.png"]);
    const { texts } = JSON.parse(fs.readFileSync(path.join(out, "place-pane-notes-light.json"), "utf8"));
    assert.deepStrictEqual(texts.map((x) => x.text), ["First note"]);
  });

  test("a band that waits for a slow process is drawn with its result, not with its loading words", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const waitsFor = (ms) => realMod("slow", REGISTER(`  const words = atom({ plugin: 'slow', key: 'words' } as const, 'Scanning')
  on('session.start', async ($, e, next) => { void $.process.run(['node', '-e', 'setTimeout(() => {}, ${ms})']).then(() => update($, words, () => '3 files')); return next(e) })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e) => { const { Text } = $.ui.resolve(e); return <Text>{await read($, words)}</Text> })`).replace("import type", "import { atom, read, update } from 'claude-code'\nimport type"));
    const drawn = async (ms, settle) => {
      const out = path.join(tmp(), "shots"), r = await run(["--plugin", waitsFor(ms), "--modes", "light", "--shots", out, "--settle", settle]);
      assert.strictEqual(r.code, 0, r.stdout + r.stderr);
      return [JSON.parse(fs.readFileSync(path.join(out, "preview-light.json"), "utf8")).texts.map((x) => x.text), r.stdout];
    };
    assert.deepStrictEqual((await drawn(1800, "20000"))[0], ["3 files"]);
    const [words, printed] = await drawn(90000, "600");
    assert.deepStrictEqual(words, ["Scanning"]);
    assert.match(printed, /^next: the mod still ran node(\.exe)? when this run looked, so it may draw more; add --settle 10000 to wait longer$/m);
  });

  test("a tree or an element Desktop refuses is not a pass, and the same tree without it is", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const draw = (tree) => {
      const file = path.join(tmp(), "tree.json");
      fs.writeFileSync(file, JSON.stringify(tree));
      return run(["--tree", file, "--site", "band", "--modes", "light", "--shots", path.join(tmp(), "shots")]);
    };
    const [refused, dropped, fine] = await Promise.all([draw({ type: "Box", children: "text" }), draw(box(text("hi"), { type: "Nope", props: {}, children: [] })), draw(box(text("hi")))]);
    assert.strictEqual(refused.code, 1, refused.stdout + refused.stderr);
    assert.match(refused.stdout, /^diagnostics light: WIRE_TREE_REFUSED/m);
    assert.strictEqual(dropped.code, 1, dropped.stdout + dropped.stderr);
    assert.match(dropped.stdout, /^diagnostics light: WIRE_NODE_DEGRADED \(Desktop does not draw Nope/m);
    assert.strictEqual(fine.code, 0, fine.stdout + fine.stderr);
  });

  test("frames are judged like a picture: a tree Desktop refuses fails, and a timeline over a mod shows what the mod drew", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const file = (name, body) => { const f = path.join(tmp(), name); fs.writeFileSync(f, JSON.stringify(body)); return f; };
    const refusedTree = file("tree.json", { type: "Box", children: "text" }), times = file("times.json", { site: "band", frames: [{ t: 0 }, { t: 500 }] });
    const dir = realMod("clock", REGISTER("  on('ui.render', { component: 'AbovePrompt' }, async ($, e) => { const { Text } = $.ui.resolve(e); return <Text>tick</Text> })"));
    const out = path.join(tmp(), "shots");
    const [refused, live, still] = await Promise.all([
      run(["--tree", refusedTree, "--site", "band", "--times", "0,500", "--modes", "light", "--shots", path.join(tmp(), "shots")]),
      run(["--plugin", dir, "--timeline", times, "--modes", "light", "--shots", out]),
      run(["--plugin", dir, "--frames", "0,30", "--modes", "light", "--shots", path.join(tmp(), "shots")]),
    ]);
    assert.strictEqual(refused.code, 1, refused.stdout + refused.stderr);
    assert.match(refused.stdout, /^diagnostics light: WIRE_TREE_REFUSED .* in 2 of 2 frames, first frame-0000-light$/m);
    assert.strictEqual(live.code, 0, live.stdout + live.stderr);
    assert.match(live.stdout, /^diagnostics light: none in 2 frames$/m);
    for (const f of ["frame-0000-light.json", "frame-0001-light.json"]) assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(out, f), "utf8")).texts.map((x) => x.text), ["tick"], f);
    assert.strictEqual(still.code, 1, still.stdout + still.stderr);
    assert.match(still.stdout + still.stderr, /^FAILED --frames: clock draws no Shader behind the chat in this session, so there is nothing to play$/m);
  });

  test("a frame of an animation shows each Svg as the app does, which draws it as an image, and asks no server for what it names", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    let asked = 0;
    const server = http.createServer((q, r) => { asked++; r.writeHead(200, { "content-type": "image/png" }).end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC", "base64")); });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const rect = (x, fill, more = "") => `<rect x="${x}" width="40" height="20" fill="${fill}" ${more}/>`;
      const image = (href, x) => `<image href="${href}" x="${x}" width="20" height="20" preserveAspectRatio="none"/>`;
      const blue = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC";
      const html = (tag, more = "") => `<foreignObject width="40" height="20"><${tag} xmlns="http://www.w3.org/1999/xhtml" style="display:block;width:40px;height:20px;border:0;background:#ff8800" ${more}/></foreignObject>`;
      const svg = (body, attrs = 'viewBox="0 0 120 20"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
      const twoColors = 'style="fill:light-dark(#00ff00,#ff00ff)"';
      // Each is drawn bigger than it is written, and every edge falls on a whole pixel, so nothing is smoothed.
      const sources = {
        "a picture on a server, and one in the source": svg(rect(0, "#ffff00") + image(`http://127.0.0.1:${server.address().port}/red.png`, 40) + image(blue, 80)),
        "a size and no viewBox": svg(rect(0, "#ffff00"), 'width="60" height="20"'),
        "a width in percent and no viewBox": svg(rect(0, "#ffff00"), 'width="100%" height="20"'),
        "a size in its style": svg(rect(0, "#ffff00"), 'viewBox="0 0 120 20" style="width:60px;height:10px"'),
        "a border and space around it": svg(rect(0, "#ffff00"), 'viewBox="0 0 120 20" style="border:4px solid #00ff00;padding:4px;box-sizing:border-box"'),
        "a style sheet that names the root and everything": svg(`<style>:root>rect{fill:#00ff00}*{opacity:.5}</style>${rect(0, "#ffff00")}`),
        "a tag that closes itself": svg(html("div") + rect(80, "#0000ff")),
        "names with a prefix": '<s:svg xmlns:s="http://www.w3.org/2000/svg" viewBox="0 0 120 20"><s:rect width="40" height="20" fill="currentColor"/></s:svg>',
        "no xmlns, so the app shows a broken image": `<svg viewBox="0 0 120 20">${rect(0, "#ffff00")}</svg>`,
        "a page inside it": svg(html("iframe", 'srcdoc="&lt;body style=&quot;background:red&quot;&gt;"') + rect(80, "#0000ff")),
        "colors that follow the mode": svg(`<style>@media (prefers-color-scheme:dark){.a{fill:#ff0000}}</style>${rect(0, "#ffff00", 'class="a"')}${rect(40, "currentColor")}${rect(80, "none", twoColors)}`),
        "a color scheme of its own": svg(rect(0, "none", twoColors), 'viewBox="0 0 120 20" style="color-scheme:light dark"'),
        "a color scheme of its own, in a style sheet": svg(`<style>:root{color-scheme:light dark}</style>${rect(0, "none", twoColors)}`),
        "a move that a style sheet on the root makes": svg(`<style>:root>rect{animation:m 1s linear forwards}@keyframes m{to{transform:translateX(80px)}}</style>${rect(0, "#ffff00")}`),
        "where that move is at half its time": svg(rect(40, "#ffff00")),
      };
      const out = tmp(), tree = path.join(out, "tree.json");
      fs.writeFileSync(tree, JSON.stringify({ ...box(...Object.entries(sources).map(([alt, source]) => ({ type: "Svg", props: { source, alt, width: 240, height: 40 } }))), props: { flexDirection: "column" } }));
      const draws = await Promise.all([["still", []], ["frame", ["--times", "0,500"]]].map(([name, more]) => run(["--tree", tree, "--site", "pane", "--size", "500x700", "--shots", path.join(out, name), ...more])));
      for (const r of draws) assert.strictEqual(r.code, 1, r.stdout + r.stderr);
      for (const mode of ["light", "dark"]) {
        const [still, first, later] = ["still/preview", "frame/frame-0000", "frame/frame-0001"].map((f) => pixels(path.join(out, `${f}-${mode}.png`)));
        const { svgs, diagnostics } = JSON.parse(fs.readFileSync(path.join(out, `still/preview-${mode}.json`), "utf8"));
        assert.deepStrictEqual(diagnostics.map((d) => [d.code, d.pictures?.map((p) => p.alt)]), [["PICTURE_NOT_DRAWN", ["no xmlns, so the app shows a broken image"]]]);
        const part = ({ rows, size }, { x, y, w, h }) => rows.slice(y, y + h).map((row) => row.toString("hex", x * size, (x + w) * size)).join("\n");
        const isPlain = (hex) => new Set(hex.match(new RegExp(`.{${still.size * 2}}`, "g"))).size < 2;
        assert.deepStrictEqual(svgs.map((s) => [s.alt, s.tag, s.w, s.h]), Object.keys(sources).map((alt) => [alt, "img", 240, 40]));
        assert.deepStrictEqual(svgs.filter((s) => isPlain(part(still, s))).map((s) => s.alt), [], `${mode}: something is drawn`);
        const [moving, there] = svgs.slice(-2); // the first of them moves in the still picture too, on a clock of its own
        assert.deepStrictEqual(svgs.filter((s) => s !== moving && part(still, s) !== part(first, s)).map((s) => s.alt), [], `${mode}: the frame shows what the image shows`);
        assert.strictEqual(part(later, moving), part(later, there), `${mode}: it moves`);
      }
      assert.strictEqual(asked, 0);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  /** Draws a theme whose Backdrop is `tree`. */
  const drawScene = (tree, ...more) => {
    const dir = tmp(), file = path.join(dir, "theme.json"), out = path.join(dir, "shots");
    fs.writeFileSync(file, JSON.stringify({ backdrop: { scene: "toy" }, backdropTree: tree }));
    return run(["--site", "theme", "--theme", file, "--shots", out, ...more]).then((r) => ({ ...r, out }));
  };
  const scene = (body, head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">') => ({ type: "Svg", props: { source: `${head}${body}</svg>`, alt: "scene" } });

  test("a theme's scene is drawn at the moment asked for, as Desktop plays it, and rests with reduced motion", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    // Without a viewBox Desktop draws it unscaled at the top left. Both bars move 300 px in a second. The word names no
    // letters and no color, so it takes the app's.
    const bar = (y, more) => `<rect x="20" y="${y}" width="60" height="50" ${more}`;
    const tree = scene(`<style>@keyframes go{to{transform:translateX(300px)}}.a{animation:go 1s linear forwards;fill:light-dark(#cc0000,#0000cc)}</style><rect width="400" height="600" fill="#ffcc00"/><text x="20" y="590" font-size="36" fill="currentColor">Words</text>${bar(400, 'class="a"/>')}${bar(500, 'fill="#00aa00"><animate attributeName="x" from="20" to="320" dur="1s" fill="freeze"/></rect>')}`, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600">');
    const [plays, rests] = await Promise.all([[], ["--reduced-motion"]].map((more) => drawScene(tree, "--size", "800x700", "--times", "0,500", ...more)));
    for (const r of [plays, rests]) {
      assert.strictEqual(r.code, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /^diagnostics light: none in 2 frames\ndiagnostics dark: none in 2 frames$/m);
    }
    const runs = (file, y) => {
      const { rows, size } = pixels(file), out = [];
      for (let x = 0; x < 400; x++) { const c = rows[y].toString("hex", x * size, x * size + 3); if (out.at(-1)?.[0] === c) out.at(-1)[1]++; else out.push([c, 1]); }
      return out;
    };
    for (const [mode, first] of [["light", "cc0000"], ["dark", "0000cc"]]) {
      for (const [r, frame, x] of [[plays, "0000", 20], [plays, "0001", 170], [rests, "0000", 20], [rests, "0001", 20]]) {
        const file = path.join(r.out, `frame-${frame}-${mode}.png`);
        assert.deepStrictEqual([runs(file, 425), runs(file, 525)], [first, "00aa00"].map((c) => [["ffcc00", x], [c, 60], ["ffcc00", 340 - x]]), file);
      }
      const words = [plays, rests].map((r) => { const { rows, size } = pixels(path.join(r.out, `frame-0001-${mode}.png`)); return rows.slice(555, 599).map((row) => row.toString("hex", 0, 400 * size)).join("\n"); });
      assert.match(words[1], /^(ffcc00)+(?!ffcc00)\w/m, `${mode}: the still copy has the word`);
      assert.ok(words[0] === words[1], `${mode}: the word has the letters and the color of the still copy`);
    }
  });

  test("a scene that Desktop never moves, or leaves out, says which part of it is why", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const go = "@keyframes go{to{transform:translateX(90px)}}circle{animation:go 1s linear infinite}";
    const body = `<style>${go}</style><circle cx="200" cy="150" r="100" fill="#cc0000"/>`, held = "SCENE_HELD_STILL (Desktop draws this scene but never moves it: its player ";
    const still = '<circle cx="200" cy="150" r="100" fill="#cc0000"/>', [long, longToo] = [still, body].map((b) => scene(b + "<g/>".repeat(20000))), many = scene(body + '<mask id="a-b"/>'.repeat(257));
    const out = ({ props }, why, does = "leaves out the Backdrop Svg") => `BACKDROP_SCENE_REFUSED (Desktop ${does} (${props.source.length} chars). ${why})`;
    const tooLong = "It takes one whole <svg>, of at most 131,072 chars once Desktop has spelled out every tag and color", plays = "draws the Backdrop Svg only while it moves, and leaves it out with reduced motion";
    const cases = [
      [scene(`${body}<foreignObject width="9" height="9"/>`), 0, `${held}does not take <foreignObject>)`],
      [scene(`${body}<use href="https://example.com/a.svg#b"/>`), 0, `${held}does not take href="https://example.com/a.svg#b" on <use>)`],
      [scene(`<style>circle{fill:#cc0000}/* a glow(soft) */${go}</style>${body}`), 0, `${held}does not take this in its <style>: /* a glow(soft) */@keyframes go{)`],
      [scene(body.replace('"200"', "200")), 0, `${held}takes well-formed XML alone)`],
      [scene(body, '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">'), 0, `${held}takes nothing beside the <svg>, such as a doctype)`],
      [box(scene(body), text("hi")), 0, `${held}takes a tree of one Svg alone)`],
      [long, 1, out(long, tooLong)],
      [longToo, 1, out(longToo, tooLong, plays)],
      [box(many), 1, out(many, "backdrop scene: an Svg is past a limit (paints 257 > 256), so it is left out or held still. Simplify the Svg.")],
      [scene(body), 0, "none"],
      [box(scene(`<desc>Sky animation: none</desc>${still}`)), 0, "none"],
      [longToo, 1, `${out(longToo, tooLong, plays)} in 1 of 1 frames, first frame-0000-light`, "--times", "0"],
      [scene(still), 0, "none in 1 frames", "--times", "0"],
    ];
    for (let i = 0; i < cases.length; i += 3) {
      const some = cases.slice(i, i + 3);
      for (const [k, r] of (await Promise.all(some.map(([tree, , , ...more]) => drawScene(tree, "--modes", "light", "--size", "800x600", ...more)))).entries()) {
        const [, code, said, ...more] = some[k], { rows, size } = pixels(path.join(r.out, more.length ? "frame-0000-light.png" : "preview-light.png"));
        assert.deepStrictEqual([/^diagnostics light: (.*)$/m.exec(r.stdout)?.[1], r.code], [said, code], r.stdout + r.stderr);
        const isThere = code === 0 || more.length > 0;
        assert.strictEqual(rows[450].toString("hex", 400 * size, 400 * size + 3) === "cc0000", isThere, `${said}: the scene is ${isThere ? "" : "not "}in the picture`);
      }
    }
  });

  test("a scene near a limit says so before Desktop leaves it out", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const still = '<circle cx="200" cy="150" r="100" fill="#cc0000"/>', masks = (n) => '<mask id="a-b"/>'.repeat(n);
    // Desktop writes <g/> as <g></g>, 7 characters for the 4 sent, and a space as it is.
    const long = (tags, spaces) => scene(still + "<g/>".repeat(tags) + " ".repeat(spaces));
    const near = (what) => `SCENE_NEAR_LIMIT (Desktop still draws this scene, and leaves it out past a limit it is near: ${what})`;
    const chars = (n, sent) => `${n} of 131,072 chars once Desktop has written it out again (the mod sent ${sent})`, pieces = (n) => `${n} of 256 patterns, masks, clip paths and markers`;
    const cases = [
      [long(15897, 6), 0, /^none$/],
      [long(15898, 0), 0, near(chars("111,412", "63,710"))],
      [long(18706, 4), 0, near(chars("131,072", "74,946"))],
      [long(18706, 5), 1, /^BACKDROP_SCENE_REFUSED [^;]*$/],
      [scene(still + masks(217)), 0, /^none$/],
      [scene(still + ["pattern", "mask", "clipPath", "marker"].map((tag) => `<${tag}/>`).join("") + masks(214)), 0, near(pieces(218))],
      [scene(still + masks(256)), 0, near(pieces(256))],
      [box(...[1, 2].map(() => scene(still + masks(128)))), 0, /^none$/], // each Svg has the limit to itself
      [box(scene(still + " ".repeat(80000)), long(15898, 0)), 0, near(chars("111,412", "63,710"))], // the first is sent longer, and stays shorter
      [scene(still + masks(218)), 0, `${near(pieces(218))} in 1 of 1 frames, first frame-0000-light`, "--times", "0"],
    ];
    for (let i = 0; i < cases.length; i += 3) {
      const some = cases.slice(i, i + 3);
      for (const [k, r] of (await Promise.all(some.map(([tree, , , ...more]) => drawScene(tree, "--modes", "light", "--size", "800x600", ...more)))).entries()) {
        const [, code, said] = some[k], line = /^diagnostics light: (.*)$/m.exec(r.stdout)?.[1] ?? "";
        if (said instanceof RegExp) assert.match(line, said, r.stdout + r.stderr);
        else assert.strictEqual(line, said, r.stdout + r.stderr);
        assert.strictEqual(r.code, code, r.stdout + r.stderr);
      }
    }
  });

  test("a window too short for the band says how much is above the picture, and the size it names shows it all", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const tree = path.join(tmp(), "tree.json"), draw = (size) => run(["--tree", tree, "--site", "band", "--modes", "light", "--size", size, "--shots", path.join(tmp(), "shots")]);
    fs.writeFileSync(tree, JSON.stringify(box(text("hi"))));
    const cut = await draw("800x100");
    assert.strictEqual(cut.code, 1, cut.stdout + cut.stderr);
    const named = /CUT_AT_TOP \(this window is too short for this place: 44 px of it are above the picture; --size (800x168) makes room\)/.exec(cut.stdout);
    assert.ok(named, cut.stdout);
    const whole = await draw(named[1]);
    assert.strictEqual(whole.code, 0, whole.stdout + whole.stderr);
    assert.match(whole.stdout, /^diagnostics light: none$/m);
  });

  test("a frame that draws nothing is an empty picture, never the preview's own sample", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const out = path.join(tmp(), "shots"), timeline = path.join(tmp(), "timeline.json");
    fs.writeFileSync(timeline, JSON.stringify({ site: "band", frames: [{ t: 0, tree: null }, { t: 500, tree: box(text("hi")) }, { t: 900, tree: null }] }));
    const r = await run(["--timeline", timeline, "--modes", "light", "--shots", out]);
    assert.strictEqual(r.code, 0, r.stdout + r.stderr);
    assert.deepStrictEqual([0, 1, 2].map((n) => JSON.parse(fs.readFileSync(path.join(out, `frame-000${n}-light.json`), "utf8")).texts.map((x) => x.text)), [[], ["hi"], []]);
    assert.doesNotMatch(r.stdout + r.stderr, /own sample/);
  });

  test("a side panel that runs past the window's end is told, with the window that shows it", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const tree = path.join(tmp(), "tree.json"), draw = (size) => run(["--tree", tree, "--site", "rail", "--modes", "light", "--size", size, "--shots", path.join(tmp(), "shots")]);
    fs.writeFileSync(tree, JSON.stringify({ type: "Box", props: { flexDirection: "column" }, children: Array.from({ length: 8 }, (_, n) => text(`line ${n}`)) }));
    const cut = await draw("800x100"), named = /MORE_BELOW \(\d+ px of this drawing are below .*; --size (800x\d+) shows it all\)/.exec(cut.stdout);
    assert.ok(named, cut.stdout + cut.stderr);
    assert.match((await draw(named[1])).stdout, /^diagnostics light: none$/m);
  });

  test("light and dark are joined at their own size, however narrow the window", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const { pngSize } = await load("preview.mjs");
    const dir = realMod("narrow", REGISTER("  on('ui.render', { component: 'AbovePrompt' }, async ($, e) => { const { Text } = $.ui.resolve(e); return <Text>Build passed on main</Text> })"));
    const out = path.join(tmp(), "shots");
    const r = await run(["--plugin", dir, "--site", "band", "--size", "470x600", "--crop", "--shots", out]);
    assert.strictEqual(r.code, 0, r.stdout + r.stderr);
    const [light, dark, both] = ["preview-light.png", "preview-dark.png", "preview.png"].map((f) => pngSize(path.join(out, f)));
    assert.deepStrictEqual(both, { width: light.width + 16 + dark.width, height: Math.max(light.height, dark.height) });
  });

  test("a long conversation is drawn whole, so no row of it is told to be below the picture", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const dir = realMod("rows", REGISTER("  on('ui.render', { component: 'ToolUse' }, async ($, e) => { const { Text } = $.ui.resolve(e); return <Text>row</Text> })"));
    const rows = path.join(tmp(), "rows.json");
    fs.writeFileSync(rows, JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ component: "ToolUse", requestId: `t${i}`, props: { tool: "Bash", input: { command: "ls" } } }))));
    const r = await run(["--plugin", dir, "--site", "transcript", "--rows", rows, "--modes", "light", "--size", "800x200", "--shots", path.join(tmp(), "shots")]);
    assert.strictEqual(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^diagnostics light: none$/m);
  });

  test("a preview.html of the person's own in the picture folder stays as it was", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const out = tmp(), tree = path.join(tmp(), "tree.json");
    fs.writeFileSync(path.join(out, "preview.html"), "mine");
    fs.writeFileSync(tree, JSON.stringify(box(text("hi"))));
    const r = await run(["--tree", tree, "--site", "band", "--shots", out]);
    assert.strictEqual(r.code, 0, r.stdout + r.stderr);
    assert.ok(fs.existsSync(path.join(out, "preview.png")), "the joined picture was made");
    assert.strictEqual(fs.readFileSync(path.join(out, "preview.html"), "utf8"), "mine");
  });

  test("a picture that shows its alt text alone is named with the reason, still and in a frame of an animation", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const xmlns = 'xmlns="http://www.w3.org/2000/svg"', red = '<rect width="10" height="10" fill="red"/>', good = `<svg ${xmlns} viewBox="0 0 10 10">${red}</svg>`;
    const svg = (alt, source, more) => ({ type: "Svg", props: { source, alt, width: 60, height: 20, ...more } });
    const image = (alt, data) => ({ type: "Image", props: { source: { png: data }, columns: 8, rows: 1, alt } });
    const tree = { type: "Box", props: { flexDirection: "column" }, children: [
      svg("fine", good), svg("fine too", good, { isInteractive: true }), svg("of no size", `<svg ${xmlns} width="0" height="0">${red}</svg>`), image("a dot", png(1, 1, [255, 0, 0])),
      svg("a tag left open", `<svg ${xmlns}><g></svg>`), svg("another", `<svg ${xmlns}><g></svg>`), svg("", `<svg ${xmlns}>&nbsp;</svg>`),
      svg("a font", good.replace(red, `<style>@font-face{font-family:a;src:url(data:font/woff2;base64,AAAA)}</style>${red}`)), svg("two roots", good + good, { isInteractive: true }),
      svg("no xmlns", `<svg viewBox="0 0 10 10">${red}</svg>`), image("no PNG", "AAAA")] };
    const file = path.join(tmp(), "tree.json");
    fs.writeFileSync(file, JSON.stringify(tree));
    for (const [picture, more] of [["preview-light", []], ["frame-0000-light", ["--times", "0"]]]) {
      const out = path.join(tmp(), "shots"), r = await run(["--tree", file, "--site", "pane", "--modes", "light", "--size", "500x700", "--shots", out, ...more]);
      assert.strictEqual(r.code, 1, r.stdout + r.stderr);
      const told = JSON.parse(fs.readFileSync(path.join(out, `${picture}.json`), "utf8")).diagnostics;
      assert.deepStrictEqual(told.map((d) => [d.code, d.pictures?.map((p) => `${p.type} ${p.alt}`)]), [["Svg a tag left open", "Svg another"], ["Svg "], ["Svg a font", "Svg two roots"], ["Svg no xmlns"], ["Image no PNG"]].map((p) => ["PICTURE_NOT_DRAWN", p]), r.stdout);
      const whys = [/ Its XML is broken: error on line 1 at column \d+: Opening and ending tag mismatch: g line 1 and svg$/, / Its XML is broken: .*Entity 'nbsp' not defined$/, / Use one well-formed <svg> element of at most 128 KiB\. Without isInteractive, it also can't embed a font /, / Its root is not <svg xmlns="http:\/\/www\.w3\.org\/2000\/svg">$/, / draw the mod itself, with --plugin$/];
      for (const [i, why] of whys.entries()) assert.match(told[i].message, why);
    }
  });

  test("a large picture is in every picture of the page, though the browser takes longer to decode it than to paint the page", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const file = path.join(tmp(), "tree.json"), large = png(4096, 4096, [200, 0, 0]);
    fs.writeFileSync(file, JSON.stringify({ type: "Box", props: { flexDirection: "column" }, children: Array.from({ length: 6 }, (_, i) => ({ type: "Image", props: { source: { png: large }, columns: 20, rows: 4, alt: `large ${i}` } })) }));
    const outs = await Promise.all([[], ["--times", "0,1000,2000,3000"]].map(async (more) => {
      const out = path.join(tmp(), "shots"), r = await run(["--tree", file, "--site", "pane", "--modes", "light", "--size", "500x700", "--shots", out, ...more]);
      assert.strictEqual(r.code, 0, r.stdout + r.stderr);
      return out;
    }));
    const seen = outs.flatMap((out) => fs.readdirSync(out).filter((f) => f.endsWith(".png")).map((f) => countColor(path.join(out, f), [200, 0, 0]).n));
    assert.deepStrictEqual(seen, Array(5).fill(6 * 80 * 80));
  });

  test("a picture is drawn even far below the window, where the app loads it only once it is scrolled to, and one it refuses is named with its row", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const bar = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 40'><rect width='200' height='40' fill='#d9480f'/></svg>";
    const dir = realMod("bars", REGISTER(`  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => { const { Box, Image, Svg } = $.ui.resolve(e); return <Box flexDirection="column" gap="xl">{await next(e)}<Image source={{ png: '${png(1, 1, [0, 0x7a, 0x33])}' }} columns={10} rows={2} alt="dot" />{e.requestId === 'm39' && <Svg source="<svg>" alt="broken" />}<Svg source={${JSON.stringify(bar)}} alt="bar" width={200} height={40} isInteractive /></Box> })`));
    const rows = path.join(tmp(), "rows.json"), out = path.join(tmp(), "shots"), count = 40;
    fs.writeFileSync(rows, JSON.stringify(Array.from({ length: count }, (_, i) => ({ component: "AssistantMessage", requestId: `m${i}`, props: { text: "One line." } }))));
    const r = await run(["--plugin", dir, "--site", "transcript", "--rows", rows, "--modes", "light", "--size", "800x600", "--shots", out]);
    assert.strictEqual(r.code, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /^diagnostics light: PICTURE_NOT_DRAWN \(row 39: Not drawn: Svg "broken"\. Only the alt text is in its place, in Desktop too\. Its XML is broken: [^;]+\)$/m);
    const pictures = fs.readdirSync(out).filter((f) => f.endsWith(".png")), all = (color) => pictures.reduce((n, f) => n + countColor(path.join(out, f), color).n, 0);
    assert.strictEqual(all([0xd9, 0x48, 0x0f]), count * 200 * 40, "every bar is whole");
    assert.strictEqual(all([0, 0x7a, 0x33]), count * 48 * 48, "and every dot, two lines tall, too");
  });

  test("a drawing taller than its place is held to it, and the run says how much is below and the window that shows it all", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const dir = tmp();
    const draw = async (site, height, size = "800x600") => {
      const tree = path.join(dir, `${site}-${height}.json`), out = path.join(dir, `${site}-${height}-${size}`);
      const source = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 ${height}'><rect width='200' height='${height}' fill='#d9480f'/></svg>`;
      fs.writeFileSync(tree, JSON.stringify({ type: "Box", props: { flexDirection: "column" }, children: [{ type: "Svg", props: { source, alt: "bar", width: 200, height } }] }));
      const r = await run(["--tree", tree, "--site", site, "--modes", "light", "--size", size, "--crop", "--shots", out]);
      assert.strictEqual(r.code, 0, r.stdout + r.stderr);
      return { told: /^diagnostics light: (.*)$/m.exec(r.stdout)[1], bar: countColor(path.join(out, "preview-light.png"), [0xd9, 0x48, 0x0f]) };
    };
    const [pane, reply, band] = await Promise.all([draw("pane", 900), draw("message", 900), draw("band", 900)]);
    const said = /^MORE_BELOW \((\d+) px of this drawing are below .*; --size (800x\d+) shows it all\)$/;
    assert.match(pane.told, said);
    assert.match(reply.told, said);
    const [, below, size] = said.exec(pane.told), room = 900 - Number(below);
    assert.strictEqual(pane.bar.n, 200 * room, "the picture shows what is not below");
    // At the exact limit nothing is below; two pixels more are, and they are told.
    const [exact, over, whole, wholeReply] = await Promise.all([draw("pane", room), draw("pane", room + 2), draw("pane", 900, size), draw("message", 900, said.exec(reply.told)[2])]);
    assert.deepStrictEqual([exact.told, over.told.slice(0, 19), whole.told, wholeReply.told], ["none", "MORE_BELOW (2 px of", "none", "none"]);
    assert.deepStrictEqual([exact.bar.n, whole.bar.n, wholeReply.bar.n], [200 * room, 200 * 900, 200 * 900]);
    assert.match(band.told, /^MORE_BELOW \(\d+ px of this drawing are below what the picture shows, where a person scrolls to them\)$/);
    assert.ok(band.bar.last < band.bar.height - 24, "the bar ends inside the card, 24 px above the picture's end");
  });

  test("a Client module in a pane is named as not drawn", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const dir = realMod("game", REGISTER(`  on('session.start', async ($, e, next) => { await $.ui.open({ id: 'game', title: 'Game' }); return next(e) })
  on('ui.render', { component: 'Pane', requestId: 'game' }, ($, e) => { const { Box, Text, Client } = $.ui.resolve(e); return <Box flexDirection="column"><Text>Score 0</Text><Client key="board" module="./board.tsx" props={{}} height={4} /></Box> })`));
    fs.writeFileSync(path.join(dir, "hooks", "board.tsx"), "import type { ClientModule } from 'claude-code'\nconst Board: ClientModule = (_, surface) => { const { Text } = surface.elements; return <Text>board</Text> }\nexport default Board\n");
    const r = await run(["--plugin", dir, "--modes", "light", "--shots", path.join(tmp(), "shots")]);
    assert.strictEqual(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^diagnostics light.*: CLIENT_NOT_DRAWN \(Not drawn: Client\(board\) from hooks\/board\.tsx\./m);
  });

  test("--hover opens the card of the Box with that key, and a key the drawing lacks fails with the keys it has", async (t) => {
    const skip = await missing();
    if (skip) return t.skip(skip);
    const anchor = (key) => `<Box key="${key}" position="relative"><Box key="${key}-in"><Text>anchor</Text></Box><Box position="absolute" top={1} left={0} display="none" hover={{ display: 'flex' }} borderStyle="round" backgroundColor="composerSidebarBackground"><Text>card</Text></Box></Box>`;
    const dir = realMod("cards", REGISTER(`  on('ui.render', { component: 'Pane', requestId: 'cards' }, async ($, e) => { const { Box, Text } = $.ui.resolve(e); return <Box key="root" flexDirection="column">${anchor("one")}${anchor("two")}</Box> })`));
    const hover = async (key) => {
      const out = path.join(tmp(), "shots");
      const r = await run(["--plugin", dir, "--site", "pane", "--pane", "cards", "--modes", "light", "--hover", key, "--shots", out]);
      return { r, open: JSON.parse(fs.readFileSync(path.join(out, "preview-light.json"), "utf8")).hoverCards.map((c) => c.open) };
    };
    const [second, wrong] = await Promise.all([hover("two"), hover("three")]);
    assert.strictEqual(second.r.code, 0, second.r.stdout + second.r.stderr);
    assert.deepStrictEqual(second.open, [false, true]);
    assert.strictEqual(wrong.r.code, 1, wrong.r.stdout + wrong.r.stderr);
    assert.match(wrong.r.stdout, /hover target "three" not found; this drawing has: one, two\t/);
    assert.deepStrictEqual(wrong.open, [false, false]);
  });
});
