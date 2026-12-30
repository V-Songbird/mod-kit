"use strict";

// The Desktop preview script: its settings reader keeps only the listed keys, its locator names the anchor a new
// build broke, its cache never lands in a Git work tree, its server answers only loopback requests for its own files,
// and its asar reader never writes outside its output folder. Every fixture is synthetic; no app code is used.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const cp = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");
const { pathToFileURL } = require("node:url");

const DIR = path.join(__dirname, "..", "scripts", "desktop-preview");
const load = (name) => import(pathToFileURL(path.join(DIR, name)).href);
// Every fixture folder sits in one folder per run, removed with retries, as Windows can hold a file a moment after its
// process ends: a removal that failed on one folder used to stop the rest, and a killed run now leaves one folder.
let runDir = null;
const tmp = () => fs.mkdtempSync(path.join(runDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-preview-test-")), "t-"));
after(async () => { if (runDir) await (await load("capture.mjs")).removeDir(runDir, 5000); });
const get = (port, pathName, host) => new Promise((ok, no) => {
  http.get({ host: "127.0.0.1", port, path: pathName, headers: { host: host ?? `127.0.0.1:${port}` } }, (res) => {
    let body = ""; res.on("data", (d) => { body += d; }); res.on("end", () => ok({ status: res.statusCode, body }));
  }).on("error", no);
});

// --- LevelDB writers for the fixtures ---
const varint = (n) => { const out = []; while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } out.push(n); return Buffer.from(out); };
const lsKey = (key) => Buffer.concat([Buffer.from("_https://claude.ai\0\x01", "latin1"), Buffer.from(key, "latin1")]);
const lsValue = (value) => Buffer.concat([Buffer.from([1]), Buffer.from(value, "latin1")]);

function logFile(seq, puts) {
  const head = Buffer.alloc(12);
  head.writeBigUInt64LE(BigInt(seq), 0);
  head.writeUInt32LE(puts.length, 8);
  const body = Buffer.concat([head, ...puts.flatMap(([k, v]) => [Buffer.from([1]), varint(k.length), k, varint(v.length), v])]);
  const rec = Buffer.alloc(7);
  rec.writeUInt16LE(body.length, 4);
  rec[6] = 1; // a full record; the reader does not check the checksum
  return Buffer.concat([rec, body]);
}

function block(entries) {
  const parts = entries.flatMap(([k, v]) => [varint(0), varint(k.length), varint(v.length), k, v]);
  const tail = Buffer.alloc(8);
  tail.writeUInt32LE(1, 4); // one restart point, at 0
  return Buffer.concat([...parts, tail]);
}

function tableFile(seq, puts) {
  const trailer = () => { const t = Buffer.alloc(8); t.writeBigUInt64LE((BigInt(seq) << 8n) | 1n); return t; };
  const data = block(puts.map(([k, v]) => [Buffer.concat([k, trailer()]), v]));
  const index = block([[Buffer.from("~"), Buffer.concat([varint(0), varint(data.length)])]]);
  const trail = Buffer.alloc(5); // compression type 0, then an unchecked checksum
  const footer = Buffer.alloc(48);
  Buffer.concat([varint(0), varint(0), varint(data.length + 5), varint(index.length)]).copy(footer);
  return Buffer.concat([data, trail, index, trail, footer]);
}

describe("settings reader", () => {
  test("keeps only the listed keys and the newest value of each", async () => {
    const { readSettings } = await load("settings.mjs");
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify({ userThemeMode: "dark", locale: "es-419", "oauth:tokenCache": "SECRET-TOKEN", lastKnownAccountUuid: "SECRET-ID" }));
    const ldb = path.join(dir, "Local Storage", "leveldb");
    fs.mkdirSync(ldb, { recursive: true });
    const palette = (label) => lsValue(JSON.stringify({ value: { id: label, label } }));
    fs.writeFileSync(path.join(ldb, "000005.ldb"), tableFile(1, [[lsKey("LSS-appearance:mod-palette"), palette("old")], [lsKey("LSS-session-token"), lsValue("SECRET-LS")]]));
    fs.writeFileSync(path.join(ldb, "000007.log"), logFile(9, [[lsKey("LSS-appearance:mod-palette"), palette("new")], [lsKey("LSS-persisted.kind-breeze"), lsValue('"on"')], [lsKey("oauth"), lsValue("SECRET-LOG")], [lsKey("LSS-other:appearance:mod-palette"), palette("SECRET-NEAR")]]));
    const names = new Set();
    const r = readSettings(dir, { names, dark: false });
    assert.strictEqual(r.mode, "dark");
    assert.strictEqual(r.locale, "es-419");
    assert.strictEqual(r.palette.label, "new");
    assert.strictEqual(r.contrast, "more");
    assert.strictEqual(r.font, "system");
    assert.ok(names.has("https://claude.ai LSS-session-token"), "the reader parsed the table");
    assert.deepStrictEqual([...r.keysFound].sort(), ["LSS-appearance:mod-palette", "LSS-persisted.kind-breeze"]);
    assert.doesNotMatch(JSON.stringify(r), /SECRET/);
  });

  test("decodes a snappy block with a literal and a copy", async () => {
    const { unsnappy } = await load("settings.mjs");
    assert.strictEqual(unsnappy(Buffer.from([9, 8, 0x61, 0x62, 0x63, 9, 3])).toString(), "abcabcabc");
  });

  test("a missing Desktop folder gives defaults, not an error", async () => {
    const { readSettings } = await load("settings.mjs");
    const r = readSettings(path.join(tmp(), "none"), { dark: null });
    assert.strictEqual(r.found, false);
    assert.strictEqual(r.mode, "light");
    assert.strictEqual(r.palette, null);
  });
});

// A bundle whose chunks hold every anchor the locator reads, written for this test.
function fakeBundle({ drop, shader, layout } = {}) {
  const bundle = tmp();
  const v1 = path.join(bundle, "assets", "v1");
  fs.mkdirSync(v1, { recursive: true });
  fs.writeFileSync(path.join(bundle, "index.html"), '<html class="a"><link rel="stylesheet" crossorigin href="/assets/v1/main.css">');
  fs.writeFileSync(path.join(v1, "glass.css"), ".x{--engine-glass-opacity:1}");
  const engine = [
    '"data-engine-row";liftsHoverCards;',
    "Ld(e.host,e.surfaceCss);",
    "Vd(e.host,t,{handlers:h});",
    'var Df=["pointer-events-auto isolate"];jsS("div",{"data-engine-site-drawn":d,className:Df});',
    'Hm={display:"block",minWidth:0};',
    '({"data-plugin-drawn":a,...b,className:"host-cls"});',
    "let{shapeTree:p,x}=e,q=p===void 0?Yf:p;",
    'function band(e){let s=e.shapeTree??fh;return {component:"AbovePrompt",className:Sm,surfaceCss:xm}}',
    layout === "18.35363"
      ? 'let pc=`pane-base ${pl==="full"?"pane-full":"pane-cls"}`,pe=({component:"Pane",instanceId:i,className:pc});'
      : '({component:"Pane",instanceId:i,className:"pane-cls"});',
  ].filter((_, i) => i !== drop).join("\n");
  fs.writeFileSync(path.join(v1, "engine.js"), engine);
  fs.writeFileSync(path.join(v1, "sites.js"), [
    "ENGINE_MOUNTS;",
    'function Ea(e,t,n){let r=Q(e,"data-engine-glass")}',
    `,so={surfaceCss:ya,shapeTree:sh(x)}${layout === "18.19841" ? ',po={type:"Box",children:[]}' : ""};function lz(e){return{matchMedia:1}}`,
    'function lo(e){let t=e.createElement("div");return t.setAttribute("aria-hidden","true"),t.setAttribute("inert",""),t}',
    'function uo(e,t){e.toggleAttribute("data-engine-backdrop-unseen",!t)}',
    'function Ji(e){let t=Q(e,"data-engine-backdrop-on")}',
  ].join("\n"));
  // Desktop 18.19841 moved the theme into a chunk whose applyTheme defaults its target (older builds throw without a document)
  // and put an empty-tree constant between the backdrop site and the matchMedia helper in the sites chunk.
  fs.writeFileSync(path.join(v1, "theme.js"), layout === "18.19841" ? fs.readFileSync(path.join(__dirname, "fixtures", "desktop-preview-theme-chunk.js"), "utf8") : 'function at(n,o={}){if(o.target===void 0&&typeof document>"u")throw Error("applyTheme needs a document")}export{at as t};');
  if (shader) {
    fs.writeFileSync(path.join(v1, "backdrop.js"), 'var D="/assets/shader-worker-Ab_1.js";function U(){}export{U as PointerBackdrop};');
    if (shader === "with worker") fs.writeFileSync(path.join(bundle, "assets", "shader-worker-Ab_1.js"), "");
    // The anchor where the worker creates its player, as the app's worker does, with a stand-in player.
    if (shader === "with player") fs.writeFileSync(path.join(bundle, "assets", "shader-worker-Ab_1.js"), "let Z=null,zn={canvas:1};function Mn(){this.frame=7;this.time=0.5;this.gpuMs=0.4;this.quality=0.9;this.calm=95;this.held=0;this.slowMs=0;this.late=1;this.stopped=void 0;this.timer={}}function J(){Z===null&&(Z=new Mn(zn.canvas,{onStop:1}))}");
  }
  return bundle;
}

describe("locator", () => {
  test("finds every name and writes the export copies into the bundle", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle();
    const r = locate(bundle);
    const value = (k) => r.names[k].value;
    assert.deepStrictEqual(["attach", "build", "defaultShaper", "bandShaper", "bandClass", "bandCss", "glass", "backdropSite", "backdropLayer", "backdropMark", "backdropOn", "applyTheme"].map(value),
      ["Ld", "Vd", "Yf", "fh", "Sm", "xm", "Ea", "so", "lo", "uo", "Ji", "t"]);
    assert.strictEqual(value("hostClass"), "host-cls");
    assert.strictEqual(value("paneClass"), "pane-cls");
    assert.strictEqual(value("siteClass"), "pointer-events-auto isolate");
    assert.deepStrictEqual(r.sheets, ["/assets/v1/main.css", "/assets/v1/glass.css"]);
    assert.match(fs.readFileSync(path.join(bundle, "assets", "v1", "__preview-engine.js"), "utf8"), /export\{Ld as __Ld,Vd as __Vd,/);
    assert.ok(fs.existsSync(path.join(bundle, "__preview-names.json")));
  });

  test("reads the Desktop 18.19841 layout of the theme and sites chunks", async () => {
    const { locate } = await load("locate.mjs");
    const r = locate(fakeBundle({ layout: "18.19841" }));
    assert.deepStrictEqual([r.themeFile, r.names.applyTheme.value, r.names.backdropSite.value], ["theme.js", "t", "so"]);
    const bundle = fakeBundle({ layout: "18.19841" });
    const theme = path.join(bundle, "assets", "v1", "theme.js");
    fs.writeFileSync(theme, fs.readFileSync(theme, "utf8").replace("r.target;", ""));
    assert.strictEqual(locate(bundle).names.applyTheme.value, "t", "the bare target read before the default is optional");
  });

  test("reads the Desktop 18.35363 template-literal paneClass layout", async () => {
    const { locate } = await load("locate.mjs");
    const r = locate(fakeBundle({ layout: "18.35363" }));
    assert.strictEqual(r.names.paneClass.value, "pane-base pane-cls");
    const flipped = fakeBundle({ layout: "18.35363" });
    const eng = path.join(flipped, "assets", "v1", "engine.js");
    fs.writeFileSync(eng, fs.readFileSync(eng, "utf8").replace('pl==="full"?"pane-full":"pane-cls"', 'pl!=="full"?"pane-cls":"pane-full"'));
    assert.strictEqual(locate(flipped).names.paneClass.value, "pane-base pane-cls");
  });

  // Desktop 18.19841 binds the tree to a local before its checks, then runs the schema's safeParse.
  test("finds the Desktop 18.19841 and 18.57950 wire validators, and names why wire validation is unavailable", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle({ layout: "18.19841" });
    const wire = path.join(bundle, "assets", "v1", "wire.js");
    const head = 'var x="pressableLinks",y="client_modules",z=262144;';
    fs.writeFileSync(wire, `${head}function Pt(e){let t=typeof e=="object"&&e&&"tree"in e?e.tree:void 0;if(!ke(t)||_t(t))return null;let n=Nt.safeParse(e);if(!n.success)return null;return n.data}`);
    const r = locate(bundle);
    assert.deepStrictEqual([r.wire, r.wireMissing], [{ wireFile: "wire.js", patched: "/assets/v1/__preview-wire.js", parseRender: "Pt" }, null]);
    assert.match(fs.readFileSync(path.join(bundle, "assets", "v1", "__preview-wire.js"), "utf8"), /\nexport\{Pt as __parseRender\};\n$/);
    // Desktop 18.57950 takes a second, defaulted parameter and sets a flag from it before the safeParse.
    fs.writeFileSync(wire, `${head}function DW(e,t=!1){let n=typeof e=="object"&&e&&"tree"in e?e.tree:void 0;if(!lS(n)||no(n))return null;YV.isMet=t;let r=g3.safeParse(e);if(YV.isMet=!1,!r.success)return null;return r.data}`);
    assert.strictEqual(locate(bundle).wire?.parseRender, "DW");
    fs.writeFileSync(wire, `${head}function Pt(e){return e}`);
    const noAnchor = locate(bundle);
    assert.deepStrictEqual([noAnchor.wire, noAnchor.wireMissing], [null, 'anchor "parseRender" not found in wire.js']);
    // The page reads the reason from the names file the locator writes.
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(bundle, "__preview-names.json"), "utf8")).wireMissing, 'anchor "parseRender" not found in wire.js');
    fs.rmSync(wire);
    const noChunk = locate(bundle);
    assert.deepStrictEqual([noChunk.wire, noChunk.wireMissing], [null, 'no chunk holds "pressableLinks", "client_modules" and "262144"']);
  });

  test("a bundle with no theme chunk names the missing chunk", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle();
    fs.rmSync(path.join(bundle, "assets", "v1", "theme.js"));
    assert.throws(() => locate(bundle), /chunks not found: engine engine\.js, sites sites\.js, theme undefined/);
  });

  test("a build without an anchor fails with that anchor's name", async () => {
    const { locate } = await load("locate.mjs");
    assert.throws(() => locate(fakeBundle({ drop: 2 })), /anchor "build" not found in engine\.js/);
  });

  test("finds the shader worker through the PointerBackdrop chunk, and gives null when it is missing", async () => {
    const { locate } = await load("locate.mjs");
    assert.deepStrictEqual(locate(fakeBundle({ shader: "with worker" })).shader, { backdropFile: "backdrop.js", worker: "/assets/shader-worker-Ab_1.js", metrics: null, metricsMissing: 'anchor "shader-player" not found in /assets/shader-worker-Ab_1.js' });
    assert.strictEqual(locate(fakeBundle({ shader: "chunk only" })).shader, null);
    assert.strictEqual(locate(fakeBundle()).shader, null);
  });

  test("writes a worker copy that answers preview-metrics with the player's fields, read by the name the worker gives it", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle({ shader: "with player" });
    const s = locate(bundle).shader;
    assert.deepStrictEqual([s.metrics, s.player], ["/assets/__preview-shader-worker.js", "Z"]);
    const listeners = [], posted = [];
    const self = { addEventListener: (k, f) => listeners.push(f), postMessage: (m) => posted.push(m) };
    require("node:vm").runInNewContext(`${fs.readFileSync(path.join(bundle, s.metrics), "utf8")};J()`, { self });
    for (const f of listeners) { f({ data: { kind: "stage" } }); f({ data: { kind: "preview-metrics" } }); }
    assert.deepStrictEqual(structuredClone(posted), [{ preview: "metrics", player: { frame: 7, time: 0.5, gpuMs: 0.4, quality: 0.9, calm: 95, held: 0, slowMs: 0, late: 1, stopped: undefined, timer: true } }]);
    assert.strictEqual(fs.readFileSync(path.join(bundle, "assets", "shader-worker-Ab_1.js"), "utf8").includes("preview-metrics"), false, "the app's own worker file stays as extracted");
  });

  test("extracts optional footer, stillGround, backdropMovingSite, moving-scene, ThemeStyle and wire-validator anchors when present", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle();
    const v1 = path.join(bundle, "assets", "v1");
    fs.appendFileSync(path.join(v1, "engine.js"), '\n,Wh={surfaceCss:Uh,shapeTree:Vh};function Gh(e,t){let n=e.scrollWidth>e.clientWidth;return n}var Kh={component:"SessionMode"};');
    fs.writeFileSync(path.join(v1, "sites.js"), [
      "ENGINE_MOUNTS;",
      'function Ea(e,t,n){let r=Q(e,"data-engine-glass")}',
      'function ua(e){if(!F(e)||ia(e.scene)||ia(e.glass))return null;let{color:t}=e;return{style:{}}}',
      'function Yk(e){let t=IA(e)?void 0:lB(e),n=t===void 0?null:q6(t);return n?.isMoving===!0?n.markup:null}',
      'let u=Dk(e)(),d=Dg(t,i);return t1({image:e,box:l,markup:u===null?d:kZ(d,u)})',
      'try{let e=q6(u_(r,J,Y));if(e===null)throw XF(Error("x"))}catch{}',
      "var oo={surfaceCss:ya,shapeTree:ao(Va)},so={surfaceCss:ya,shapeTree:sh(x)};function lz(e){return{matchMedia:1}}",
      'function lo(e){let t=e.createElement("div");return t.setAttribute("aria-hidden","true"),t.setAttribute("inert",""),t}',
      'function uo(e,t){e.toggleAttribute("data-engine-backdrop-unseen",!t)}',
      'function Ji(e){let t=Q(e,"data-engine-backdrop-on")}',
    ].join("\n"));
    fs.writeFileSync(path.join(v1, "style.css"), "[data-engine-style]{color:inherit}");
    fs.writeFileSync(path.join(v1, "style.js"), 'function ze(e){try{if(!Be(e))throw new P(`style may hold at most 1`)}catch{}}function rn(e,t){let n=new Map,r=[],i=(e,t)=>{for(let[r,i]of Object.entries(t))i!==void 0&&n.set(`--engine-${e}`,i)};return{variables:n}}export{Cn as ThemeStyle};');
    fs.writeFileSync(path.join(v1, "wire.js"), 'var x="pressableLinks",y="client_modules",z=262144;function At(e){if(!Ae(typeof e=="object"&&e&&"tree"in e?e.tree:void 0))return null;return e}');
    const r = locate(bundle);
    assert.deepStrictEqual(r.extra, { footerSite: "Wh", footerCss: "Uh", footerShaper: "Vh", backdropMovingSite: "oo", stillGround: "ua", playedScene: "Yk", sceneInk: "Dk", sceneInMode: "Dg", sceneWithInk: "kZ", playableScene: "q6", sceneAtSize: "u_" });
    assert.ok(r.sheets.includes("/assets/v1/style.css"));
    assert.strictEqual(r.themeStyle.patched, "/assets/v1/__preview-theme-style.js");
    assert.strictEqual(r.wire.patched, "/assets/v1/__preview-wire.js");
  });
});

describe("measure", () => {
  test("--measure takes whole ms from 1000 to 20000", async () => {
    const { parseMeasure } = await load("preview.mjs");
    assert.strictEqual(parseMeasure("5000"), 5000);
    for (const bad of ["", "999", "20001", "5e3", "-1", "1.5", undefined]) assert.throws(() => parseMeasure(bad), /--measure takes/, String(bad));
  });

  test("the control keeps validate's shader lines as printed and each pass's weak and fast frame ms", async () => {
    const { validateCost } = await load("preview.mjs");
    const file = path.join(tmp(), "validate.js");
    fs.writeFileSync(file, `console.log("Validating hooks: x\\n  \\u276F ./register.tsx hooks: ui.render\\n  \\u276F shader hooks/a.ts: runs on any GPU; sharpness 2.00 weak, 2.00 fast, at 60 fps\\n  \\u276F shader hooks/a.ts: pass 1 picture a: frame ms 1.30 weak, 0.40 fast; first frame ms 1.30 weak, 0.40 fast\\n  > shader hooks/a.ts: pass 2 buffer b: frame ms 4.37 weak, 2.83 fast; first frame ms 5 weak, 3 fast")`);
    const c = validateCost("plugin", [process.execPath, file]);
    assert.strictEqual(c.lines.length, 3);
    assert.match(c.source, /static estimate/);
    assert.deepStrictEqual(c.passes, [{ pass: 1, weakMs: 1.3, fastMs: 0.4 }, { pass: 2, weakMs: 4.37, fastMs: 2.83 }]);
  });
});

describe("shader request", () => {
  // A stand-in CLI: prints a version, answers each control request on stdin, and logs what it was sent.
  const stub = (backdropTree) => {
    const dir = tmp();
    const file = path.join(dir, "cli.js");
    fs.writeFileSync(file, `
const fs = require("node:fs");
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
const log = ${JSON.stringify(path.join(dir, "log.json"))};
const seen = { argv: process.argv.slice(2), requests: [] };
let buf = "";
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    seen.requests.push(m.request); fs.writeFileSync(log, JSON.stringify(seen));
    const response = m.request.subtype === "ui_render" ? { tree: ${JSON.stringify(backdropTree)} } : {};
    console.log(JSON.stringify({ type: "system", subtype: "noise" }));
    console.log(JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response } }));
  }
});
setInterval(() => {}, 1000);`);
    return { command: [process.execPath, file], log: () => JSON.parse(fs.readFileSync(path.join(dir, "log.json"), "utf8")) };
  };
  const fixture = path.join(__dirname, "fixtures", "desktop-preview-shader");
  const shaderTree = { type: "Shader", props: { ir: { passes: [] }, values: [0.5] }, children: [{ type: "Svg", props: { source: "<svg/>" } }] };

  test("attaches as a desktop client that draws Theme and Shader, asks for the backdrop, and loads a copy of the plugin", async () => {
    const { fetchShader } = await load("preview.mjs");
    const s = stub(shaderTree);
    const r = await fetchShader({ pluginDir: fixture, theme: { backdrop: { glass: { blur: 6 } } }, command: s.command });
    assert.deepStrictEqual(r, { ir: { passes: [] }, values: [0.5], svg: "<svg/>", cli: "9.9.9 (stub)" });
    const seen = s.log();
    assert.deepStrictEqual(seen.requests.map((q) => q.subtype), ["initialize", "ui_attach", "ui_render"]);
    assert.deepStrictEqual(seen.requests[1].draws, ["Theme", "Shader"]);
    assert.deepStrictEqual([seen.requests[2].component, seen.requests[2].instance_id, seen.requests[2].props], ["Theme", "backdrop", { glass: { blur: 6 }, scene: "preview-shader-fixture", plugin: "preview-shader-fixture" }]);
    assert.strictEqual(seen.argv[seen.argv.indexOf("--setting-sources") + 1], "project", "installed plugins cannot answer for the given one");
    const dir = seen.argv[seen.argv.indexOf("--plugin-dir") + 1];
    assert.notStrictEqual(path.resolve(dir), path.resolve(fixture));
    assert.strictEqual(fs.existsSync(dir), false, "the copy is removed afterwards");
  });

  test("refuses an answer that is not a Shader, and a folder that is not a plugin", async () => {
    const { fetchShader } = await load("preview.mjs");
    await assert.rejects(fetchShader({ pluginDir: fixture, command: stub({ type: "Svg", props: { source: "<svg/>" } }).command }), /answered Svg, not a Shader/);
    await assert.rejects(fetchShader({ pluginDir: tmp(), command: stub(shaderTree).command }), /plugin folder/);
  });

  test("fetchPlugin drives interactive actions, answers prompt/copy requests, and records live side effects", async () => {
    const { fetchPlugin, parseActions } = await load("preview.mjs");
    const dir = tmp();
    const cliFile = path.join(dir, "live-cli.js");
    fs.writeFileSync(cliFile, `
const fs = require("node:fs");
if (process.argv.includes("--version")) { console.log("2.1.332 (stub)"); process.exit(0); }
let opened = false, searchVal = "", buf = "";
const send = (o) => console.log(JSON.stringify(o));
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.type !== "control_request") continue;
    const q = m.request, id = m.request_id;
    const ok = (response) => send({ type: "control_response", response: { subtype: "success", request_id: id, response } });
    if (q.subtype === "initialize") ok({});
    else if (q.subtype === "ui_attach") {
      send({ type: "system", subtype: "ui_status", plugin: "preview-shader-fixture", text: "ready" });
      ok({ surfaces: ["desktop"] });
    } else if (q.subtype === "ui_panes") {
      ok({ panes: opened ? [{ id: "my-pane", title: "My Pane", plugin: "preview-shader-fixture" }] : [], shown_id: opened ? "my-pane" : null });
    } else if (q.subtype === "ui_render" && q.component === "Theme" && q.instance_id === "theme") {
      ok({ tree: { type: "engine", ref: 0 }, props: { plugin: "preview-shader-fixture", colors: { label: "Warm" }, styleHash: "abc123" }, hooked: true, rewritten: false });
    } else if (q.subtype === "ui_render" && q.component === "Theme" && q.instance_id === "style:abc123") {
      ok({ tree: { type: "engine", ref: 0 }, props: { style: { Text: { fontSize: 16, lineHeight: 24 } } }, hooked: true, rewritten: false });
    } else if (q.subtype === "ui_render" && q.component === "Theme" && q.instance_id === "backdrop") {
      ok({ tree: { type: "engine", ref: 0 }, props: {}, hooked: true, rewritten: false, drawn_by: [] });
    } else if (q.subtype === "ui_render" && q.component === "SessionMode") {
      ok({ hooked: true, rewritten: false, drawn_by: ["preview-shader-fixture"], props: {}, tree: { type: "Box", props: {}, children: [{ type: "Button", props: { key: "open-btn", label: "Open" }, press: { plugin: "preview-shader-fixture", handle: 7 } }] } });
    } else if (q.subtype === "ui_render" && q.component === "Pane") {
      ok({ hooked: true, rewritten: false, drawn_by: ["preview-shader-fixture"], props: {}, tree: { type: "Box", props: {}, children: [{ type: "Input", props: { key: "filter", value: searchVal }, press: { plugin: "preview-shader-fixture", handle: 8 } }, { type: "Text", props: {}, children: ["Query: " + searchVal] }] } });
    } else if (q.subtype === "ui_press") {
      opened = true;
      send({ type: "system", subtype: "ui_toast", plugin: "preview-shader-fixture", text: "Opened pane.", timeout_ms: 4000 });
      send({ type: "control_request", request_id: "host-1", request: { subtype: "ui_prompt_fill", surface: "desktop", client_id: "mod-kit-preview", text: "/check", mode: "replace" } });
      send({ type: "control_request", request_id: "host-2", request: { subtype: "ui_copy", surface: "desktop", client_id: "mod-kit-preview", plugin: "preview-shader-fixture", text: "copied-id" } });
      ok({ handled: true, element: "open-btn" });
    } else if (q.subtype === "ui_input") {
      searchVal = q.value;
      ok({ handled: true, element: "filter", value: searchVal });
    } else {
      ok({ hooked: false, rewritten: false, drawn_by: [], props: {}, tree: { type: "engine", ref: 0 } });
    }
  }
});
setInterval(() => {}, 1000);`);
    // A bare key and a site-qualified one (the form the "matched no control" error lists) both match.
    const actions = parseActions(["--press", "open-btn", "--input", "pane:filter=hello"]);
    const res = await fetchPlugin({ pluginDir: fixture, actions, stepFrames: true, command: [process.execPath, cliFile] });
    assert.strictEqual(res.site, "pane");
    assert.strictEqual(res.frames.length, 3);
    assert.strictEqual(res.theme.colors.label, "Warm");
    assert.strictEqual(res.theme.style.Text.fontSize, 16);
    assert.deepStrictEqual(res.live.panes.map((p) => p.id), ["my-pane"]);
    assert.strictEqual(res.live.toasts[0].text, "Opened pane.");
    assert.strictEqual(res.live.statuses["preview-shader-fixture"], "ready");
    assert.strictEqual(res.live.promptFills[0].text, "/check");
    assert.strictEqual(res.live.copies[0].text, "copied-id");
    assert.deepStrictEqual(res.live.actions.map((a) => [a.kind, a.key, a.handled]), [["press", "open-btn", true], ["input", "pane:filter", true]]);
  });

  test("fetchPlugin seats a listed pane at the rail only for placement rail, and draws a widget as a dock tile", async () => {
    const { fetchPlugin } = await load("preview.mjs");
    const dir = tmp();
    const cliFile = path.join(dir, "panes-cli.js");
    fs.writeFileSync(cliFile, `
const fs = require("node:fs");
const [panesFile, logFile] = process.argv.slice(2);
if (process.argv.includes("--version")) { console.log("2.1.332 (stub)"); process.exit(0); }
let buf = "";
const send = (o) => console.log(JSON.stringify(o));
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.type !== "control_request") continue;
    const q = m.request, ok = (response) => send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response } });
    if (q.subtype === "ui_panes") ok(JSON.parse(fs.readFileSync(panesFile, "utf8")));
    else if (q.subtype === "ui_render" && q.component === "Pane") {
      fs.appendFileSync(logFile, JSON.stringify(q.props) + "\\n");
      ok({ hooked: true, rewritten: false, drawn_by: ["preview-shader-fixture"], props: {}, tree: { type: "Box", props: {}, children: [] } });
    } else ok({ hooked: false, rewritten: false, drawn_by: [], props: {}, tree: { type: "engine", ref: 0 } });
  }
});
setInterval(() => {}, 1000);`);
    const seat = async (pane) => {
      const panesFile = path.join(dir, "panes.json"), logFile = path.join(dir, "render.log");
      fs.writeFileSync(panesFile, JSON.stringify({ panes: [{ id: "p", title: "P", plugin: "preview-shader-fixture", ...pane }], shown_id: "p" }));
      fs.rmSync(logFile, { force: true });
      const res = await fetchPlugin({ pluginDir: fixture, command: [process.execPath, cliFile, panesFile, logFile] });
      // The settle step asks the pane again until its tree stops changing, so the log holds one line per ask.
      return [res.site, JSON.parse(fs.readFileSync(logFile, "utf8").trim().split("\n").at(-1)).placement];
    };
    assert.deepStrictEqual(await seat({ placement: "rail" }), ["rail", "rail"]);
    // Desktop 18.19841 asks a widget entry as a minimized dock tile and passes no anchoredEdges (CODE).
    assert.deepStrictEqual(await seat({ placement: "widget", anchoredEdges: [] }), ["pane", "dock"]);
    assert.deepStrictEqual(await seat({ placement: "widget", anchoredEdges: ["bottom", "right"] }), ["pane", "dock"]);
  });

  test("fetchPlugin asks again until a pane that loads its data stops changing, and --settle 0 takes the first tree", async () => {
    const { fetchPlugin } = await load("preview.mjs");
    const cliFile = path.join(tmp(), "settle-cli.js");
    // The pane draws "loading" on its first ask and "done" from the second on; each tree carries a fresh press handle.
    fs.writeFileSync(cliFile, `
if (process.argv.includes("--version")) { console.log("2.1.341 (stub)"); process.exit(0); }
let buf = "", asks = 0, handle = 0;
const send = (o) => console.log(JSON.stringify(o));
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.type !== "control_request") continue;
    const q = m.request, ok = (response) => send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response } });
    if (q.subtype === "ui_panes") ok({ panes: [{ id: "p", title: "P", plugin: "preview-shader-fixture" }], shown_id: "p" });
    else if (q.subtype === "ui_render" && q.component === "Pane") {
      const text = asks++ ? "done" : "loading";
      ok({ hooked: true, rewritten: false, drawn_by: ["preview-shader-fixture"], props: {}, tree: { type: "Box", props: {}, children: [{ type: "Text", props: {}, children: [text] }, { type: "Button", props: { key: "r", label: "Refresh" }, press: { handle: handle++ } }] } });
    } else ok({ hooked: false, rewritten: false, drawn_by: [], props: {}, tree: { type: "engine", ref: 0 } });
  }
});
setInterval(() => {}, 1000);`);
    const text = (res) => res.tree.children[0].children[0];
    const settled = await fetchPlugin({ pluginDir: fixture, command: [process.execPath, cliFile] });
    assert.equal(text(settled), "done");
    assert.equal(settled.live.settle.redraws, 1);
    assert.ok(settled.live.settle.waitedMs >= 500 && settled.live.settle.waitedMs < 3000, JSON.stringify(settled.live.settle));
    const first = await fetchPlugin({ pluginDir: fixture, command: [process.execPath, cliFile], settleMs: 0 });
    assert.equal(text(first), "loading");
    assert.deepStrictEqual(first.live.settle, { waitedMs: 0, redraws: 0 });
  });

  test("fetchPlugin picks a cell beside the prompt only with a tree of its own, and the note names its Client module", async () => {
    const { fetchPlugin, besideNote } = await load("preview.mjs");
    const cliFile = path.join(tmp(), "beside-cli.js");
    // The cell's answer as CLI 2.1.341 gives it for a chip drawn as a Client module (HARNESS), or a pass: ref 1, drawn_by set.
    fs.writeFileSync(cliFile, `
if (process.argv.includes("--version")) { console.log("2.1.341 (stub)"); process.exit(0); }
const pass = process.argv.includes("pass");
let buf = "";
const send = (o) => console.log(JSON.stringify(o));
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.type !== "control_request") continue;
    const q = m.request, ok = (response) => send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response } });
    if (q.subtype === "ui_panes") ok({ panes: [] });
    else if (q.subtype === "ui_render" && q.component === "BesidePrompt" && q.instance_id === "site:beside-prompt") {
      const cell = { type: "Box", children: [{ type: "Box", part: { plugin: "m" }, children: [{ type: "Client", props: { key: "chip", module: "hooks/chip.ts", props: {} }, client: { plugin: "m" } }] }] };
      ok({ hooked: true, rewritten: pass, drawn_by: ["preview-shader-fixture"], props: q.props, tree: pass ? { type: "engine", ref: 1 } : cell, client_modules: { m: "abc" } });
    } else ok({ hooked: false, rewritten: false, drawn_by: [], props: {}, tree: { type: "engine", ref: 0 } });
  }
});
setInterval(() => {}, 1000);`);
    const cell = await fetchPlugin({ pluginDir: fixture, command: [process.execPath, cliFile], settleMs: 0 });
    assert.deepStrictEqual([cell.site, cell.live.hooked, cell.live.drawnBy], ["beside", true, ["preview-shader-fixture"]]);
    assert.match(besideNote(cell.tree), /^not drawn: BesidePrompt \(site:beside-prompt\).*Client module hooks\/chip\.ts runs in Desktop's own client runner/);
    assert.doesNotMatch(besideNote({ type: "Text", children: ["ok"] }), /Client/);
    const passed = await fetchPlugin({ pluginDir: fixture, command: [process.execPath, cliFile, "pass"], settleMs: 0 });
    assert.notStrictEqual(passed.site, "beside");
  });
});

describe("preview cache and server", () => {
  test("refuses a cache inside a Git work tree", async () => {
    const { assertOutsideGit } = await load("preview.mjs");
    const repo = tmp();
    cp.execFileSync("git", ["init", "-q", repo]);
    assert.throws(() => assertOutsideGit(path.join(repo, "cache", "6.0")), /inside the Git work tree/);
    assert.doesNotThrow(() => assertOutsideGit(path.join(tmp(), "cache")));
    // The answer does not depend on Git: a computer without it, or a linked work tree, whose .git is a file.
    const linked = tmp();
    fs.writeFileSync(path.join(linked, ".git"), "gitdir: elsewhere\n");
    const script = `import { assertOutsideGit } from ${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)}; for (const d of ${JSON.stringify([repo, linked])}) try { assertOutsideGit(d + "/cache"); console.log("taken") } catch { console.log("refused") }`;
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== "path"));
    assert.strictEqual(cp.spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", env }).stdout.trim(), "refused\nrefused");
  });

  test("every script starts on a Node that does not guess which .js files are modules, as 22.4 to 22.6", { skip: !process.allowedNodeEnvironmentFlags.has("--experimental-detect-module") && "this Node has no such flag" }, () => {
    const scripts = path.join(DIR, "..");
    const files = fs.readdirSync(scripts, { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".mjs") && !f.includes("/hooks/"));
    assert.ok(files.includes("desktop-preview/preview.mjs") && files.includes("mod-check.mjs"), files.join(" "));
    const script = `for (const f of ${JSON.stringify(files.map((f) => pathToFileURL(path.join(scripts, f)).href))}) try { await import(f) } catch (e) { console.log(f, e.message) }`;
    const r = cp.spawnSync(process.execPath, ["--no-experimental-detect-module", "--input-type=module", "-e", script], { encoding: "utf8" });
    assert.deepStrictEqual([r.status, r.stdout.trim()], [0, ""], r.stderr);
  });

  test("a cache on a drive this computer lacks is refused, not looked for without end", { skip: process.platform !== "win32" && "only Windows has roots that do not exist" }, () => {
    const drive = [..."ZYXWVUTSRQPONMLKJIHGFED"].find((d) => !fs.existsSync(`${d}:\\`));
    const script = `import { assertOutsideGit } from ${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)}; assertOutsideGit(${JSON.stringify(`${drive}:\\some\\cache`)})`;
    const r = cp.spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 20000 });
    assert.notStrictEqual(r.error?.code, "ETIMEDOUT", "it never ended");
    assert.match(r.stderr, new RegExp(`${drive}:\\\\ does not exist; pick a --cache folder on a drive this computer has`));
  });

  test("a cache named from the current folder is served like any other", () => {
    const bundle = fakeBundle(), cwd = tmp(), asar = path.join(tmp(), "app.asar");
    fs.writeFileSync(asar, "one");
    const script = `import fs from "node:fs"; import { prepareBundle } from ${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)}
      const r = prepareBundle({ asar: ${JSON.stringify(asar)}, version: "1.0", cache: "cache", extract: (_, out) => fs.cpSync(${JSON.stringify(bundle)}, out, { recursive: true }) }); console.log(JSON.stringify([r.cache, r.bundle]))`;
    const r = cp.spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", cwd });
    assert.strictEqual(r.status, 0, r.stderr);
    assert.deepStrictEqual(JSON.parse(r.stdout).map((f) => [path.isAbsolute(f), fs.existsSync(f)]), [[true, true], [true, true]]);
  });

  test("reuses the app's copy and its index on warm runs, and makes each again when its source changes", async () => {
    const { prepareBundle } = await load("preview.mjs");
    const cache = path.join(tmp(), "warm-cache"), asar = path.join(tmp(), "app.asar"), bundle = fakeBundle();
    fs.writeFileSync(asar, "one");
    let copies = 0;
    const prepare = () => prepareBundle({ asar, version: "1.0", cache, extract: (_, out) => { copies++; fs.cpSync(bundle, out, { recursive: true }); } });
    const engPath = path.join(cache, "bundle", "assets", "v1", "__preview-engine.js");
    const mark = () => fs.appendFileSync(engPath, "// warm-marker\n"), isMarked = () => /warm-marker/.test(fs.readFileSync(engPath, "utf8"));
    const first = prepare();
    mark();
    prepare();
    assert.deepStrictEqual([copies, isMarked()], [1, true], "a warm run copies and locates nothing");
    fs.writeFileSync(path.join(cache, "bundle", "__preview-names.json"), JSON.stringify({ ...first.found, locatorHash: "stale" }));
    prepare();
    assert.deepStrictEqual([copies, isMarked()], [1, false], "a changed locator hash re-runs locate");
    // An update keeps the archive's path, and --cache its folder: another size or other content is another app, whatever
    // its date, and a new date alone is not.
    fs.utimesSync(asar, 1e9, 1e9);
    prepare();
    assert.strictEqual(copies, 1, "the same archive is not copied again");
    for (const [n, change] of [() => fs.writeFileSync(asar, "two!"), () => { const { atime, mtime } = fs.statSync(asar); fs.writeFileSync(asar, "six!"); fs.utimesSync(asar, atime, mtime); }].entries()) {
      mark();
      change();
      prepare();
      assert.deepStrictEqual([copies, isMarked()], [2 + n, false], "the app's new files are drawn, not the old copy");
    }
    prepare();
    assert.strictEqual(copies, 3, "and the new copy is reused");
    // A cleaner of temporary files can take part of a copy: what is left draws nothing, so it is no copy.
    const chunk = path.join(cache, "bundle", "assets", "v1", first.found.themeFile);
    fs.rmSync(chunk);
    prepare();
    assert.deepStrictEqual([copies, fs.existsSync(chunk)], [4, true], "a copy with a file missing is made again");
  });

  test("leaves a bundle folder that is not its own copy as it was", async () => {
    const { prepareBundle } = await load("preview.mjs");
    const cache = tmp(), asar = path.join(tmp(), "app.asar"), own = path.join(cache, "bundle", "index.html");
    fs.writeFileSync(asar, "one");
    fs.mkdirSync(path.dirname(own));
    fs.writeFileSync(own, "mine");
    assert.throws(() => prepareBundle({ asar, version: "1.0", cache, extract: () => assert.fail("nothing is copied") }), /is not a copy this preview made, so it stays as it is; pick another --cache folder/);
    assert.strictEqual(fs.readFileSync(own, "utf8"), "mine");
    // A folder built like the app's says nothing of who made it.
    const alike = tmp(), note = path.join(alike, "bundle", "notes.txt");
    fs.mkdirSync(path.join(alike, "bundle", "assets", "v1"), { recursive: true });
    fs.writeFileSync(note, "mine");
    assert.throws(() => prepareBundle({ asar, version: "1.0", cache: alike, extract: () => assert.fail("nothing is copied") }), /is not a copy this preview made/);
    assert.strictEqual(fs.readFileSync(note, "utf8"), "mine");
  });

  test("accepts all eight site names and parses ordered interactive flags", async () => {
    const { readInput, parseActions, SITES } = await load("preview.mjs");
    for (const site of SITES) assert.strictEqual(readInput({ site }).site, site);
    assert.throws(() => readInput({ site: "unknown" }), /--site must be/);
    assert.deepStrictEqual(parseActions(["--press", "a", "--input", "q=hi=1", "--submit", "q", "--select", "s=v", "--pointer", "0.5,0.25"]), [
      { kind: "press", key: "a" },
      { kind: "input", key: "q", value: "hi=1" },
      { kind: "submit", key: "q", value: null },
      { kind: "select", key: "s", value: "v" },
      { kind: "pointer", x: 0.5, y: 0.25 },
    ]);
  });

  test("serves its page, the bundle and the inputs, and nothing to another host or outside the bundle", async () => {
    const { startServer } = await load("preview.mjs");
    const outer = tmp();
    const bundle = path.join(outer, "bundle");
    fs.mkdirSync(bundle);
    fs.writeFileSync(path.join(bundle, "index.html"), "bundle");
    fs.writeFileSync(path.join(outer, "bundle-secret.txt"), "SECRET");
    const server = await startServer({ bundle, input: { tree: null, site: "pane" }, saveDir: tmp() });
    const { port } = server.address();
    try {
      assert.strictEqual(server.address().address, "127.0.0.1");
      assert.strictEqual((await get(port, "/index.html")).body, "bundle");
      assert.match((await get(port, "/preview.js")).body, /applyTheme/);
      assert.match((await get(port, "/leaves.mjs")).body, /undrawnLeaves/, "the page's own import is served");
      assert.match((await get(port, "/answers.mjs")).body, /settleRows/, "the page's own import is served");
      assert.strictEqual(JSON.parse((await get(port, "/__input.json")).body).site, "pane");
      assert.strictEqual((await get(port, "/__input.json", "attacker.example")).status, 403);
      assert.strictEqual((await get(port, "/..%2fbundle-secret.txt")).status, 403);
    } finally {
      server.close();
    }
  });
});

describe("leaves", () => {
  // The builder's leaf list, written by hand: one entry per Code or Markdown node, with the holder the app fills.
  const leaf = (type, filled, key) => ({ slot: "s", node: { type, props: key ? { key } : {} }, holder: { childNodes: filled ? [{}] : [] } });

  test("names each Code and Markdown leaf whose holder stayed empty, and stays quiet when each one has content", async () => {
    const { undrawnLeaves } = await load("page/leaves.mjs");
    const d = undrawnLeaves([leaf("Markdown", false), leaf("Code", true), leaf("Code", false, "diff")]);
    assert.strictEqual(d.code, "LEAF_NOT_DRAWN");
    assert.deepStrictEqual(d.leaves, [{ type: "Markdown", key: null }, { type: "Code", key: "diff" }]);
    assert.match(d.message, /^Not drawn: Markdown, Code\(diff\)\. The PNG shows the source text/);
    assert.strictEqual(undrawnLeaves([leaf("Markdown", true)]), null);
    assert.strictEqual(undrawnLeaves([]), null);
  });

  test("names every Client module of a tree, however deep, and stays quiet without one", async () => {
    const { clientsIn, undrawnClients } = await load("page/leaves.mjs");
    const client = (key) => ({ type: "Client", props: { key, module: "hooks/board.tsx" } });
    const d = undrawnClients(clientsIn({ type: "Box", children: ["text", client("a"), { type: "Box", children: [client("b")] }] }));
    assert.strictEqual(d.code, "CLIENT_NOT_DRAWN");
    assert.deepStrictEqual(d.clients.map((c) => c.key), ["a", "b"]);
    assert.match(d.message, /^Not drawn: Client\(a\) from hooks\/board\.tsx, Client\(b\) from hooks\/board\.tsx\./);
    assert.strictEqual(undrawnClients(clientsIn({ type: "Box", children: ["Client"] })), null);
    assert.strictEqual(undrawnClients(clientsIn(null)), null);
  });

  test("names every picture that shows its alt text alone, once for each reason", async () => {
    const { svgsIn, undrawnPictures } = await load("page/leaves.mjs");
    const svg = (alt) => ({ type: "Svg", props: { alt } });
    assert.deepStrictEqual(svgsIn({ type: "Box", children: ["Svg", svg("a"), { type: "Button", children: [svg("b")] }] }).map((n) => n.props.alt), ["a", "b"]);
    const told = undrawnPictures([{ type: "Svg", alt: "a", why: "Broken" }, { type: "Image", alt: "x".repeat(41), why: "No PNG" }, { type: "Svg", alt: "", why: "Broken" }]);
    assert.deepStrictEqual(told.map((d) => [d.code, d.severity, d.message]), [
      ["PICTURE_NOT_DRAWN", "error", 'Not drawn: Svg "a", Svg without alt. Only the alt text is in its place, in Desktop too. Broken'],
      ["PICTURE_NOT_DRAWN", "error", `Not drawn: Image "${"x".repeat(40)}". Only the alt text is in its place, in Desktop too. No PNG`],
    ]);
    assert.deepStrictEqual(told[0].pictures, [{ type: "Svg", alt: "a" }, { type: "Svg", alt: "" }]);
    assert.deepStrictEqual(undrawnPictures([]), []);
  });
});

const pageSource = fs.readFileSync(path.join(DIR, "page", "preview.js"), "utf8");
const pageBlock = (re) => { const m = pageSource.match(re); assert.ok(m, `page/preview.js holds no block matching ${re}`); return m[0]; };
// What a tree paints is told in page/leaves.mjs, which Node reads too, and in the page itself.
const leavesSource = fs.readFileSync(path.join(DIR, "page", "leaves.mjs"), "utf8");
const inkBlock = (re) => { const m = `${pageSource}\n${leavesSource}`.match(re); assert.ok(m, `no block matches ${re}`); return m[0].replace(/^export /, ""); };

describe("hover-card diagnostics", () => {
  // The page's diagnose(), run without a browser on stand-in children of a keyed Box in a dock pane. The fixture
  // writes by hand what the engine marks: data-hover-card-box only on a Box with position absolute, display none
  // and hover display flex (CODE 6.28899.6 and 18.19841.1).
  const elements = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "desktop-preview-hover-boxes.json"), "utf8"));
  const diagnose = new Function("box", "cs", "rgbaOf", "input", `${pageBlock(/^function diagnose\([\s\S]*?\n\}/m)}\nreturn diagnose`)(
    () => ({ x: 0, y: 0, w: 0, h: 0 }),
    (el) => el.computed,
    (c) => (c === "rgba(0, 0, 0, 0)" ? [0, 0, 0, 0] : [25, 25, 25, 1]),
    { site: "pane" });
  const codes = (name) => {
    const e = elements[name];
    const child = { ...e, hasAttribute: (a) => a in e.attributes };
    const sr = { querySelectorAll: (s) => (s === "[data-hover-box]" ? [{ children: [child] }] : []) };
    return diagnose(sr, {}, false, []).map((d) => d.code);
  };

  test("a transparent hover card fires TRANSPARENT_PANE_HOVER_CARD at rest and while hovered", () => {
    assert.deepStrictEqual(codes("cardAtRest"), ["TRANSPARENT_PANE_HOVER_CARD"]);
    assert.deepStrictEqual(codes("cardHovered"), ["TRANSPARENT_PANE_HOVER_CARD"]);
    assert.deepStrictEqual(codes("cardFilled"), []);
  });

  test("an absolute transparent meter track in a keyed Box is no hover card", () => {
    assert.deepStrictEqual(codes("meterTrack"), []);
  });

  // The same stand-ins under a band, whose cards the engine lifts to a popover: only a marked card counts as unlifted.
  const liftedCodes = (name, extra = {}) => {
    const e = elements[name];
    const child = { ...e, attributes: { ...e.attributes, ...extra }, hasAttribute: (a) => a in { ...e.attributes, ...extra } };
    const sr = { querySelectorAll: (s) => (s === "[data-hover-box]" ? [{ children: [child] }] : []) };
    return diagnose(sr, {}, true, []).map((d) => d.code);
  };

  test("a marked card that was not lifted fires UNLIFTED_HOVER_CARD; a lifted card and a meter track do not", () => {
    assert.deepStrictEqual(liftedCodes("cardAtRest"), ["UNLIFTED_HOVER_CARD"]);
    assert.deepStrictEqual(liftedCodes("cardAtRest", { popover: "manual", "data-hover-card": "b1" }), []);
    assert.deepStrictEqual(liftedCodes("meterTrack"), []);
  });

  // A selector matcher for the few shapes the page uses: comma lists, ` > ` children, `*`, [attr] and [attr*="value"].
  const node = (name, parent) => {
    const e = elements[name];
    const attributes = { ...e.attributes, style: Object.entries(e.style).map(([k, v]) => `${k}: ${v};`).join(" ") };
    return { ...e, name, attributes, parent, hasAttribute: (a) => a in attributes, matchesSeg: (seg) => seg === "*" || seg.startsWith("[") && [...seg.matchAll(/\[([\w-]+)(?:\*="([^"]*)")?\]/g)].every(([, a, v]) => a in attributes && (v === undefined || attributes[a].includes(v))) };
  };
  const query = (all, selector) => selector.split(",").flatMap((part) => {
    const [parentSeg, childSeg] = part.includes(">") ? part.split(">").map((x) => x.trim()) : [null, part.trim()];
    return all.filter((n) => n.matchesSeg(childSeg) && (parentSeg === null || (n.parent?.matchesSeg(parentSeg) ?? false)));
  });
  const page = () => {
    const holder = node("meterTrack", null);
    holder.attributes["data-hover-box"] = "";
    const kids = ["meterTrack", "cardAtRest", "cardHovered"].map((n) => node(n, holder));
    const sr = { host: { computed: { fontFamily: "" } }, querySelectorAll: (s) => query(kids, s) };
    return { kids, sr };
  };
  test("measure lists marked cards only, not a meter track", () => {
    const { kids, sr } = page();
    const measure = new Function("box", "cs", "document", "effectiveBgOf", "blendOver", "rgbaOf", "contrastRatio", `${pageBlock(/^const measure = [\s\S]*?\n\}\n/m)}\nreturn measure`)(
      () => ({ x: 0, y: 0, w: 1, h: 1 }), (el) => el.computed, { querySelectorAll: () => [] }, () => null, () => null, () => null, () => 1);
    const cards = measure(sr).hoverCards;
    assert.deepStrictEqual(cards.length, 2);
    assert.deepStrictEqual(cards.map((c) => c.open), [false, true]);
    assert.ok(kids[0].computed.position === "absolute", "the track is absolute and still not counted");
  });

  test("the crop clip widens to open marked cards only, not to a meter track", () => {
    const { sr } = page();
    const left = { meterTrack: 0, cardAtRest: 200, cardHovered: 500 };
    const win = {};
    const shadowRoot = { querySelectorAll: (s) => sr.querySelectorAll(s).map((n) => ({ computed: n.computed, getBoundingClientRect: () => ({ left: left[n.name], top: 0, right: left[n.name] + 10, bottom: 10 }) })) };
    new Function("window", "input", "document", "regionRef", "hostRef", "cs", "innerWidth", "innerHeight", "paneHeadRef", "paints", pageBlock(/^window\.__cropClip = [\s\S]*?\n\}\n/m))(
      win, { site: "pane" }, { querySelectorAll: () => [] }, { getBoundingClientRect: () => ({ left: 100, top: 0, right: 110, bottom: 10 }) }, { shadowRoot }, (el) => el.computed, 1000, 1000, null, () => false);
    assert.deepStrictEqual(win.__cropClip(), { x: 76, y: 0, width: 458, height: 34 });
  });

  test("a dock pane's picture ends at the last thing drawn in it, and other sites keep their whole box", () => {
    const at = (bottom, painted) => ({ painted, getBoundingClientRect: () => ({ left: 100, top: 0, right: 400, bottom }) });
    const height = (site, els) => {
      const win = {}, bar = at(900);
      new Function("window", "input", "document", "regionRef", "hostRef", "cs", "innerWidth", "innerHeight", "paneHeadRef", "paints", pageBlock(/^window\.__cropClip = [\s\S]*?\n\}\n/m))(
        win, { site }, { querySelectorAll: () => [], getElementById: () => bar }, at(900), { shadowRoot: { querySelectorAll: (s) => (s === "*" ? els : []) } }, () => ({}), 1000, 1000, null, (el) => el.painted);
      return win.__cropClip(24).height;
    };
    assert.strictEqual(height("pane", [at(900, false), at(60, true), at(210, true)]), 234);
    assert.strictEqual(height("pane", [at(900, true)]), 924, "a painted box as tall as the pane keeps all of it");
    assert.strictEqual(height("pane", [at(5000, true)]), 924, "what is scrolled out of the pane does not lengthen it");
    assert.strictEqual(height("pane", []), 924);
    for (const site of ["band", "footer", "rail"]) assert.strictEqual(height(site, [at(60, true)]), 924, site);
  });

  test("an element paints with its own text, a control, a fill or a border, not with what is inside it", () => {
    const paints = new Function("cs", "rgbaOf", `${pageBlock(/^const paints = [\s\S]*?\n\}\n/m)}\nreturn paints`)((el) => el.computed, (c) => [0, 0, 0, c === "none" ? 0 : 1]);
    const none = { backgroundColor: "none", borderTopWidth: "0px", borderTopColor: "red" };
    const el = (extra = {}, computed = {}) => ({ matches: () => false, childNodes: [], computed: { ...none, ...computed }, ...extra });
    assert.strictEqual(paints(el()), false);
    assert.strictEqual(paints(el({ childNodes: [{ nodeType: 1, data: undefined }, { nodeType: 3, data: "  " }] })), false);
    assert.strictEqual(paints(el({ childNodes: [{ nodeType: 3, data: "hi" }] })), true);
    assert.strictEqual(paints(el({ matches: () => true })), true);
    assert.strictEqual(paints(el({}, { backgroundColor: "red" })), true);
    assert.strictEqual(paints(el({}, { borderTopWidth: "1px" })), true);
    assert.strictEqual(paints(el({}, { borderTopWidth: "1px", borderTopColor: "none" })), false);
  });

  test("the crop clip takes in the stand-in head over a dock pane", () => {
    const win = {};
    new Function("window", "input", "document", "regionRef", "hostRef", "cs", "innerWidth", "innerHeight", "paneHeadRef", pageBlock(/^window\.__cropClip = [\s\S]*?\n\}\n/m))(
      win, { site: "pane" }, { querySelectorAll: () => [] }, { getBoundingClientRect: () => ({ left: 100, top: 100, right: 400, bottom: 300 }) }, null, (el) => el.computed, 1000, 1000,
      { getBoundingClientRect: () => ({ left: 90, top: 56, right: 410, bottom: 100 }) });
    assert.deepStrictEqual(win.__cropClip(), { x: 66, y: 32, width: 368, height: 292 });
  });
});

describe("style literals", () => {
  // A theme.style over the real app drew its plates while the preview refused every rule: Desktop's parser reads no
  // color(srgb ...), which Chromium computes for a relative-color token such as fill-ghost-hover.
  const literalColor = new Function(`${pageBlock(/^function literalColor\([\s\S]*?\n\}\n/m)}\nreturn literalColor`)();

  test("hands Desktop's style parser rgba() for a computed color(srgb ...), and other colors as they are", () => {
    assert.strictEqual(literalColor("color(srgb 0.113725 0.156863 0.152941 / 0.05)"), "rgba(29, 40, 39, 0.05)");
    assert.strictEqual(literalColor("color(srgb 1 0.5 0)"), "rgba(255, 128, 0, 1)");
    assert.strictEqual(literalColor("color(srgb 1.2 -0.1 0.5 / 0.5)"), "rgba(255, 0, 128, 0.5)");
    assert.strictEqual(literalColor("rgb(221, 232, 229)"), "rgb(221, 232, 229)");
    assert.strictEqual(literalColor(""), "");
  });
});

describe("wire verdict", () => {
  // The page's wire check, run without a browser. The stand-in validator refuses what 18.19841's refuses without a size
  // problem (a div, span or b node) and hands back the tree; the calls it gets are kept.
  const calls = [];
  const refusesTags = (arg) => {
    calls.push(arg);
    const bad = (n) => typeof n === "object" && n !== null && (["div", "span", "b"].includes(n.type) || (n.children ?? []).some(bad));
    return bad(arg.tree) ? null : { tree: arg.tree };
  };
  let checkWireTree, wireVerdict, treeToDraw, heldStill;
  before(async () => { ({ checkWireTree, wireVerdict, treeToDraw, heldStill } = await load("page/preview.js")); });

  test("a scene with motion is no still one when Desktop moves it itself, and one the preview cannot play says so in frames", () => {
    const svg = (source) => ({ type: "Svg", props: { source } }), moving = svg("<svg><animate/></svg>");
    const ask = (shapeTree, allowMotion, tree = moving) => heldStill(tree, { S: (k) => ({ backdropMovingSite: { shapeTree } })[k], markup: null, allowMotion });
    const keeps = (tree) => ({ ...tree, props: { ...tree.props, isInteractive: true } }), strips = () => svg("<svg></svg>");
    assert.strictEqual(ask(keeps, true), null);
    assert.match(ask(strips, true), /^these frames show the still copy of a scene that has motion: the preview could not play it as this Desktop build does$/);
    assert.deepStrictEqual([ask(strips, false), ask(strips, true, svg("<svg><rect/></svg>"))], [null, null]);
  });
  const verdict = (tree, validator, missing = null) => { const { parsedTree, ...info } = checkWireTree(tree, validator, true); return wireVerdict(info, missing); };
  const wide = { type: "Box", props: {}, children: Array.from({ length: 2001 }, () => "x") };
  // Hands the tree back with each Svg whose alt is empty degraded to a fragment: a stand-in rule, not 18.19841's schema,
  // which takes an empty or whitespace alt and degrades an Svg with no alt.
  const degradesBareSvg = (arg) => ({ tree: { ...arg.tree, children: arg.tree.children.map((c) => (c?.type === "Svg" && !c.props?.alt?.trim() ? { type: "fragment" } : c)) } });

  test("a small tree the validator refuses is WIRE_TREE_REFUSED, not TREE_LIMIT_EXCEEDED", () => {
    const { wire, diags } = verdict({ type: "Box", props: {}, children: [{ type: "span", props: {}, children: ["x"] }] }, refusesTags);
    assert.deepStrictEqual([diags.map((d) => d.code), diags[0].severity, wire.limitsOk, wire.accepted, "unavailable" in wire], [["WIRE_TREE_REFUSED"], "error", true, false, false]);
    assert.match(diags[0].message, /div, span or b node/);
  });

  test("a tree past the 6.28899.6 limits is TREE_LIMIT_EXCEEDED: an error when refused or unchecked, a warning when the validator accepts it", () => {
    const refused = verdict(wide, () => null).diags;
    assert.deepStrictEqual(refused.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "error"]]);
    assert.match(refused[0].message, /Desktop refused the whole wire tree/);
    const unchecked = verdict(wide, undefined, "no validator").diags;
    assert.deepStrictEqual(unchecked.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "error"]]);
    assert.match(unchecked[0].message, /only the 6\.28899\.6 limits were counted/);
    assert.doesNotMatch(unchecked[0].message, /Desktop refused|site clears/);
    const accepted = verdict(wide, refusesTags).diags;
    assert.deepStrictEqual(accepted.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "warn"]]);
    assert.match(accepted[0].message, /accepted it/);
  });

  test("an oversized tree the validator accepts also reports the node it degraded", () => {
    const tree = { type: "Box", props: {}, children: [...wide.children, { type: "Svg", props: { key: "s", source: "<svg/>", alt: "" } }] };
    const { diags } = verdict(tree, degradesBareSvg);
    assert.deepStrictEqual(diags.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "warn"], ["WIRE_NODE_DEGRADED", "error"]]);
    assert.deepStrictEqual(diags[1].degraded, [{ type: "Svg", key: "s" }]);
  });

  test("an accepted tree within the limits has no diagnostic; a degraded node is WIRE_NODE_DEGRADED", () => {
    assert.deepStrictEqual(verdict({ type: "Box", props: {}, children: ["x"] }, refusesTags).diags, []);
    const degrade = (arg) => ({ tree: { type: "Box", children: [{ type: "fragment" }] } });
    const { diags } = verdict({ type: "Box", props: {}, children: [{ type: "Svg", props: { key: "k" } }] }, degrade);
    assert.deepStrictEqual(diags.map((d) => [d.code, d.degraded]), [["WIRE_NODE_DEGRADED", [{ type: "Svg", key: "k" }]]]);
  });

  test("with no validator the report records why, and the check passes a small tree", () => {
    const why = 'anchor "parseRender" not found in wire.js';
    const { wire, diags } = verdict({ type: "Box", props: {}, children: ["x"] }, undefined, why);
    assert.deepStrictEqual([wire.unavailable, diags], [why, []]);
    assert.strictEqual(JSON.parse(JSON.stringify(wire)).unavailable, why, "the saved report keeps it");
  });

  test("draws nothing for a tree the validator refused, the parsed tree when it accepted, and the input with no validator", () => {
    const small = { type: "Box", props: {}, children: [{ type: "span", props: {}, children: ["x"] }] };
    assert.strictEqual(treeToDraw(small, checkWireTree(small, refusesTags, true)), null);
    assert.strictEqual(treeToDraw(wide, checkWireTree(wide, () => null, true)), null);
    assert.strictEqual(treeToDraw(wide, checkWireTree(wide, undefined, true)), wide);
    const ok = { type: "Box", props: {}, children: [{ type: "Svg", props: { key: "s", alt: "" } }] };
    assert.deepStrictEqual(treeToDraw(ok, checkWireTree(ok, degradesBareSvg, true)), { type: "Box", props: {}, children: [{ type: "fragment" }] });
  });

  // 18.19841's mod validator bounds a tree at 160,000 entries and depth 35, so it accepts a chain of 34 Boxes that is past
  // the 6.28899.6 depth: the installed validator decides what draws, and the 6.28899.6 figures only warn.
  test("a tree past the 6.28899.6 limits that the installed validator accepts draws, with a warning only", () => {
    let deep = { type: "Box", props: {}, children: [] };
    for (let i = 1; i < 34; i++) deep = { type: "Box", props: {}, children: [deep] };
    const checked = checkWireTree(deep, refusesTags, true);
    assert.deepStrictEqual([checked.limitsOk, checked.accepted], [false, true]);
    assert.deepStrictEqual(verdict(deep, refusesTags).diags.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "warn"]]);
    assert.strictEqual(treeToDraw(deep, checked), deep);
  });

  test("counts each Markdown pressable link and each Select option once", () => {
    const links = Array.from({ length: 1000 }, (_, i) => `https://example.com/${i}`);
    const md = { type: "Box", props: {}, children: [{ type: "Markdown", props: { text: "x", pressableLinks: links } }] };
    assert.strictEqual(checkWireTree(md).nodes, 1002);
    const options = Array.from({ length: 10 }, (_, i) => ({ value: String(i) }));
    assert.strictEqual(checkWireTree({ type: "Box", props: {}, children: [{ type: "Select", props: { key: "s", options } }] }).nodes, 12);
    const nested = checkWireTree({ type: "Box", props: {}, children: [Array.from({ length: 2001 }, () => "x")] });
    assert.strictEqual(nested.nodes, 2002);
    assert.strictEqual(nested.limitsOk, false);
  });

  test("the page reads the validator's absence from the wire copy's export, and says so on the theme-only path", () => {
    assert.match(pageSource, /const wireMissing = WireMod\?\.__parseRender \? null : /);
    assert.match(pageSource, /if \(wireMissing\) report\.wire = \{ unavailable: wireMissing \}/);
  });

  test("calls the validator as Desktop does: rewritten and hooked, no props", () => {
    calls.length = 0;
    checkWireTree({ type: "Box", props: {}, children: [] }, refusesTags, true);
    assert.deepStrictEqual([calls[0].rewritten, calls[0].hooked, calls[0].props], [true, true, {}]);
  });
});

describe("timeline", () => {
  const tree = (n) => ({ type: "Box", props: {}, children: [String(n)] });

  test("carries a frame's tree and theme forward and restarts the Svg clock when the tree changes, not when repeated", async () => {
    const { resolveTimeline } = await load("preview.mjs");
    const f = resolveTimeline({ frames: [{ t: 100, tree: tree(1) }, { t: 350, tree: tree(1) }, { t: 600, tree: { tree: tree(2) } }, { t: 900, theme: { colors: {} } }, { t: 1000 }] });
    assert.deepStrictEqual(f.map((x) => x.svgTime), [0, 250, 0, 300, 400]);
    assert.deepStrictEqual(f.map((x) => x.tree.children[0]), ["1", "1", "2", "2", "2"]);
    assert.deepStrictEqual(f.map((x) => x.theme), [null, null, null, { colors: {} }, { colors: {} }]);
  });

  test("the SMIL fixture gives the expected Svg clock per frame", async () => {
    const { readInput } = await load("preview.mjs");
    const input = readInput({ timeline: path.join(__dirname, "fixtures", "desktop-preview-smil-timeline.json") });
    assert.strictEqual(input.site, "band");
    assert.deepStrictEqual(input.frames.map((x) => x.svgTime), [0, 250, 500, 750, 1000, 1500, 0]);
  });

  test("refuses an empty list and a time that goes back", async () => {
    const { resolveTimeline } = await load("preview.mjs");
    assert.throws(() => resolveTimeline({ frames: [] }), /non-empty/);
    assert.throws(() => resolveTimeline({ frames: [{ t: 10 }, { t: 5 }] }), /frame 1/);
  });

  test("refuses a frame whose tree is no tree, and takes null for a mod that draws nothing then", async () => {
    const { resolveTimeline } = await load("preview.mjs");
    for (const bad of [{ typo: "Text" }, {}, { tree: { typo: "Text" } }]) assert.throws(() => resolveTimeline({ frames: [{ t: 0, tree: tree(1) }, { t: 200, tree: bad }] }), /frame 1: tree holds no tree; it takes a node such as/, JSON.stringify(bad));
    assert.deepStrictEqual(resolveTimeline({ frames: [{ t: 0, tree: tree(1) }, { t: 200, tree: null }] }).map((x) => x.tree?.children[0] ?? null), ["1", null]);
  });

  test("a video is made without touching a text file beside it", { skip: cp.spawnSync("ffmpeg", ["-version"]).status !== 0 && "ffmpeg is not on PATH" }, async () => {
    const { makeVideo } = await load("preview.mjs");
    const dir = tmp(), frame = path.join(dir, "frame.png"), out = path.join(dir, "video-light.mp4"), own = `${out}.txt`;
    cp.execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=red:size=16x16", "-frames:v", "1", frame]);
    fs.writeFileSync(own, "mine");
    assert.strictEqual(makeVideo([frame, frame], [0, 200], out), out);
    assert.ok(fs.statSync(out).size > 0);
    assert.deepStrictEqual([fs.readFileSync(own, "utf8"), fs.readdirSync(dir).sort()], ["mine", ["frame.png", "video-light.mp4", "video-light.mp4.txt"]]);
  });

  test("--times draws the given tree at each time with no redraw", async () => {
    const { readInput } = await load("preview.mjs");
    const file = path.join(tmp(), "tree.json");
    fs.writeFileSync(file, JSON.stringify(tree(7)));
    const input = readInput({ tree: file, times: "250,1000" });
    assert.deepStrictEqual(input.frames.map((x) => [x.t, x.svgTime, x.tree.children[0]]), [[250, 250, "7"], [1000, 1000, "7"]]);
  });

  test("--click takes x,y,tMs, an optional holdMs and an optional release point, and refuses anything else", async () => {
    const { parseClick } = await load("preview.mjs");
    assert.deepStrictEqual(parseClick("480,300,2000"), { x: 480, y: 300, t: 2000, hold: 100, upX: 480, upY: 300 });
    assert.deepStrictEqual(parseClick(" 0, 12.5 ,0,750"), { x: 0, y: 12.5, t: 0, hold: 750, upX: 0, upY: 12.5 });
    assert.deepStrictEqual(parseClick("480,300,2000,100,490,300"), { x: 480, y: 300, t: 2000, hold: 100, upX: 490, upY: 300 });
    for (const bad of ["", "1,2", "1,2,3,4,5", "1,2,3,4,5,6,7", "-1,2,3", "1,,3", "a,2,3"]) assert.throws(() => parseClick(bad), /--click takes/, bad);
  });

  // The app's rule (Desktop 6.28899.6, chunk c4dc8d9c8-*): release within 400 ms and 8 px, x and y in 1/64 of the stage.
  test("--click reports the ui.pointer click the app would send, and none for a 500 ms hold or a 10 px drag", async () => {
    const { parseClick, clickPayload } = await load("preview.mjs");
    const stage = { width: 960, height: 600 };
    const click = clickPayload(parseClick("241,151,3000,100"), stage);
    assert.deepStrictEqual(click, { data: { type: "click", x: 16 / 64, y: 16 / 64 }, why: null });
    assert.ok([click.data.x, click.data.y].every((v) => Number.isInteger(v * 64)));
    assert.deepStrictEqual(clickPayload(parseClick("240,150,3000,500"), stage), { data: null, why: "held 500 ms, over 400" });
    assert.deepStrictEqual(clickPayload(parseClick("240,150,3000,100,250,150"), stage), { data: null, why: "moved 10 px, over 8" });
    // The limits themselves still click, and the drag's x is the release point's.
    assert.deepStrictEqual(clickPayload(parseClick("240,150,3000,400,248,150"), stage).data, { type: "click", x: 17 / 64, y: 16 / 64 });
    assert.deepStrictEqual(clickPayload(parseClick("960,600,0,100"), stage).data, { type: "click", x: 1, y: 1 });
    assert.deepStrictEqual(clickPayload(parseClick("960,600,0,100,961,600"), stage), { data: null, why: "released outside the stage" });
  });

  test("the ffmpeg list holds each frame for its gap at a rate that divides every gap", async () => {
    const { concatList } = await load("preview.mjs");
    const r = concatList(["C:\\o\\a.png", "/o/b'.png", "/o/c.png"], [0, 250, 750]);
    assert.deepStrictEqual([r.fps, r.seconds], [4, 1.25]);
    const files = r.list.split("\n").filter((l) => l.startsWith("file"));
    assert.deepStrictEqual(files, ["file 'C:/o/a.png'", "file '/o/b'\\''.png'", "file '/o/b'\\''.png'", "file '/o/c.png'", "file '/o/c.png'", "file '/o/c.png'"]);
  });

  test("the server gives each frame its own input", async () => {
    const { startServer } = await load("preview.mjs");
    const server = await startServer({ bundle: tmp(), input: { site: "band", tree: null, frames: [{ t: 0, svgTime: 0, tree: tree(1) }, { t: 9, svgTime: 9, tree: tree(2) }] }, saveDir: tmp() });
    const { port } = server.address();
    try {
      const one = JSON.parse((await get(port, "/__input.json?frame=1")).body);
      assert.deepStrictEqual([one.site, one.t, one.tree.children[0], one.frames], ["band", 9, "2", undefined]);
    } finally {
      server.close();
    }
  });
});

describe("test-kit trees", () => {
  const box = (s) => ({ type: "Box", props: {}, children: [s] });
  const mark = (rec) => `MODKIT-TREE ${JSON.stringify(rec)}`;

  test("rewrites only the kit's test and describe imports, multi-line or aliased, and refuses a file without test", async () => {
    const { instrumentTest } = await load("preview.mjs");
    const src = "import type { TestBody } from 'claude-code/testing'\nimport {\n  expect,\n  describe,\n  test as it,\n} from \"claude-code/testing\"\nimport { test } from './other'\nit('x', async ($) => { await $.ui.mount({}) })\n";
    const out = instrumentTest(src);
    assert.ok(out.startsWith("import type { TestBody } from 'claude-code/testing'\nimport { expect, describe as __kitDescribe, test as __kitTest } from 'claude-code/testing'\nimport { test } from './other'\nit('x', async ($) => { await $.ui.mount({}) })\n"), out.slice(0, 300));
    assert.match(out, /\nfunction it\(name, a, b\)/);
    assert.match(out, /\nfunction describe\(name, body\)/);
    assert.doesNotMatch(instrumentTest("import { test } from 'claude-code/testing'\n"), /function describe\(/);
    assert.throws(() => instrumentTest("import * as kit from 'claude-code/testing'\nkit.test('x', () => {})"), /imports nothing named test from 'claude-code\/testing'/);
    assert.throws(() => instrumentTest("import { expect } from 'claude-code/testing'\n"), /imports nothing named test/);
  });

  test("the rewritten test prints each mount once, at unmount or at the body's end, with its describe path, and hands the engine on", async () => {
    const { instrumentTest, parseTestTrees } = await load("preview.mjs");
    const dir = tmp();
    const pkg = path.join(dir, "node_modules", "claude-code");
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "claude-code", type: "module", exports: { "./testing": "./testing.mjs" } }));
    // A stand-in kit: a frozen `$` and frozen handles, as the real kit's are (OBS 2.1.333).
    fs.writeFileSync(path.join(pkg, "testing.mjs"), `
const tests = [], prefix = []
export function describe(name, body) { prefix.push(name); try { body() } finally { prefix.pop() } }
export function test(name, a, b) { tests.push({ title: [...prefix, name].join(' > '), opts: typeof a === 'function' ? null : a, body: typeof a === 'function' ? a : b }) }
export const expect = () => {}
setTimeout(async () => {
  for (const t of tests) {
    let n = 0, ended = false
    const handle = (target) => { const k = n++; return Object.freeze({ surface: target.surface, drawn: async () => { if (ended) throw new Error('this test has ended'); if (target.props.refuse) throw new Error('no Text here'); return { type: 'Box', props: { k }, children: [target.component] } }, unmount: async () => {} }) }
    const $ = Object.freeze({ ui: Object.freeze({ mount: async (target) => { if (target.props.reject) throw new Error('cannot draw'); return handle(target) }, press: async () => 'pressed' }), turn: Object.freeze({ start: async () => 'started' }) })
    console.log('RUN ' + t.title + ' ' + JSON.stringify(t.opts))
    const ms = t.opts?.timeoutMs ?? 5000
    let timer
    try { await Promise.race([t.body($, 'on'), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timed out after ' + ms + ' ms')), ms) })]); console.log('PASS ' + t.title) } catch (e) { console.log('FAIL ' + t.title + ': ' + e.message) } finally { clearTimeout(timer); ended = true }
  }
}, 0)
`);
    const file = path.join(dir, "view.test.mjs");
    fs.writeFileSync(file, instrumentTest(`import { describe, test as it, expect } from 'claude-code/testing'
describe('group', () => {
  it('two mounts', async ($, on) => {
    const a = await $.ui.mount({ plugin: 'p', surface: 'desktop', component: 'Pane', props: { placement: 'rail' }, requestId: 'r1' })
    await a.unmount()
    await $.ui.mount({ plugin: 'p', surface: 'terminal', component: 'AbovePrompt', props: {} })
    if (await $.ui.press({}) !== 'pressed' || await $.turn.start({}) !== 'started' || on !== 'on') throw new Error('the engine was not handed on')
  })
})
it('fails after a mount', { timeoutMs: 60000 }, async ($) => {
  await $.ui.mount({ plugin: 'p', surface: 'desktop', component: 'ToolUse', props: { refuse: true } })
  await $.ui.mount({ plugin: 'p', surface: 'desktop', component: 'AbovePrompt', props: { reject: true } })
})
it('hangs past its limit', { timeoutMs: 700 }, async ($) => {
  await $.ui.mount({ plugin: 'p', surface: 'desktop', component: 'AbovePrompt', props: {} })
  await new Promise(() => {})
})
it('settles after its limit', { timeoutMs: 700 }, async ($) => {
  await $.ui.mount({ plugin: 'p', surface: 'desktop', component: 'SessionMode', props: {} })
  await new Promise((ok) => setTimeout(ok, 1000))
})
`));
    const out = cp.execFileSync(process.execPath, [file], { encoding: "utf8" });
    const lines = out.trim().split(/\r?\n/).map((l) => (l.startsWith("MODKIT-TREE ") ? JSON.parse(l.slice(12)) : l.startsWith("MODKIT-STEP ") ? { step: JSON.parse(l.slice(12)) } : l));
    const rec = (id, test, component, surface, rest) => ({ id, test, component, surface, requestId: null, placement: null, anchoredEdges: null, ...rest });
    const band = { type: "Box", props: { k: 1 }, children: ["AbovePrompt"] };
    assert.deepStrictEqual(lines, [
      "RUN group > two mounts null",
      { ...rec(0, "group > two mounts", "Pane", "desktop", { open: true }), requestId: "r1", placement: "rail" },
      { ...rec(0, "group > two mounts", "Pane", "desktop", { tree: { type: "Box", props: { k: 0 }, children: ["Pane"] } }), requestId: "r1", placement: "rail" },
      rec(1, "group > two mounts", "AbovePrompt", "terminal", { open: true }),
      // The stand-in's `on` is no function, so no theme hook is registered; the turn.start call is a step.
      { step: { step: 0, test: "group > two mounts", trigger: "turn.start", detail: null, trees: [{ mount: 1, component: "AbovePrompt", surface: "terminal", requestId: null, placement: null, anchoredEdges: null, changed: false, tree: band }], themes: [] } },
      rec(1, "group > two mounts", "AbovePrompt", "terminal", { tree: band }),
      "PASS group > two mounts",
      'RUN fails after a mount {"timeoutMs":60000}',
      rec(2, "fails after a mount", "ToolUse", "desktop", { open: true }),
      rec(3, "fails after a mount", "AbovePrompt", "desktop", { refused: "cannot draw" }),
      rec(2, "fails after a mount", "ToolUse", "desktop", { refused: "no Text here" }),
      "FAIL fails after a mount: cannot draw",
      'RUN hangs past its limit {"timeoutMs":700}',
      rec(4, "hangs past its limit", "AbovePrompt", "desktop", { open: true }),
      rec(4, "hangs past its limit", "AbovePrompt", "desktop", { tree: { type: "Box", props: { k: 0 }, children: ["AbovePrompt"] }, early: true }),
      "FAIL hangs past its limit: timed out after 700 ms",
      'RUN settles after its limit {"timeoutMs":700}',
      rec(5, "settles after its limit", "SessionMode", "desktop", { open: true }),
      rec(5, "settles after its limit", "SessionMode", "desktop", { tree: { type: "Box", props: { k: 0 }, children: ["SessionMode"] }, early: true }),
      "FAIL settles after its limit: timed out after 700 ms",
    ]);
    const { items, skipped } = parseTestTrees(out);
    assert.deepStrictEqual(items.map((i) => [i.n, i.site, i.test, i.early ?? false]), [[0, "rail", "group > two mounts", false], [1, "band", "hangs past its limit", true], [2, "footer", "settles after its limit", true]]);
    assert.deepStrictEqual(skipped.map((s) => s.reason), ["surface terminal: the preview draws Desktop only", "refused: no Text here", "refused: cannot draw"]);
  });

  test("the rewritten test emits one step per trigger call with the open trees, the theme calls and the asked rows", async () => {
    const { instrumentTest, parseTestSteps } = await load("preview.mjs");
    const dir = tmp();
    const pkg = path.join(dir, "node_modules", "claude-code");
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "claude-code", type: "module", exports: { "./testing": "./testing.mjs" } }));
    // A stand-in kit shaped as the 2.1.333 one was seen: a frozen `$`, an `on` whose first-registered hook of an event
    // is outermost, a bottom that throws "no implementation", a turn.step stream with no `result`, and a stand-in mod
    // whose hooks call $.theme.set and $.theme.clear and catch what they throw.
    fs.writeFileSync(path.join(pkg, "testing.mjs"), `
const tests = []
export function test(name, body) { tests.push({ name, body }) }
setTimeout(async () => {
  for (const t of tests) {
    const hooks = {}
    const on = (ev, a, b) => { (hooks[ev] ??= []).push(typeof a === 'function' ? a : b) }
    const chain = (ev, e) => { const list = hooks[ev] ?? []; const run = (i, x) => i < list.length ? Promise.resolve(list[i]({}, x, (y) => run(i + 1, y))) : Promise.reject(new Error('no implementation for ' + ev)); return run(0, e) }
    let note = 'idle'
    const theme = async (op, args) => { try { await chain('theme.' + op, args) } catch {} }
    const $ = Object.freeze({
      session: Object.freeze({ compact: async (e) => { note = 'compact'; await theme('set', { colors: { dark: { 'surface-0': '#000000' } } }); return e.skip ? { skip: 'off' } : { messages: e.messages } }, end: async () => { await theme('clear', {}); return { sessionId: 's' } } }),
      turn: Object.freeze({ start: async (e) => { note = 'turn ' + e.text; return { turnId: e.turnId } }, step: () => (async function* () { note = 'step'; yield { kind: 'text', index: 0, text: 'hi' } })() }),
      tool: Object.freeze({ call: async () => { throw new Error('tool refused') } }),
      classic: Object.freeze({ SessionStart: async () => ({}) }),
      ui: Object.freeze({
        mount: async (target) => { if (target.props.themed) await theme('set', { colors: {} }); return Object.freeze({ drawn: async () => ({ type: 'Box', props: {}, children: [note] }), unmount: async () => {} }) },
        render: async (e) => { if (e.requestId === 'bad') throw new Error('no Text here'); return e.requestId === 'r1' ? { type: 'Box', props: {}, children: ['folded'] } : { type: 'engine', ref: 1 } },
      }),
    })
    try { await t.body($, on); console.log('PASS ' + t.name) } catch (e) { console.log('FAIL ' + t.name + ': ' + e.message) }
  }
}, 0)
`);
    const file = path.join(dir, "fire.test.mjs");
    fs.writeFileSync(file, instrumentTest(`import { test } from 'claude-code/testing'
test('fires', async ($, on) => {
  on('theme.set', () => ({ value: { isDrawn: true, requestId: 'theme' } }))
  await $.ui.mount({ surface: 'desktop', component: 'AbovePrompt', props: {} })
  if ((await $.turn.start({ text: 'hello', turnId: 't1' })).turnId !== 't1') throw new Error('the result was not handed on')
  await $.classic.SessionStart({ source: 'clear' })
  await $.session.compact({ trigger: 'manual', messages: [] })
  await $.session.end({ reason: 'clear' })
  await $.tool.call({ tool: 'Bash' }).then(() => { throw new Error('the refusal was not handed on') }, () => {})
  await $.ui.render({ surface: 'desktop', component: 'AssistantMessage', requestId: 'r1', props: { text: 'Done.' } })
  await $.ui.render({ surface: 'desktop', component: 'AssistantMessage', requestId: 'r2', props: { text: 'Next.' } })
  await $.ui.render({ surface: 'desktop', component: 'ToolUse', requestId: 'bad', props: {} }).catch(() => {})
  const chunks = []
  for await (const c of $.turn.step({ turnId: 't1', index: 0 })) chunks.push(c.text)
  if (chunks.join() !== 'hi') throw new Error('the stream was not relayed')
  $.turn.step({ turnId: 't2', index: 1 })
})
test('outside', async ($) => {
  await $.ui.mount({ surface: 'desktop', component: 'AbovePrompt', props: { themed: true } })
  await $.session.compact({ trigger: 'auto', messages: [], skip: true })
})
`));
    const out = cp.execFileSync(process.execPath, [file], { encoding: "utf8" });
    assert.match(out, /PASS fires/);
    assert.match(out, /PASS outside/);
    const recs = out.split(/\r?\n/).filter((l) => l.startsWith("MODKIT-STEP ")).map((l) => JSON.parse(l.slice(12)));
    const brief = (r) => [r.trigger, r.detail, r.refused ?? null, r.unsettled ?? false, r.skip ?? null, r.trees.map((t) => [t.changed, t.tree.children[0]]), r.themes.map((th) => [th.op, th.refused ?? th.result]), (r.rows ?? []).map((w) => [w.requestId, w.refused ?? w.tree.type])];
    assert.deepStrictEqual(recs.map(brief), [
      ["turn.start", null, null, false, null, [[true, "turn hello"]], [], []],
      ["classic.SessionStart", "clear", null, false, null, [[false, "turn hello"]], [], []],
      ["session.compact", "manual", null, false, null, [[true, "compact"]], [["set", { isDrawn: true, requestId: "theme" }]], []],
      ["session.end", "clear", null, false, null, [[false, "compact"]], [["clear", "no implementation for theme.clear"]], []],
      ["tool.call", "Bash", "tool refused", false, null, [[false, "compact"]], [], []],
      ["ui.render", "AssistantMessage r1", null, false, null, [[false, "compact"]], [], [["r1", "Box"]]],
      ["ui.render", "AssistantMessage r2", null, false, null, [[false, "compact"]], [], [["r2", "engine"]]],
      ["ui.render", "ToolUse bad", "no Text here", false, null, [[false, "compact"]], [], [["bad", "no Text here"]]],
      ["turn.step", null, null, false, null, [[true, "step"]], [], []],
      ["turn.step", null, null, true, null, [], [], []],
      ["outside a trigger", null, null, false, null, [], [["set", "no implementation for theme.set"]], []],
      ["session.compact", "auto", null, false, "off", [[true, "compact"]], [["set", "no implementation for theme.set"]], []],
    ]);
    assert.deepStrictEqual(recs[2].themes[0].args, { colors: { dark: { "surface-0": "#000000" } } });
    const { steps, items, warnings } = parseTestSteps(out, 3);
    assert.deepStrictEqual(warnings, []);
    assert.deepStrictEqual(steps.map((s) => [s.n, s.trigger, s.effect]), [
      [0, "turn.start", ["band"]], [1, "classic.SessionStart", "none"], [2, "session.compact", ["band", "theme"]], [3, "session.end", "none"],
      [4, "tool.call", "none"], [5, "ui.render", ["transcript"]], [6, "ui.render", ["transcript"]], [7, "ui.render", ["transcript"]],
      [8, "turn.step", ["band"]], [9, "turn.step", "none"], [10, "outside a trigger", "none"], [11, "session.compact", ["band"]],
    ]);
    assert.deepStrictEqual(items.map((i) => [i.n, i.step, i.site]), [[3, 0, "band"], [4, 2, "band"], [5, 2, "theme"], [6, 5, "transcript"], [7, 6, "transcript"], [8, 7, "transcript"], [9, 8, "band"], [10, 11, "band"]]);
    assert.deepStrictEqual(steps[1].unchanged, ["band (AbovePrompt)"]);
    assert.strictEqual(items[0].theme, undefined, "no theme before the mod set one");
    assert.deepStrictEqual([items[1].theme, items[2].theme, items[6].theme], Array(3).fill({ colors: { dark: { "surface-0": "#000000" } } }));
    assert.deepStrictEqual(items[5].rows.map((r) => [r.native ?? r.component, r.requestId, r.state]), [["compaction", "compaction-2", "not asked"], ["AssistantMessage", "r1", "drawn"], ["AssistantMessage", "r2", "drawn"], ["ToolUse", "bad", "native"]]);
    assert.deepStrictEqual(steps[7].rows, [{ component: "ToolUse", requestId: "bad", state: "native", unanswered: "refused: no Text here" }]);
    assert.match(steps[6].notes.join("\n"), /hands back only the engine node/);
    assert.match(steps[9].notes.join("\n"), /had not settled/);
    assert.ok(steps[9].unsettled);
    assert.ok(!items.some((i) => i.step === 11 && i.rows), "a compaction that was skipped adds no row");
  });

  test("reads step records into steps and the items each adds", async () => {
    const { parseTestSteps, stepLine } = await load("preview.mjs");
    const step = (rec) => `MODKIT-STEP ${JSON.stringify({ trees: [], themes: [], ...rec })}`;
    const band = (changed, s) => ({ mount: 0, component: "AbovePrompt", surface: "desktop", requestId: null, placement: null, anchoredEdges: null, changed, tree: box(s) });
    const term = { mount: 1, component: "AbovePrompt", surface: "terminal", changed: true, tree: box("t") };
    const set = (args, result = { isDrawn: true, requestId: "theme" }) => ({ op: "set", args, result });
    const row = (requestId, tree, component = "AssistantMessage") => ({ component, requestId, props: { text: requestId }, ...(typeof tree === "string" ? { refused: tree } : { tree }) });
    const text = [
      step({ step: 0, test: "a", trigger: "turn.start", detail: null, trees: [band(true, "1"), term] }),
      step({ step: 1, test: "a", trigger: "session.compact", detail: "manual", trees: [band(false, "1")], themes: [set({ colors: { dark: {} } })] }),
      step({ step: 2, test: "a", trigger: "session.end", detail: "clear", trees: [band(false, "1")], themes: [{ op: "clear", result: { isDrawn: true, requestId: "theme" } }] }),
      step({ step: 3, test: "a", trigger: "classic.PostCompact", detail: "auto", themes: [{ op: "set", args: { colors: {} }, refused: "no implementation for theme.set" }, set({ colors: { light: {} } }, { isDrawn: false, reason: "off" })] }),
      step({ step: 4, test: "a", trigger: "session.compact", detail: "auto", skip: "kept" }),
      'noise MODKIT-STEP {"step":',
      step({ step: 5, test: "a", trigger: "ui.render", detail: "AssistantMessage x", rows: [row("x", "no Text here")] }),
      step({ step: 6, test: "a", trigger: "ui.render", detail: "AssistantMessage y", rows: [row("y", "no Text here")] }),
      step({ step: 7, test: "a", trigger: "ui.render", detail: "AssistantMessage z", rows: [row("z", box("z"))] }),
      step({ step: 8, test: "b", trigger: "session.compact", detail: "plugin", themes: [set({ backdrop: { scene: "rain" } })] }),
      step({ step: 9, test: "b", trigger: "ui.render", detail: "ToolUse w", rows: [row("w", { type: "engine", ref: 1 }, "ToolUse")] }),
      step({ step: 10, test: "b", trigger: "turn.step", detail: null, unsettled: true, early: true }),
      step({ step: 10, test: "b", trigger: "turn.step", detail: null, trees: [band(true, "2")] }),
      "MODKIT-STEP " + JSON.stringify({ test: "c", warning: "its theme calls are not recorded: no on" }),
    ].join("\r\n");
    const { steps, items, warnings } = parseTestSteps(text, 5);
    assert.strictEqual(warnings.length, 2);
    assert.match(warnings[0], /^line 6 of the test run's output is not a step record, so it was skipped/);
    assert.strictEqual(warnings[1], "c: its theme calls are not recorded: no on");
    assert.deepStrictEqual(steps.map((s) => [s.n, s.trigger, s.effect]), [
      [0, "turn.start", ["band"]], [1, "session.compact", ["band", "theme"]], [2, "session.end", ["band", "theme"]], [3, "classic.PostCompact", "none"],
      [4, "session.compact", "none"], [5, "ui.render", ["transcript"]], [6, "ui.render", ["transcript"]], [7, "ui.render", ["transcript"]],
      [8, "session.compact", ["theme"]], [9, "ui.render", ["transcript"]], [10, "turn.step", ["band"]],
    ]);
    assert.deepStrictEqual(items.map((i) => i.n), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    const theme = (s) => items.find((i) => i.step === s && i.site === "theme").theme;
    assert.deepStrictEqual([theme(1), theme(2)], [{ colors: { dark: {} } }, null]);
    assert.ok(items.filter((i) => i.step === 2).every((i) => "theme" in i && i.theme === null), "a cleared theme reaches each item of its step as null");
    assert.deepStrictEqual(steps[3].themes, [{ op: "set", keys: ["colors"], refused: "no implementation for theme.set" }, { op: "set", keys: ["colors"], result: { isDrawn: false, reason: "off" } }]);
    // Two rows with no answer before any accepted one: Desktop asks that component no more, so the third is native too.
    assert.deepStrictEqual(items.find((i) => i.step === 7).rows.map((r) => [r.requestId, r.state]), [["compaction-1", "not asked"], ["x", "native"], ["y", "native"], ["z", "drawn"]]);
    assert.deepStrictEqual(steps[7].rows, [{ component: "AssistantMessage", requestId: "z", state: "native", unanswered: "not asked: two rows of its component had no answer before any answer was accepted" }]);
    assert.match(steps[8].notes.join("\n"), /scene rain: the Backdrop tree is not asked under --test/);
    const w = items.find((i) => i.step === 9).rows.at(-1);
    // The kit's engine root keeps its ref, 1 for a pass (HARNESS 2.1.341), which Desktop 18.57950 draws (CODE `sN`).
    assert.deepStrictEqual([w.state, w.tree, w.props], ["drawn", { type: "engine", ref: 1 }, { text: "w" }]);
    assert.ok(!items.some((i) => i.step === 4), "a skipped compaction adds no row and no item");
    assert.ok(!steps[10].unsettled, "the settled record replaces the early one, in its place");
    assert.strictEqual(stepLine(steps[3]), "step 3 classic.PostCompact (auto) in a: no visible effect");
    assert.strictEqual(stepLine({ ...steps[1], refused: "x", unsettled: true }), "step 1 session.compact (manual) in a: band, theme; refused: x; unsettled");
  });

  test("draws a run that mounts nothing but fires a trigger, and refuses one that does neither", async () => {
    const { testItems } = await load("preview.mjs");
    const step = { n: 0, test: "t", trigger: "session.compact", effect: ["theme"] };
    assert.deepStrictEqual(testItems({ items: [], steps: [step], stepItems: [{ n: 0, site: "theme" }], exit: 0, output: "" }), [{ n: 0, site: "theme" }]);
    assert.deepStrictEqual(testItems({ items: [], steps: [{ ...step, effect: "none" }], stepItems: [], exit: 0, output: "" }), []);
    assert.throws(() => testItems({ items: [], steps: [], stepItems: [], exit: 1, output: "(fail) t" }), /mounted no tree the preview draws and fired no trigger \(claude plugin test exited 1\):\n\(fail\) t/);
  });

  test("records the placement a redraw gives, so the tree draws at its last seat", async () => {
    const { instrumentTest, parseTestTrees } = await load("preview.mjs");
    const dir = tmp();
    const pkg = path.join(dir, "node_modules", "claude-code");
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "claude-code", type: "module", exports: { "./testing": "./testing.mjs" } }));
    fs.writeFileSync(path.join(pkg, "testing.mjs"), `
const tests = []
export function test(name, body) { tests.push({ name, body }) }
setTimeout(async () => {
  for (const t of tests) {
    const $ = Object.freeze({ ui: Object.freeze({ mount: async (target) => { let props = target.props; return Object.freeze({ drawn: async () => ({ type: 'Box', props: { seat: props.placement }, children: [] }), redraw: async (next) => { if (next) props = next }, unmount: async () => {} }) } }) })
    await t.body($)
  }
}, 0)
`);
    const file = path.join(dir, "seat.test.mjs");
    fs.writeFileSync(file, instrumentTest(`import { test } from 'claude-code/testing'
test('moves to the rail', async ($) => {
  const h = await $.ui.mount({ surface: 'desktop', component: 'Pane', props: { placement: 'dock' } })
  await h.redraw({ placement: 'widget', anchoredEdges: [] })
})
test('redraws with the same props', async ($) => {
  const h = await $.ui.mount({ surface: 'desktop', component: 'Pane', props: { placement: 'rail' } })
  await h.redraw()
})
`));
    const { items } = parseTestTrees(cp.execFileSync(process.execPath, [file], { encoding: "utf8" }));
    assert.deepStrictEqual(items.map((i) => [i.test, i.site, i.tree.props.seat]), [["moves to the rail", "rail", "widget"], ["redraws with the same props", "rail", "rail"]]);
  });

  test("maps each component to its preview site", async () => {
    const { siteOf } = await load("preview.mjs");
    assert.deepStrictEqual(
      [["Pane", "dock"], ["Pane", "rail"], ["Pane", undefined], ["Pane", "widget"], ["Pane", "inline"], ["AbovePrompt"], ["SessionMode"], ["AssistantMessage"], ["ToolUse"], ["UserMessage"], ["Theme"]].map(([component, placement]) => siteOf({ component, placement })),
      ["pane", "rail", "pane", null, null, "band", "footer", "message", "tool", null, null],
    );
    // A widget with no anchored edge sits in the session rail (2.1.332 types); in a corner it is the small form.
    assert.deepStrictEqual(
      [[], ["bottom", "right"], ["right"], null, "bottom"].map((anchoredEdges) => siteOf({ component: "Pane", placement: "widget", anchoredEdges })),
      ["rail", null, null, null, null],
    );
    assert.strictEqual(siteOf({ component: "Pane", placement: "dock", anchoredEdges: [] }), "pane");
  });

  test("keeps desktop trees in order and names why every other mount is not drawn", async () => {
    const { parseTestTrees } = await load("preview.mjs");
    const text = [
      "hooks/view.test.tsx:",
      mark({ test: "a", component: "AbovePrompt", surface: "desktop", tree: box("1") }),
      `  ${mark({ test: "b", component: "Pane", surface: "terminal", tree: box("2") })}`,
      mark({ test: "c", component: "UserMessage", surface: "desktop", tree: box("3") }),
      mark({ test: "d", component: "Pane", surface: "desktop", refused: "a div is no element" }),
      mark({ test: "e", component: "Pane", surface: "desktop", placement: "rail", tree: box("5") }),
      mark({ id: 7, test: "f", component: "Pane", surface: "desktop", placement: "widget", open: true }),
      mark({ id: 7, test: "f", component: "Pane", surface: "desktop", placement: "widget", tree: box("6") }),
      mark({ id: 8, test: "g", component: "AbovePrompt", surface: "desktop", open: true }),
      mark({ id: 9, test: "h", component: "ToolUse", surface: "desktop", open: true }),
      mark({ id: 9, test: "h", component: "ToolUse", surface: "desktop", tree: box("8"), early: true }),
      mark({ id: 9, test: "h", component: "ToolUse", surface: "desktop", tree: box("9") }),
      mark({ id: 9, test: "h", component: "ToolUse", surface: "desktop", open: true }),
      "(pass) a",
    ].join("\r\n");
    const { items, skipped } = parseTestTrees(text);
    assert.deepStrictEqual(items.map((i) => [i.n, i.test, i.site, i.tree.children[0], i.early ?? false]), [[0, "a", "band", "1", false], [1, "e", "rail", "5", false], [2, "h", "tool", "9", false]]);
    assert.deepStrictEqual(skipped.map((s) => [s.test, s.reason]), [["b", "surface terminal: the preview draws Desktop only"], ["c", "component UserMessage has no preview site"], ["d", "refused: a div is no element"], ["f", "Pane placement widget has no preview site"], ["g", "not read: the test stopped before its tree was read"]]);
    assert.deepStrictEqual(parseTestTrees(text).warnings, []);
  });

  test("skips a marked line that is not a tree record with a warning, and keeps every other tree", async () => {
    const { parseTestTrees } = await load("preview.mjs");
    const r = parseTestTrees([mark({ test: "a", component: "AbovePrompt", surface: "desktop", tree: box("1") }), 'log MODKIT-TREE {"test":', mark({ test: "b", component: "Pane", surface: "desktop", placement: "widget", anchoredEdges: [], tree: box("2") })].join("\n"));
    assert.deepStrictEqual(r.items.map((i) => [i.test, i.site]), [["a", "band"], ["b", "rail"]]);
    assert.strictEqual(r.warnings.length, 1);
    assert.match(r.warnings[0], /^line 2 of the test run's output is not a tree record, so it was skipped/);
  });

  test("clears only the trees, reports and sheet an earlier --test run left", async () => {
    const { clearTestShots } = await load("preview.mjs");
    const dir = tmp(), foreign = tmp();
    const saved = JSON.stringify({ mode: "light", site: "band", steps: [], diagnostics: [] });
    const stale = ["tree-0000-light.png", "tree-0000-light.json", "tree-0012-dark.png", "tree-0012-dark.json", "tree-0000-pair.png", "contact-sheet.html", "contact-sheet.png", "contact-sheet-2.png", "trees.json"];
    const kept = ["preview-light.png", "frame-0000-light.png", "notes.txt", "tree.json", "tree-0099-light.png"];
    for (const f of [...stale, ...kept]) fs.writeFileSync(path.join(dir, f), f.endsWith("t.json") || f.endsWith("k.json") ? saved : "x");
    clearTestShots(dir);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), kept.sort());
    // A person's own file by one of those names, in a folder this preview never wrote to.
    for (const f of ["trees.json", "contact-sheet.html", "tree-0000-light.json"]) fs.writeFileSync(path.join(foreign, f), "[]");
    clearTestShots(foreign);
    assert.strictEqual(fs.readdirSync(foreign).length, 3);
    clearTestShots(path.join(dir, "none"));
  });

  test("runs claude plugin test on a copy holding only the rewritten test, and removes the copy", async () => {
    const { runTestTrees } = await load("preview.mjs");
    const root = tmp();
    const mod = path.join(root, "my mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.mkdirSync(path.join(mod, "hooks", "lib"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "fixture mod" }));
    const original = "import { test } from 'claude-code/testing'\ntest('x', async ($) => {})\n";
    fs.writeFileSync(path.join(mod, "hooks", "view.test.tsx"), original);
    fs.writeFileSync(path.join(mod, "hooks", "other.test.ts"), "import { test } from 'claude-code/testing'\n");
    fs.writeFileSync(path.join(mod, "hooks", "lib", "deep.test.tsx"), "import { test } from 'claude-code/testing'\n");
    const log = path.join(root, "log.json");
    const cli = path.join(root, "cli.js");
    fs.writeFileSync(cli, `
const fs = require("node:fs"), path = require("node:path");
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
const dir = process.argv[4];
const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\\.test\\.tsx?$/.test(f)).map((f) => f.split(path.sep).join("/"));
fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify({ argv: process.argv.slice(2), cwd: fs.realpathSync(process.cwd()), copyParent: fs.realpathSync(path.dirname(dir)), files, source: fs.readFileSync(path.join(dir, files[0]), "utf8") }));
console.log("hooks/view.test.tsx:\\n(fail) x");
console.error(${JSON.stringify(mark({ test: "x", component: "AbovePrompt", surface: "desktop", tree: box("1") }))});
console.error("noise");
console.error(${JSON.stringify(mark({ test: "x", component: "Pane", surface: "mobile", tree: box("2") }))});
console.log(${JSON.stringify(`MODKIT-STEP ${JSON.stringify({ step: 0, test: "x", trigger: "session.compact", detail: "manual", trees: [], themes: [{ op: "set", args: { colors: {} }, result: { isDrawn: true, requestId: "theme" } }] })}`)});
console.log("MODKIT-STEP {");
process.exit(1);
`);
    const r = await runTestTrees({ testFile: path.join(mod, "hooks", "view.test.tsx"), command: [process.execPath, cli] });
    assert.deepStrictEqual([r.cli, r.exit, r.items.map((i) => i.site), r.skipped.map((s) => s.reason)], ["9.9.9 (stub)", 1, ["band"], ["surface mobile: the preview draws Desktop only"]]);
    assert.deepStrictEqual([r.steps.map((s) => [s.trigger, s.effect]), r.stepItems.map((i) => [i.n, i.site])], [[["session.compact", ["theme"]]], [[1, "theme"]]]);
    assert.match(r.warnings.join("\n"), /not a step record/);
    assert.match(r.output, /\(fail\) x/);
    assert.doesNotMatch(r.output, /MODKIT-TREE|MODKIT-STEP/);
    const seen = JSON.parse(fs.readFileSync(log, "utf8"));
    assert.deepStrictEqual(seen.argv.slice(0, 2), ["plugin", "test"]);
    assert.deepStrictEqual(seen.files, ["hooks/view.test.tsx"]);
    assert.match(seen.source, /test as __kitTest/);
    assert.strictEqual(seen.cwd, seen.copyParent, "the CLI runs in the temporary folder that holds the copy");
    assert.strictEqual(path.basename(seen.argv[2]), "my mod", "the copy keeps the mod folder's name, which a test may map paths through");
    assert.strictEqual(fs.existsSync(seen.argv[2]), false, "the copy is removed afterwards");
    assert.strictEqual(fs.readFileSync(path.join(mod, "hooks", "view.test.tsx"), "utf8"), original, "the mod's own test is untouched");
    assert.ok(fs.existsSync(path.join(mod, "hooks", "other.test.ts")) && fs.existsSync(path.join(mod, "hooks", "lib", "deep.test.tsx")), "only the copy loses its other tests");
    // A folder that is a link leads out of the mod: its tests stay whole, the one that runs and the ones the copy drops.
    const shared = path.join(root, "shared");
    fs.mkdirSync(shared);
    for (const f of ["view.test.tsx", "other.test.ts"]) fs.writeFileSync(path.join(shared, f), original);
    fs.symlinkSync(shared, path.join(mod, "hooks", "linked"), "junction");
    fs.symlinkSync(mod, path.join(mod, "hooks", "loop"), "junction");
    const l = await runTestTrees({ testFile: path.join(mod, "hooks", "linked", "view.test.tsx"), command: [process.execPath, cli] });
    assert.strictEqual(l.exit, 1);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(log, "utf8")).files, ["hooks/linked/view.test.tsx"]);
    assert.deepStrictEqual(fs.readdirSync(shared).map((f) => [f, fs.readFileSync(path.join(shared, f), "utf8") === original]).sort(), [["other.test.ts", true], ["view.test.tsx", true]]);
    const loose = path.join(tmp(), "loose.test.ts");
    fs.writeFileSync(loose, original);
    await assert.rejects(async () => runTestTrees({ testFile: loose, command: [process.execPath, cli] }), /inside a mod folder/);
    await assert.rejects(async () => runTestTrees({ testFile: path.join(mod, ".claude-plugin", "plugin.json"), command: [process.execPath, cli] }), /takes a \*\.test\.ts or \*\.test\.tsx file/);
  });

  test("the copy of a mod ends, whatever folder a link of it points back at", async () => {
    // No link here goes to the drive's root: a broken rule would copy the whole drive. The rule itself is asked instead.
    const { liesIn } = await load("preview.mjs");
    const at = (...p) => path.join(path.parse(__dirname).root, ...p);
    assert.deepStrictEqual([[at("a", "mod"), at()], [at("a", "mod"), at("a")], [at("a"), at("a")], [at("a", "..b"), at("a")]].map((p) => liesIn(...p)), [true, true, true, true]);
    assert.deepStrictEqual([[at("a"), at("a", "mod")], [at("a", "mod-2"), at("a", "mod")], [at(), at("a")]].map((p) => liesIn(...p)), [false, false, false]);
    const root = tmp(), mod = path.join(root, "mod"), copy = path.join(root, "copy"), shared = path.join(root, "shared");
    for (const d of [path.join(mod, "assets"), path.join(mod, "a"), path.join(mod, "b"), shared]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "x.txt"), ""); }
    for (const [to, from] of [[path.join(mod, "assets"), "assets/again"], [path.join(mod, "b"), "a/to-b"], [path.join(mod, "a"), "b/to-a"], [root, "up"], [shared, "shared"], [shared, "a/shared"]]) fs.symlinkSync(to, path.join(mod, from), "junction");
    const script = `import { copyMod } from ${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)}; copyMod(${JSON.stringify(mod)}, ${JSON.stringify(copy)})`;
    const r = cp.spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 60000 });
    assert.strictEqual(r.status, 0, r.stderr || "it never ended");
    const files = fs.readdirSync(copy, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(copy, path.join(e.parentPath, e.name)).split(path.sep).join("/")).sort();
    assert.deepStrictEqual(files, ["a/shared/x.txt", "a/to-b/x.txt", "a/x.txt", "assets/x.txt", "b/to-a/shared/x.txt", "b/to-a/x.txt", "b/x.txt", "shared/x.txt"]);
  });

  test("stops a test run past its time limit with every process it started on Windows", { skip: process.platform !== "win32" && "the process-tree kill is the Windows path" }, async () => {
    const { runTestTrees } = await load("preview.mjs");
    const root = tmp();
    const mod = path.join(root, "mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "hang" }));
    fs.writeFileSync(path.join(mod, "view.test.ts"), "import { test } from 'claude-code/testing'\n");
    const pidFile = path.join(root, "child.pid");
    const cli = path.join(root, "cli.js");
    fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
// Detached, so Node's own job object does not end it with the stub, as nothing ends what a real CLI starts.
const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", detached: true });
require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
setInterval(() => {}, 1000);
`);
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    let pid = null;
    try {
      await assert.rejects(async () => runTestTrees({ testFile: path.join(mod, "view.test.ts"), command: [process.execPath, cli], timeoutMs: 3000 }), /no exit within 3 s/);
      pid = Number(fs.readFileSync(pidFile, "utf8"));
      for (let i = 0; i < 20 && alive(pid); i++) await new Promise((ok) => setTimeout(ok, 100));
      assert.strictEqual(alive(pid), false, "the process the CLI started is stopped too");
    } finally {
      if (pid && alive(pid)) process.kill(pid);
    }
  });

  test("stops a test run past its time limit with its whole process group on POSIX (CI runs Linux)", { skip: process.platform === "win32" && "the process-group kill is the POSIX path" }, async () => {
    const { runTestTrees } = await load("preview.mjs");
    const root = tmp();
    const mod = path.join(root, "mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "hang" }));
    fs.writeFileSync(path.join(mod, "view.test.ts"), "import { test } from 'claude-code/testing'\n");
    const pidFile = path.join(root, "child.pid");
    const cli = path.join(root, "cli.js");
    fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
// Not detached, so it stays in the CLI's process group, as a real CLI's test workers do.
const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
setInterval(() => {}, 1000);
`);
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    let pid = null;
    try {
      await assert.rejects(async () => runTestTrees({ testFile: path.join(mod, "view.test.ts"), command: [process.execPath, cli], timeoutMs: 3000 }), /no exit within 3 s/);
      pid = Number(fs.readFileSync(pidFile, "utf8"));
      for (let i = 0; i < 20 && alive(pid); i++) await new Promise((ok) => setTimeout(ok, 100));
      assert.strictEqual(alive(pid), false, "the process the CLI started is stopped with it");
    } finally {
      if (pid && alive(pid)) process.kill(pid);
    }
  });

  for (const sig of ["SIGTERM", "SIGHUP", "SIGQUIT"]) test(`a ${sig} during a test run stops its whole process group and removes its temp copy on POSIX (CI runs Linux)`, { skip: process.platform === "win32" && `Windows delivers no ${sig} a handler can catch` }, async () => {
    const root = tmp();
    const temp = path.join(root, "temp");
    fs.mkdirSync(temp);
    const mod = path.join(root, "mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "hang" }));
    fs.writeFileSync(path.join(mod, "view.test.ts"), "import { test } from 'claude-code/testing'\n");
    const pidFile = path.join(root, "child.pid");
    const cli = path.join(root, "cli.js");
    fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
setInterval(() => {}, 1000);
`);
    const driver = path.join(root, "driver.mjs");
    fs.writeFileSync(driver, `
const { runTestTrees } = await import(${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)});
await runTestTrees({ testFile: ${JSON.stringify(path.join(mod, "view.test.ts"))}, command: [process.execPath, ${JSON.stringify(cli)}], timeoutMs: 60000 }).catch(() => {});
`);
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const run = cp.spawn(process.execPath, [driver], { stdio: "ignore", env: { ...process.env, TMPDIR: temp } });
    const exited = new Promise((ok) => run.on("exit", (code) => ok(code)));
    let pid = null;
    try {
      const read = () => Number(fs.existsSync(pidFile) && fs.readFileSync(pidFile, "utf8")) || null;
      for (let i = 0; i < 100 && !read(); i++) await new Promise((ok) => setTimeout(ok, 100));
      pid = read();
      assert.ok(pid, "the CLI started its child");
      const roots = fs.readdirSync(temp).filter((f) => f.startsWith(`mod-kit-preview-${run.pid}-`));
      assert.strictEqual(roots.length, 1, "the run made its parent temp folder");
      assert.strictEqual(fs.readdirSync(path.join(temp, roots[0])).filter((f) => f.startsWith("mod-kit-preview-run-")).length, 1, "the run made its temp copy");
      run.kill(sig);
      assert.strictEqual(await exited, 128 + os.constants.signals[sig], `the run ends with 128 plus ${sig}'s number`);
      for (let i = 0; i < 20 && alive(pid); i++) await new Promise((ok) => setTimeout(ok, 100));
      assert.strictEqual(alive(pid), false, "the process the CLI started is stopped with it");
      assert.deepStrictEqual(fs.readdirSync(temp), [], "the temp copy is removed");
    } finally {
      if (run.exitCode === null) run.kill("SIGKILL");
      if (pid && alive(pid)) process.kill(pid);
    }
  });

  test("a second signal while a test run stops leaves its handlers in place, and the run ends once without returning", async () => {
    const root = tmp();
    const temp = path.join(root, "temp");
    fs.mkdirSync(temp);
    const mod = path.join(root, "mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "hang" }));
    fs.writeFileSync(path.join(mod, "view.test.ts"), "import { test } from 'claude-code/testing'\n");
    const started = path.join(root, "started");
    const cli = path.join(root, "cli.js");
    fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
require("node:fs").writeFileSync(${JSON.stringify(started)}, "1");
setInterval(() => {}, 1000);
`);
    // The signals are emitted in the driver, so the handlers run alike on every platform, and process.exit only records.
    const driver = path.join(root, "driver.mjs");
    fs.writeFileSync(driver, `
import fs from "node:fs";
const { runTestTrees } = await import(${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)});
const exit = process.exit.bind(process), exits = [], sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
process.exit = (code) => { exits.push(code); };
let settled = false;
runTestTrees({ testFile: ${JSON.stringify(path.join(mod, "view.test.ts"))}, command: [process.execPath, ${JSON.stringify(cli)}], timeoutMs: 60000 }).then(() => { settled = true; }, () => { settled = true; });
for (let i = 0; i < 100 && !fs.existsSync(${JSON.stringify(started)}); i++) await sleep(100);
process.emit("SIGINT", "SIGINT");
const listeners = process.listenerCount("SIGINT");
process.emit("SIGINT", "SIGINT");
for (let i = 0; i < 100 && !exits.length; i++) await sleep(100);
await sleep(1000);
console.log(JSON.stringify({ listeners, exits, settled }));
exit(0);
`);
    const r = cp.spawnSync(process.execPath, [driver], { encoding: "utf8", timeout: 60000, env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp } });
    assert.strictEqual(r.status, 0, r.stderr);
    const { listeners, exits, settled } = JSON.parse(r.stdout.trim().split("\n").pop());
    assert.ok(listeners > 0, "the SIGINT handler is still registered while the first signal's cleanup runs");
    assert.deepStrictEqual(exits, [128 + os.constants.signals.SIGINT], "the run ends once, with the first signal's code");
    assert.strictEqual(settled, false, "a stopped run neither returns nor throws, so its caller does nothing more before the exit");
    assert.deepStrictEqual(fs.readdirSync(temp), [], "the temp copy is removed");
  });

  test("a test run returns its result when a process it left behind still holds its temp copy, in a mod-kit-preview-run- folder", async () => {
    const { runTestTrees } = await load("preview.mjs");
    const { removeDir } = await load("capture.mjs");
    const root = tmp();
    const mod = path.join(root, "mod");
    fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
    fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "held" }));
    fs.writeFileSync(path.join(mod, "view.test.ts"), "import { test } from 'claude-code/testing'\n");
    const log = path.join(root, "log.json");
    const cli = path.join(root, "cli.js");
    // The CLI leaves a process whose working folder is the run's temp folder, which Windows will not delete while it runs.
    fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
const child = require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore", detached: true });
child.unref();
require("node:fs").writeFileSync(${JSON.stringify(log)}, JSON.stringify({ pid: child.pid, work: process.cwd() }));
`);
    let seen = null;
    try {
      const r = await runTestTrees({ testFile: path.join(mod, "view.test.ts"), command: [process.execPath, cli] });
      seen = JSON.parse(fs.readFileSync(log, "utf8"));
      assert.strictEqual(r.exit, 0, "the run's own result comes back, not the failed removal");
      assert.match(path.basename(seen.work), /^mod-kit-preview-run-/);
    } finally {
      seen ??= fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, "utf8")) : null;
      if (seen) {
        try { process.kill(seen.pid); } catch {}
        await removeDir(seen.work, 5000);
      }
    }
  });

  test("the server gives each tree its own input and serves only the sheet and PNGs from the save folder", async () => {
    const { startServer } = await load("preview.mjs");
    const saveDir = tmp();
    fs.writeFileSync(path.join(saveDir, "contact-sheet.html"), "SHEET");
    fs.writeFileSync(path.join(saveDir, "tree-0000-light.png"), "PNG");
    fs.writeFileSync(path.join(saveDir, "trees.json"), "{}");
    fs.mkdirSync(path.join(saveDir, "sub"));
    fs.writeFileSync(path.join(saveDir, "sub", "a.png"), "PNG");
    const rows = [{ n: 0, component: "AssistantMessage", requestId: "r1", props: { text: "a" }, state: "drawn", tree: box("r") }];
    const items = [{ n: 0, site: "band", tree: box("0") }, { n: 1, site: "rail", tree: box("1") }, { n: 2, step: 0, site: "transcript", tree: null, rows }, { n: 3, step: 1, site: "theme", tree: null, theme: null }, { n: 4, step: 1, site: "band", tree: box("4"), theme: { colors: { dark: {} } } }];
    const server = await startServer({ bundle: tmp(), input: { site: "band", tree: null, theme: { colors: { light: {} } }, items }, saveDir, pages: new Map([["tree-0000-pair.html", "PAIR"]]) });
    const { port } = server.address();
    try {
      const one = JSON.parse((await get(port, "/__input.json?item=1")).body);
      assert.deepStrictEqual([one.site, one.tree.children[0], one.items, one.theme], ["rail", "1", undefined, { colors: { light: {} } }]);
      const transcript = JSON.parse((await get(port, "/__input.json?item=2")).body);
      assert.deepStrictEqual([transcript.site, transcript.tree, transcript.rows, transcript.theme], ["transcript", null, rows, { colors: { light: {} } }]);
      const cleared = JSON.parse((await get(port, "/__input.json?item=3")).body);
      assert.deepStrictEqual([cleared.site, cleared.tree, cleared.theme, "rows" in cleared], ["theme", null, null, false]);
      assert.deepStrictEqual(JSON.parse((await get(port, "/__input.json?item=4")).body).theme, { colors: { dark: {} } });
      const plain = JSON.parse((await get(port, "/__input.json")).body);
      assert.deepStrictEqual([plain.site, plain.tree, plain.items], ["band", null, undefined]);
      assert.strictEqual((await get(port, "/__out/contact-sheet.html")).body, "SHEET");
      assert.strictEqual((await get(port, "/__out/tree-0000-pair.html")).body, "PAIR");
      assert.strictEqual((await get(port, "/__out/tree-0000-light.png")).body, "PNG");
      for (const p of ["/__out/trees.json", "/__out/sub/a.png", "/__out/sub%2fa.png", "/__out/..%2ftrees.json", "/__out/none.png"]) assert.strictEqual((await get(port, p)).status, 404, p);
      assert.strictEqual((await get(port, "/__out/contact-sheet.html", "attacker.example")).status, 403);
    } finally {
      server.close();
    }
  });

  test("each mode prints its diagnostics, or none, so a clean run says so", async () => {
    const { diagnosticsLine } = await load("preview.mjs");
    assert.strictEqual(diagnosticsLine("light", []), "diagnostics light: none");
    assert.strictEqual(diagnosticsLine("dark", undefined), "diagnostics dark: none");
    assert.strictEqual(diagnosticsLine("dark", [{ code: "TOUCHING_BUTTONS", message: "a and b touch" }, { code: "ZERO_SIZE_ELEMENT", message: "z" }]), "diagnostics dark: TOUCHING_BUTTONS (a and b touch); ZERO_SIZE_ELEMENT (z)");
  });

  test("the light-and-dark page shows each PNG once, fitted side by side, and crops to them", async () => {
    const { pairPage } = await load("preview.mjs");
    const html = pairPage(["preview-light.png", "preview-dark.png"]);
    assert.deepStrictEqual([...html.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]), ["preview-light.png", "preview-dark.png"]);
    assert.match(html, /max-width:calc\(\(100vw - 16px\) \/ 2\)/);
    assert.match(html, /window\.__cropClip = /);
    assert.match(html, /window\.__done = true/);
    assert.doesNotMatch(pairPage(['a"<b>.png']), /<b>|"<b/);
  });

  test("the contact sheet escapes names, shows each mode's PNG and lists what was not drawn", async () => {
    const { contactSheet } = await load("preview.mjs");
    const html = contactSheet({ test: "a<b>.test.tsx", desktop: "1.0", cli: "2.0", modes: ["light", "dark"], items: [{ n: 0, site: "band", component: "AbovePrompt", test: "x & <y>", files: { light: "tree-0000-light.png", dark: "tree-0000-dark.png" }, status: { light: "ok", dark: "timeout" }, diagnostics: { light: ["LOW_CONTRAST_TEXT"], dark: [] } }], skipped: [{ component: "Pane", surface: "terminal", test: "z", reason: "surface terminal: the preview draws Desktop only" }] });
    assert.match(html, /x &amp; &lt;y&gt;/);
    assert.match(html, /<title>a&lt;b&gt;\.test\.tsx<\/title>/);
    assert.doesNotMatch(html, /<y>|a<b>/);
    assert.match(html, /<img src="tree-0000-light\.png"[^>]*>[\s\S]*<img src="tree-0000-dark\.png"/);
    assert.match(html, /light · LOW_CONTRAST_TEXT/);
    assert.match(html, /dark · timeout/);
    assert.match(html, /<li>Pane on terminal · z: surface terminal: the preview draws Desktop only<\/li>/);
    assert.match(html, /window\.__done = true/, "the capture waits for the sheet's load");
    assert.doesNotMatch(html, /Steps/, "a run without steps has no Steps section");
  });

  test("the contact sheet lists each step in order, with its theme calls, rows, PNGs or no visible effect", async () => {
    const { contactSheet } = await load("preview.mjs");
    const files = (n) => ({ light: `tree-000${n}-light.png`, dark: `tree-000${n}-dark.png` });
    const items = [
      { n: 0, site: "band", component: "AbovePrompt", test: "t", files: files(0) },
      { n: 1, step: 0, site: "theme", component: "Theme", test: "t", files: files(1) },
      { n: 2, step: 1, site: "transcript", component: "transcript", test: "t", files: files(2) },
    ];
    const steps = [
      { n: 0, test: "t", trigger: "session.compact", detail: "<auto> & co", items: [1], unchanged: ["band (AbovePrompt)"], themes: [{ op: "set", keys: ["colors"], result: { isDrawn: true, requestId: "theme" } }, { op: "clear", refused: "no implementation for theme.clear" }], rows: [], notes: [], effect: ["theme"] },
      { n: 1, test: "t", trigger: "ui.render", detail: "AssistantMessage r1", items: [2], unchanged: [], themes: [], rows: [{ component: "AssistantMessage", requestId: "r1", state: "drawn" }], notes: [], effect: ["transcript"] },
      { n: 2, test: "x & <y>", trigger: "turn.start", detail: null, items: [], unchanged: [], themes: [], rows: [], notes: ["the call had not settled when the test ended"], effect: "none", unsettled: true },
    ];
    const html = contactSheet({ test: "a.test.ts", desktop: "1.0", cli: "2.0", modes: ["light", "dark"], items, skipped: [], steps });
    const at = (s) => html.indexOf(s);
    assert.ok(at("0 · band (AbovePrompt)") < at(">Steps<") && at(">Steps<") < at("0 · session.compact") && at("0 · session.compact") < at("1 · ui.render") && at("1 · ui.render") < at("2 · turn.start"), "mounts first, then the steps in order");
    assert.match(html, /0 · session\.compact \(&lt;auto&gt; &amp; co\) · t/);
    assert.match(html, /2 · turn\.start · x &amp; &lt;y&gt;/);
    assert.doesNotMatch(html, /<auto>|<y>/);
    assert.match(html, /<li>theme\.set colors: answered \{&quot;isDrawn&quot;:true,&quot;requestId&quot;:&quot;theme&quot;\}<\/li>/);
    assert.match(html, /<li>theme\.clear: refused: no implementation for theme\.clear<\/li>/);
    assert.match(html, /<li>unchanged: band \(AbovePrompt\)<\/li>/);
    assert.match(html, /<li>row AssistantMessage r1: drawn<\/li>/);
    assert.match(html, /<h3>1 · theme<\/h3><div class="row"><figure><figcaption>light<\/figcaption><img src="tree-0001-light\.png"/);
    assert.match(html, /<h3>2 · transcript<\/h3>/);
    assert.match(html, /<li>the call had not settled when the test ended<\/li><li>no visible effect<\/li>/);
    assert.strictEqual(html.match(/tree-0001-light\.png/g).length, 1, "a step's item is drawn under its step only");
  });

  test("a whole-document shot is taken in bands no taller than 4,096 px", async () => {
    const { slices } = await load("capture.mjs");
    assert.deepStrictEqual(slices(1200), [{ y: 0, height: 1200 }]);
    assert.deepStrictEqual(slices(4096), [{ y: 0, height: 4096 }]);
    assert.deepStrictEqual(slices(30020), [0, 4096, 8192, 12288, 16384, 20480, 24576, 28672].map((y) => ({ y, height: Math.min(4096, 30020 - y) })));
    assert.deepStrictEqual(slices(0), [{ y: 0, height: 0 }]);
  });

  test("a browser that never says it exited holds the result back about 5 s, then lets this process end", async () => {
    const { stopBrowser } = await load("capture.mjs");
    const victim = cp.spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    const gone = new Promise((ok) => victim.once("exit", ok));
    let released = 0;
    const from = Date.now();
    await stopBrowser({ pid: victim.pid, exitCode: null, signalCode: null, once() {}, unref() { released++; }, kill(s) { victim.kill(s); } }, tmp());
    const took = Date.now() - from;
    assert.ok(took >= 4000 && took < 9000, `${took} ms`);
    assert.strictEqual(released, 1);
    await gone;
  });

  // On a busy computer taskkill took 48 s, and the pictures waited for it although they were ready (OBS). The stand-in
  // does nothing until the program is gone, so only the preview itself can have ended it. Then it ends another program,
  // as a late taskkill would when Windows has given the number to that one.
  test("a taskkill that hangs is not waited for, the program is ended all the same, and no other one is", { skip: process.platform !== "win32" && "only Windows stops a process with taskkill", timeout: 60000 }, async (t) => {
    const { killTree } = await load("capture.mjs");
    const [victim, other] = [0, 1].map(() => cp.spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }));
    t.after(() => { victim.kill(); other.kill(); });
    const [gone, otherGone] = [victim, other].map((p) => new Promise((ok) => p.once("exit", ok)));
    const alive = () => { try { return process.kill(victim.pid, 0); } catch { return false; } };
    const bin = tmp(), { PATH, NODE_OPTIONS } = process.env, { spawn } = cp;
    fs.copyFileSync(process.execPath, path.join(bin, "taskkill.exe"));
    const hang = `const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); for (;;) { try { process.kill(+process.argv.at(-1), 0) } catch { break } await wait(100) } await wait(10000); process.kill(${other.pid}); process.exit()`;
    let standIn, wasLeft;
    try {
      Object.assign(process.env, { PATH: bin, NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(hang)}` });
      cp.spawn = (...args) => (standIn = spawn(...args));
      syncBuiltinESMExports();
      killTree(victim);
      wasLeft = alive();
    } finally {
      cp.spawn = spawn;
      syncBuiltinESMExports();
      process.env.PATH = PATH;
      if (NODE_OPTIONS === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = NODE_OPTIONS;
    }
    assert.ok(wasLeft, "it went on at once: the program was still there, and was ended later");
    await gone;
    // It ends when the preview stops it, or on its own once it has ended the other program.
    standIn.ref();
    if (standIn.exitCode === null && standIn.signalCode === null) await new Promise((ok) => standIn.once("exit", ok));
    const isKept = await Promise.race([otherGone.then(() => false), new Promise((ok) => setTimeout(ok, 1000, true))]);
    assert.ok(isKept, "the other program goes on");
  });

  test("a taskkill that is not there, or that Windows cannot start, leaves no program running", { skip: process.platform !== "win32" && "only Windows stops a process with taskkill", timeout: 60000 }, async (t) => {
    const { killTree } = await load("capture.mjs");
    const { PATH } = process.env;
    for (const isThere of [false, true]) {
      const victim = cp.spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
      t.after(() => victim.kill());
      const gone = new Promise((ok) => victim.once("exit", ok));
      const bin = tmp();
      if (isThere) fs.writeFileSync(path.join(bin, "taskkill.exe"), "not a program");
      try { process.env.PATH = bin; killTree(victim); } finally { process.env.PATH = PATH; }
      await gone;
    }
  });

  test("stopping the browser deletes its profile once a process that outlived it lets go of the folder", async () => {
    const { stopBrowser } = await load("capture.mjs");
    const profile = tmp();
    // The stand-in browser leaves a process whose working folder is the profile, which Windows will not delete while
    // it runs, and exits at once, so no kill reaches that process.
    const browser = cp.spawn(process.execPath, ["-e", `require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 2000)"], { cwd: ${JSON.stringify(profile)}, stdio: "ignore", detached: true }).unref()`], { stdio: "ignore" });
    await new Promise((ok) => browser.once("exit", ok));
    await stopBrowser(browser, profile);
    assert.strictEqual(fs.existsSync(profile), false, "the profile is deleted");
  });

  test("tempDir puts every folder under one parent per process and sweeps only dead-PID parent folders", () => {
    const root = tmp();
    const sandbox = path.join(root, "tmp");
    fs.mkdirSync(sandbox);
    const deadPid = cp.spawnSync(process.execPath, ["-e", ""]).pid;
    assert.ok(deadPid);
    const deadDir = path.join(sandbox, `mod-kit-preview-${deadPid}-abc123`);
    fs.mkdirSync(path.join(deadDir, "nested"), { recursive: true });
    fs.writeFileSync(path.join(deadDir, "nested", "a.txt"), "stale");
    const aliveDir = path.join(sandbox, `mod-kit-preview-${process.pid}-def456`);
    fs.mkdirSync(aliveDir);
    const epermDir = path.join(sandbox, "mod-kit-preview-777777-eperm1");
    fs.mkdirSync(epermDir);
    const deadFile = path.join(sandbox, `mod-kit-preview-${deadPid}-file01`);
    fs.writeFileSync(deadFile, "keep");
    const legacy = ["mod-kit-preview-browser-aaaaaa", "mod-kit-preview-run-bbbbbb", "mod-kit-preview-plugin-cccccc", "mod-kit-preview-shader-dddddd", "mod-kit-preview-test-eeeeee", "mod-kit-desktop-preview"].map((n) => path.join(sandbox, n));
    for (const d of legacy) fs.mkdirSync(d);
    const driver = path.join(root, "sweep-driver.mjs");
    fs.writeFileSync(driver, `
import path from "node:path";
const origKill = process.kill.bind(process);
process.kill = (pid, sig) => {
  if (pid === 777777 && sig === 0) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
  return origKill(pid, sig);
};
const { tempDir } = await import(${JSON.stringify(pathToFileURL(path.join(DIR, "capture.mjs")).href)});
const a = tempDir("mod-kit-preview-browser-");
const b = tempDir("mod-kit-preview-run-");
console.log(JSON.stringify({ pid: process.pid, a, b, parentA: path.dirname(a), parentB: path.dirname(b) }));
`);
    const r = cp.spawnSync(process.execPath, [driver], { encoding: "utf8", env: { ...process.env, TMPDIR: sandbox, TEMP: sandbox, TMP: sandbox } });
    assert.strictEqual(r.status, 0, r.stderr);
    const info = JSON.parse(r.stdout.trim());
    assert.strictEqual(info.parentA, info.parentB, "every temp folder in one process shares one parent");
    assert.match(path.basename(info.parentA), new RegExp(`^mod-kit-preview-${info.pid}-[A-Za-z0-9]{6}$`));
    assert.strictEqual(fs.existsSync(info.parentA), false, "the parent folder is removed when the process exits");
    assert.strictEqual(fs.existsSync(deadDir), false, "a dead-PID parent folder is swept at start");
    assert.strictEqual(fs.existsSync(aliveDir), true, "an alive-PID parent folder stays");
    assert.strictEqual(fs.existsSync(epermDir), true, "a folder whose PID check returns EPERM stays");
    assert.strictEqual(fs.existsSync(deadFile), true, "a non-directory entry stays");
    for (const d of legacy) assert.strictEqual(fs.existsSync(d), true, `legacy folder stays: ${path.basename(d)}`);
  });

  test("fetchPlugin and fetchShader survive a busy temp copy without masking the real error", async () => {
    const { fetchPlugin, fetchShader } = await load("preview.mjs");
    const { removeDir } = await load("capture.mjs");
    const fixture = path.join(__dirname, "fixtures", "desktop-preview-shader");
    const root = tmp();
    // A CLI that fails and leaves a process in the temp folder. It waits until that process says it runs: Windows lets a
    // folder go when the process started in it has not opened it yet.
    const failing = (kind) => {
      const [log, ready, cli] = ["held.json", "ready", "fail.js"].map((f) => path.join(root, `${kind}-${f}`));
      const holder = `require("node:fs").writeFileSync(${JSON.stringify(ready)}, ""); setTimeout(() => {}, 30000)`;
      fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
const fs = require("node:fs");
const child = require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(holder)}], { stdio: "ignore", detached: true });
child.unref();
fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify({ pid: child.pid, work: process.cwd() }));
while (!fs.existsSync(${JSON.stringify(ready)})) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
console.error("${kind} init failed");
process.exit(1);
`);
      return [log, cli];
    };
    const [pluginLog, pluginCli] = failing("plugin");
    const [shaderLog, shaderCli] = failing("shader");
    try {
      await assert.rejects(() => fetchPlugin({ pluginDir: fixture, command: [process.execPath, pluginCli] }), /plugin init failed/);
      await assert.rejects(() => fetchShader({ pluginDir: fixture, command: [process.execPath, shaderCli] }), /shader init failed/);
      if (process.platform === "win32") {
        for (const f of [pluginLog, shaderLog]) assert.strictEqual(fs.existsSync(JSON.parse(fs.readFileSync(f, "utf8")).work), true, "the held temp folder really was busy during cleanup");
      }
    } finally {
      for (const f of [pluginLog, shaderLog]) {
        if (!fs.existsSync(f)) continue;
        const held = JSON.parse(fs.readFileSync(f, "utf8"));
        try { process.kill(held.pid); } catch {}
        await removeDir(held.work, 5000);
      }
    }
  });

  test("stopBrowser, killTree and onSignal check liveness before killing an already-exited or reused PID", async () => {
    const { stopBrowser, killTree } = await load("capture.mjs");
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== "ESRCH"; } };
    const victim = cp.spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    const root = tmp();
    let detachedPid = null;
    try {
      const profile = tmp();
      await stopBrowser({ pid: victim.pid, exitCode: 0, signalCode: null, once() {} }, profile);
      assert.strictEqual(fs.existsSync(profile), false, "the profile is still deleted");
      assert.strictEqual(alive(victim.pid), true, "stopBrowser never kills a reused PID whose child already exited");
      killTree({ pid: victim.pid, exitCode: null, signalCode: "SIGTERM" });
      assert.strictEqual(alive(victim.pid), true, "killTree never kills a child that already exited by signal");

      const deadPid = cp.spawnSync(process.execPath, ["-e", ""]).pid;
      const probes = [];
      const origKill = process.kill.bind(process);
      let killCalled = false;
      process.kill = (pid, sig) => { probes.push([pid, sig]); return origKill(pid, sig); };
      try {
        killTree({ pid: deadPid, exitCode: null, signalCode: null, kill() { killCalled = true; } });
      } finally {
        process.kill = origKill;
      }
      assert.deepStrictEqual(probes, [[deadPid, 0]], "killTree probes liveness with signal 0 when exitCode is still null");
      assert.strictEqual(killCalled, false, "killTree does not kill a dead PID");

      // onSignal when p already exited while a detached child still holds stdout open: p is left alone and work is removed.
      const temp = path.join(root, "temp");
      fs.mkdirSync(temp);
      const mod = path.join(root, "mod");
      fs.mkdirSync(path.join(mod, ".claude-plugin"), { recursive: true });
      fs.writeFileSync(path.join(mod, ".claude-plugin", "plugin.json"), JSON.stringify({ name: "exited" }));
      fs.writeFileSync(path.join(mod, "view.test.ts"), "import { test } from 'claude-code/testing'\n");
      const infoFile = path.join(root, "exited.json");
      const cli = path.join(root, "cli-exit.js");
      fs.writeFileSync(cli, `
if (process.argv.includes("--version")) { console.log("9.9.9 (stub)"); process.exit(0); }
const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { cwd: ${JSON.stringify(root)}, stdio: ["ignore", 1, "ignore"], detached: process.platform === "win32" });
child.unref();
require("node:fs").writeFileSync(${JSON.stringify(infoFile)}, JSON.stringify({ cliPid: process.pid, childPid: child.pid }));
process.exit(0);
`);
      const driver = path.join(root, "signal-driver.mjs");
      fs.writeFileSync(driver, `
import fs from "node:fs";
const { runTestTrees } = await import(${JSON.stringify(pathToFileURL(path.join(DIR, "preview.mjs")).href)});
const exit = process.exit.bind(process), exits = [], sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== "ESRCH"; } };
process.exit = (code) => { exits.push(code); };
runTestTrees({ testFile: ${JSON.stringify(path.join(mod, "view.test.ts"))}, command: [process.execPath, ${JSON.stringify(cli)}], timeoutMs: 60000 }).catch(() => {});
let info = null;
while (!info || alive(info.cliPid)) { // empty while the CLI writes it
  info = JSON.parse(fs.existsSync(${JSON.stringify(infoFile)}) && fs.readFileSync(${JSON.stringify(infoFile)}, "utf8") || "null");
  await sleep(50);
}
await sleep(100);
process.emit("SIGINT", "SIGINT");
for (let i = 0; i < 100 && !exits.length; i++) await sleep(50);
console.log(JSON.stringify({ exits, childAlive: alive(info.childPid) }));
exit(0);
`);
      const r = cp.spawnSync(process.execPath, [driver], { encoding: "utf8", timeout: 60000, env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp } });
      if (fs.existsSync(infoFile)) detachedPid = JSON.parse(fs.readFileSync(infoFile, "utf8")).childPid;
      assert.strictEqual(r.status, 0, r.stderr);
      const out = JSON.parse(r.stdout.trim().split("\n").pop());
      assert.deepStrictEqual(out.exits, [128 + os.constants.signals.SIGINT]);
      assert.strictEqual(out.childAlive, true, "onSignal skips killing an already-exited child's process group/tree");
      assert.deepStrictEqual(fs.readdirSync(temp), [], "onSignal still cleans up the temp copy and parent folder");
    } finally {
      if (victim.exitCode === null) victim.kill("SIGKILL");
      if (detachedPid && alive(detachedPid)) { try { process.kill(detachedPid); } catch {} }
    }
  });

  test("the page asks for its tree by item and saves under tree-<n>-<mode>", () => {
    assert.match(pageSource, /itemNo !== null \? `\/__input\.json\?item=\$\{itemNo\}`/);
    assert.match(pageSource, /itemNo !== null \? `tree-\$\{itemNo\.padStart\(4, '0'\)\}`/);
  });

  test("--test refuses another input flag and runs only with --shots", () => {
    const script = path.join(DIR, "preview.mjs");
    const run = (...args) => cp.spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    const a = run("--test", "x.test.tsx", "--plugin", "m", "--shots", "o");
    assert.deepStrictEqual([a.status, a.stderr.trim()], [2, "--test takes no --plugin: the test decides each tree and its site"]);
    const b = run("--test", "x.test.tsx");
    assert.match(b.stderr, /--test needs --shots <dir>/);
    assert.strictEqual(b.status, 2);
    const c = run("--test", "x.test.tsx", "--rows", "r.json", "--shots", "o");
    assert.deepStrictEqual([c.status, c.stderr.trim()], [2, "--test takes no --rows: the test decides each tree and its site"]);
  });
});

describe("transcript rows", () => {
  const rowsModule = () => load("rows.mjs");
  // A synthetic session, shaped like the records tests/transcript_rows.test.js uses.
  const asst = (uuid, content) => ({ uuid, type: "assistant", message: { role: "assistant", content } });
  const user = (uuid, content, extra) => ({ uuid, type: "user", message: { role: "user", content }, ...extra });
  const call = (id, name) => ({ type: "tool_use", id, name, input: { file_path: `${id}.js` } });
  const field = (n, bytes) => Buffer.concat([Buffer.from([n * 8 + 2, bytes.length]), bytes]);
  const narration = (text) => ({ type: "thinking", thinking: text, signature: field(2, field(1, field(8, Buffer.from("narration")))).toString("base64") });
  const SESSION = [
    { type: "api-request", n: 1 },
    { type: "attachment", attachment: { type: "hook_success", hookName: "SessionStart" } },
    user("p1", "first prompt"),
    user("m1", "meta text", { isMeta: true }),
    asst("a1", [{ type: "thinking", thinking: "weighing", signature: "s" }, { type: "text", text: "Reading two files." }]),
    asst("a2", [call("t1", "Read"), { type: "text", text: " " }, call("t2", "Grep")]),
    user("r1", [{ type: "tool_result", tool_use_id: "t1", content: "one" }], { toolUseResult: { file: "one" } }),
    user("r2", [{ type: "tool_result", tool_use_id: "t2", content: "bad", is_error: true }]),
    asst("a3", [narration("Checking the fixture next.")]),
    asst("a4", [call("t3", "Bash")]),
    user("r3", [{ type: "tool_result", tool_use_id: "t3", content: "ok" }]),
    asst("a5", [{ type: "text", text: "Done." }, { type: "text", text: "Also this." }]),
    user("i1", "[Request interrupted by user]"),
    { type: "system", subtype: "compact_boundary" },
    user("s1", "summary", { isCompactSummary: true }),
    { type: "attachment", attachment: { type: "queued_command", prompt: "later" } },
    user("p2", [{ type: "text", text: "second prompt" }]),
    asst("a6", [{ type: "text", text: "Second reply." }]),
  ].map((r) => JSON.stringify(r)).join("\n") + "\nnot json\n";

  test("builds the rows of a session in order, with the transcript counter's rules", async () => {
    const { rowsFromJsonl } = await rowsModule();
    const rows = rowsFromJsonl(SESSION);
    assert.deepStrictEqual(rows.map((r) => [r.n, r.component ?? r.native, r.requestId]), [
      [0, "hookNotice", "line2-hook"],
      [1, "UserMessage", "p1-0"],
      [2, "AssistantMessage", "a1-1"],
      [3, "ToolUse", "t1"],
      [4, "ToolUse", "t2"],
      [5, "ToolGroup", "group:t1"],
      [6, "narration", "a3-0"],
      [7, "ToolUse", "t3"],
      [8, "ToolResult", "t3"],
      [9, "AssistantMessage", "a5-0"],
      [10, "AssistantMessage", "a5-1"],
      [11, "compaction", "line14-compaction"],
      [12, "UserMessage", "line16-0"],
      [13, "UserMessage", "p2-0"],
      [14, "AssistantMessage", "a6-0"],
    ]);
    assert.deepStrictEqual(rows[1].props, { text: "first prompt", origin: { kind: "composer" }, isExpanded: true });
    assert.deepStrictEqual([rows[2], rows[9], rows[10], rows[14]].map((r) => r.props.isFirstOfReply), [true, false, false, true]);
    assert.deepStrictEqual(rows[3].props, { tool_use_id: "t1", tool: "Read", input: { file_path: "t1.js" }, isRunning: false, isErrored: false, isInterrupted: false, output: { file: "one" } });
    assert.deepStrictEqual([rows[4].props.output, rows[4].props.isErrored], ["bad", true]);
    assert.deepStrictEqual(rows[5].props, { calls: [rows[3].props, rows[4].props].map(({ tool_use_id, tool, input, isRunning, isErrored, isInterrupted, output }) => ({ tool_use_id, tool, input, isRunning, isErrored, isInterrupted, output })), isActive: false, isExpanded: false });
    assert.deepStrictEqual(rows[8].props, { tool_use_id: "t3", tool: "Bash", output: "ok", isErrored: false });
    assert.deepStrictEqual([rows[6].text, rows[0].text], ["Checking the fixture next.", "SessionStart"]);
    assert.deepStrictEqual(rows[12].props, { text: "later", origin: { kind: "composer" }, isExpanded: true });
  });

  test("gives as many rows of each kind as the transcript counter counts", async () => {
    const { rowsFromJsonl } = await rowsModule();
    const { inventory } = await import(pathToFileURL(path.join(__dirname, "..", "scripts", "transcript-rows.mjs")).href);
    const t = inventory(SESSION).totals, rows = rowsFromJsonl(SESSION);
    const count = (k) => rows.filter((r) => (r.component ?? r.native) === k).length;
    assert.deepStrictEqual(
      [count("UserMessage"), count("AssistantMessage"), count("ToolUse"), count("ToolGroup"), count("narration"), count("hookNotice"), count("compaction"), count("queued")],
      [t.userPrompt + t.queuedCommand, t.text, t.toolUse, t.toolGroup, t.narration, t.hookRow, t.compaction, 0],
    );
  });

  test("a delivered queued send asks UserMessage, ends a tool run and starts a reply; one that is no prompt stays native", async () => {
    const { rowsFromJsonl } = await rowsModule();
    const rows = rowsFromJsonl([
      asst("a1", [call("t1", "Read"), call("t2", "Read")]),
      { uuid: "q1", type: "attachment", attachment: { type: "queued_command", prompt: [{ type: "text", text: "also this" }] } },
      asst("a2", [{ type: "text", text: "On it." }]),
      { uuid: "q2", type: "attachment", attachment: { type: "queued_command", prompt: "[Request interrupted by user]" } },
    ].map((r) => JSON.stringify(r)).join("\n"));
    assert.deepStrictEqual(rows.map((r) => [r.component ?? r.native, r.requestId]), [["ToolUse", "t1"], ["ToolUse", "t2"], ["ToolGroup", "group:t1"], ["UserMessage", "q1-0"], ["AssistantMessage", "a2-0"], ["queued", "q2-queued"]]);
    assert.deepStrictEqual([rows[3].props.text, rows[4].props.isFirstOfReply, rows[5].text], ["also this", true, "[Request interrupted by user]"]);
  });

  test("a hook notice inside a tool run rolls into the run and takes no row; one outside a run is its own row", async () => {
    const { rowsFromJsonl } = await rowsModule();
    const hook = (uuid) => ({ uuid, type: "attachment", attachment: { type: "hook_success", hookName: "PostToolUse" } });
    const rows = rowsFromJsonl([
      hook("h0"),
      user("p1", "go"),
      asst("a1", [call("t1", "Read")]),
      hook("h1"),
      user("r1", [{ type: "tool_result", tool_use_id: "t1", content: "one" }]),
      hook("h2"),
      asst("a2", [call("t2", "Read")]),
      asst("a3", [{ type: "text", text: "Done." }]),
      hook("h3"),
    ].map((r) => JSON.stringify(r)).join("\n"));
    assert.deepStrictEqual(rows.map((r) => [r.component ?? r.native, r.requestId]), [["hookNotice", "h0-hook"], ["UserMessage", "p1-0"], ["ToolUse", "t1"], ["ToolUse", "t2"], ["ToolGroup", "group:t1"], ["AssistantMessage", "a3-0"], ["hookNotice", "h3-hook"]]);
    assert.strictEqual(rowsFromJsonl([asst("a1", [call("t1", "Read")]), hook("h1")].map((r) => JSON.stringify(r)).join("\n"), { last: 1 })[0].requestId, "t1", "a rolled notice does not count toward --last");
  });

  test("keeps the last rows, not turns, and gives none for an empty or unreadable file", async () => {
    const { rowsFromJsonl } = await rowsModule();
    const last = rowsFromJsonl(SESSION, { last: 3 });
    assert.deepStrictEqual(last.map((r) => [r.n, r.requestId]), [[0, "line16-0"], [1, "p2-0"], [2, "a6-0"]]);
    assert.deepStrictEqual(rowsFromJsonl(""), []);
    assert.deepStrictEqual(rowsFromJsonl("﻿" + JSON.stringify({ type: "user", message: { content: "hi" } })).map((r) => r.requestId), ["line1-0"]);
  });

  test("--last takes a whole number from 1 to 500", async () => {
    const { parseLast } = await rowsModule();
    assert.deepStrictEqual(["1", "30", "500"].map(parseLast), [1, 30, 500]);
    for (const bad of ["0", "501", "1.5", "x", "", undefined]) assert.throws(() => parseLast(bad), /--last takes a whole number of rows from 1 to 500/);
  });

  test("a rows file is a list or { rows }, with defaulted ids, known components and native kinds", async () => {
    const { readRows } = await rowsModule();
    const rows = readRows(JSON.stringify({ rows: [{ component: "AssistantMessage", props: { text: "hi", isFirstOfReply: true } }, { native: "narration", text: "n" }, { component: "ToolUse", requestId: "t1", props: {} }, { component: "ToolResult", requestId: "t1", props: {} }] }));
    assert.deepStrictEqual(rows.map((r) => [r.n, r.kind, r.component ?? r.native, r.requestId]), [[0, "ask", "AssistantMessage", "row-0"], [1, "native", "narration", "row-1"], [2, "ask", "ToolUse", "t1"], [3, "ask", "ToolResult", "t1"]]);
    assert.strictEqual(readRows(JSON.stringify([{ native: "compaction" }]))[0].text, "");
    const refused = [
      ["[]", /non-empty list/],
      ["{}", /non-empty list/],
      ["nope", /not JSON/],
      ['[{"component":"Pane","props":{}}]', /row 0: component must be one of/],
      ['[{"native":"thinking"}]', /row 0: native must be one of narration, hookNotice, compaction, queued/],
      ['[{"component":"ToolUse","props":[]}]', /row 0: props must be an object/],
      ['[{"component":"ToolUse"}]', /row 0: props must be an object/],
      ['[1]', /row 0 is not an object/],
      ['[{"component":"ToolUse","requestId":"a","props":{}},{"component":"ToolUse","requestId":"a","props":{}}]', /row 1: requestId a is used twice/],
      ['[{"component":"ToolUse","native":"narration","props":{}}]', /row 0: a row names a component or a native kind, not both/],
      ['[{"component":"ToolGroup","props":{}}]', /row 0: a ToolGroup's props\.calls must be a list of objects/],
      ['[{"component":"ToolGroup","props":{"calls":[null]}}]', /row 0: a ToolGroup's props\.calls must be a list of objects/],
      ['[{"component":"ToolGroup","props":{"calls":"x"}}]', /row 0: a ToolGroup's props\.calls must be a list of objects/],
    ];
    assert.strictEqual(readRows('[{"component":"ToolGroup","props":{"calls":[]}}]')[0].component, "ToolGroup");
    for (const [text, re] of refused) assert.throws(() => readRows(text), re, text);
  });

  test("reads a row's answer as Desktop's message row does", async () => {
    const { rowState } = await load("preview.mjs");
    const row = { props: { text: "x" } };
    const ok = (response) => ({ subtype: "success", response });
    // No answer in time, a refused ask and an answer with no tree all reach Desktop's answer store as null: unanswered,
    // and nothing in them says the session is hooked.
    const none = (unanswered) => ({ state: "native", props: row.props, answered: false, hooked: false, rewritten: false, drawnBy: [], unanswered });
    assert.deepStrictEqual(rowState(row, null), none("no answer within 5 s"));
    assert.deepStrictEqual(rowState(row, { subtype: "error", error: "no hook" }), none("refused: no hook"));
    assert.deepStrictEqual(rowState(row, ok({ hooked: true, drawn_by: [] })), none("no tree"));
    // A native answer keeps its tree, so the page can run the wire validator on it as Desktop does on every answer.
    assert.deepStrictEqual(rowState(row, ok({ hooked: false, tree: { type: "Box" } })), { state: "native", props: row.props, tree: { type: "Box" }, answered: true, hooked: false, rewritten: false, drawnBy: [] });
    assert.deepStrictEqual(rowState(row, ok({ hooked: true, rewritten: true, props: { text: "y" }, tree: { type: "engine", ref: 0 }, drawn_by: ["m"] })), { state: "native", props: row.props, tree: { type: "engine", ref: 0 }, answered: true, hooked: true, rewritten: true, drawnBy: ["m"] });
    // A string tree, the empty string included, and an engine node with a ref other than 0 count as drawn.
    for (const tree of ["", "folded", { type: "engine", ref: 1 }]) {
      assert.deepStrictEqual(rowState(row, ok({ hooked: true, rewritten: true, props: { text: "y" }, tree, drawn_by: ["m"] })), { state: "drawn", props: { text: "y" }, ownProps: row.props, tree, answered: true, hooked: true, rewritten: true, drawnBy: ["m"] }, JSON.stringify(tree));
    }
    assert.deepStrictEqual(rowState(row, ok({ hooked: true, rewritten: false, props: { text: "z" }, tree: { type: "Box", props: {}, children: [] }, drawn_by: ["m"] })), { state: "drawn", props: row.props, tree: { type: "Box", props: {}, children: [] }, answered: true, hooked: true, rewritten: false, drawnBy: ["m"] });
  });

  test("an unanswered message row is withheld only after an answer of its component said hooked; ToolUse and ToolGroup never are", async () => {
    const { settleRows } = await load("page/answers.mjs");
    const ask = (component, answered, hooked = false) => ({ component, state: answered ? "drawn" : "native", answered, hooked });
    const rows = [
      ask("AssistantMessage", false),
      ask("AssistantMessage", true, true),
      ask("AssistantMessage", false),
      { native: "narration", state: "not asked" },
      ask("UserMessage", false),
      { ...ask("UserMessage", true, true), state: "native" },
      ask("UserMessage", false),
      ask("ToolResult", true, false),
      ask("ToolResult", false),
      ask("ToolUse", true, true),
      ask("ToolUse", false),
      ask("ToolGroup", true, true),
      ask("ToolGroup", false),
    ];
    assert.deepStrictEqual(settleRows(rows).map((r) => r.state), ["native", "drawn", "withheld", "not asked", "native", "native", "withheld", "drawn", "native", "drawn", "native", "drawn", "native"]);
    assert.strictEqual(rows[2].state, "native", "the rows given are not changed");
  });

  test("a component Desktop gives up on, or that an answer says is not hooked, is asked no more and its later rows stay native", async () => {
    const { settleRows } = await load("page/answers.mjs");
    const ask = (component, answered, hooked = answered) => ({ component, state: answered ? "drawn" : "native", answered, hooked, props: { n: 1 }, ...(answered && { ownProps: { n: 0 } }) });
    const states = (rows) => settleRows(rows).map((r) => [r.state, r.unanswered ?? null]);
    const gaveUp = "not asked: two rows of its component had no answer before any answer was accepted";
    const unhooked = "not asked: an accepted answer said its component is not hooked";
    // Two rows with no answer before any accepted one: Desktop marks the component not hooked (`ci`) and stops asking (`xi`).
    assert.deepStrictEqual(states([ask("AssistantMessage", false), ask("AssistantMessage", false), ask("AssistantMessage", true), ask("AssistantMessage", false), ask("UserMessage", true)]),
      [["native", null], ["native", null], ["native", gaveUp], ["native", gaveUp], ["drawn", null]]);
    assert.deepStrictEqual(settleRows([ask("AssistantMessage", false), ask("AssistantMessage", false), ask("AssistantMessage", true)])[2].props, { n: 0 }, "a row never asked keeps its own props");
    // An accepted answer stops the count, so later rows with no answer are withheld, never given up on.
    assert.deepStrictEqual(states([ask("AssistantMessage", false), ask("AssistantMessage", true), ask("AssistantMessage", false), ask("AssistantMessage", false), ask("AssistantMessage", false)]).map((s) => s[0]),
      ["native", "drawn", "withheld", "withheld", "withheld"]);
    // An accepted answer that says not hooked stops the asking too.
    assert.deepStrictEqual(states([{ ...ask("ToolUse", true, false), state: "native" }, ask("ToolUse", true), ask("ToolResult", true)]),
      [["native", null], ["native", unhooked], ["drawn", null]]);
  });

  test("a drawn row the wire refuses is unanswered with its own props, not the ones its answer rewrote", async () => {
    const { rowState } = await load("preview.mjs");
    const { settleRows, unanswered } = await load("page/answers.mjs");
    const ok = (props) => ({ subtype: "success", response: { hooked: true, rewritten: true, props, tree: { type: "div", props: {}, children: [] }, drawn_by: ["m"] } });
    const row = (text) => ({ component: "UserMessage", ...rowState({ props: { text } }, ok({ text: text.toUpperCase() })) });
    const [a, b, c] = settleRows([unanswered(row("first"), "wire refused"), row("second"), unanswered(row("third"), "wire refused")]);
    assert.deepStrictEqual([a.state, a.props, a.hooked, a.unanswered], ["native", { text: "first" }, false, "wire refused"], "no accepted answer said hooked yet, so the row is native");
    assert.deepStrictEqual([b.state, b.props], ["drawn", { text: "SECOND" }]);
    assert.deepStrictEqual([c.state, c.props], ["withheld", { text: "third" }], "an accepted answer said hooked, so the row is withheld, with its own props");
  });

  test("fetchPlugin asks each row in order, never a native-only row, and withholds a row with no answer in time", async () => {
    const { fetchPlugin } = await load("preview.mjs");
    const { readRows } = await rowsModule();
    const dir = tmp();
    const cliFile = path.join(dir, "rows-cli.js");
    fs.writeFileSync(cliFile, `
const fs = require("node:fs");
if (process.argv.includes("--version")) { console.log("2.1.332 (stub)"); process.exit(0); }
const log = ${JSON.stringify(path.join(dir, "log.json"))}, seen = [], late = [];
let buf = "";
const send = (o) => console.log(JSON.stringify(o));
process.stdin.on("data", (d) => {
  buf += d;
  for (let i; (i = buf.indexOf("\\n")) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    const q = m.request, ok = (response) => send({ type: "control_response", response: { subtype: "success", request_id: m.request_id, response } });
    while (late.length) late.shift()(); // too late: the preview has gone on to the next request
    seen.push(q); fs.writeFileSync(log, JSON.stringify(seen));
    if (q.subtype !== "ui_render" || q.component === "Theme") { ok(q.subtype === "ui_render" ? { tree: { type: "engine", ref: 0 }, props: {}, hooked: true, drawn_by: [] } : {}); continue; }
    const id = q.instance_id;
    if (id === "drawn") ok({ hooked: true, rewritten: false, drawn_by: ["m"], props: q.props, tree: { type: "Box", props: {}, children: [] } });
    else if (id === "rewritten") ok({ hooked: true, rewritten: true, drawn_by: ["m"], props: { text: "new" }, tree: { type: "engine", ref: 1 } });
    else if (id === "folded") ok({ hooked: true, rewritten: false, drawn_by: ["m"], props: q.props, tree: "" });
    else if (id === "refused") send({ type: "control_response", response: { subtype: "error", request_id: m.request_id, error: "no such row" } });
    else if (id.startsWith("late")) late.push(() => ok({ hooked: true, rewritten: false, drawn_by: ["m"], props: q.props, tree: { type: "Text", props: {}, children: ["late"] } }));
    else ok({ hooked: true, rewritten: false, drawn_by: [], props: q.props, tree: { type: "engine", ref: 0 } });
  }
});
setInterval(() => {}, 1000);`);
    const rows = readRows(JSON.stringify([
      { component: "AssistantMessage", requestId: "drawn", props: { text: "a", isFirstOfReply: true } },
      { native: "narration", text: "n" },
      { component: "UserMessage", requestId: "rewritten", props: { text: "old" } },
      { component: "ToolResult", requestId: "refused", props: { output: "o" } },
      { component: "AssistantMessage", requestId: "late", props: { text: "b" } },
      { component: "ToolUse", requestId: "native", props: { tool: "Read" } },
      { component: "AssistantMessage", requestId: "folded", props: { text: "c" } },
      { component: "ToolUse", requestId: "late-tool", props: { tool: "Bash" } },
    ]));
    const res = await fetchPlugin({ pluginDir: path.join(__dirname, "fixtures", "desktop-preview-shader"), command: [process.execPath, cliFile], rows, rowTimeoutMs: 3000 });
    assert.strictEqual(res.site, "transcript");
    assert.deepStrictEqual(res.live.rows.map((r) => [r.n, r.requestId, r.state]), [[0, "drawn", "drawn"], [1, "row-1", "not asked"], [2, "rewritten", "drawn"], [3, "refused", "native"], [4, "late", "withheld"], [5, "native", "native"], [6, "folded", "drawn"], [7, "late-tool", "native"]]);
    assert.strictEqual(res.rows[4].state, "native", "rows holds the answers as read, which the page settles after its wire check");
    assert.deepStrictEqual([res.rows[2].props, res.rows[2].tree], [{ text: "new" }, { type: "engine", ref: 1 }]);
    assert.strictEqual(res.rows[6].tree, "");
    assert.deepStrictEqual([res.rows[3].unanswered, res.rows[4].unanswered, res.rows[4].hooked], ["refused: no such row", "no answer within 5 s", false]);
    assert.deepStrictEqual(res.live.rows[4], { n: 4, component: "AssistantMessage", requestId: "late", state: "withheld", unanswered: "no answer within 5 s" });
    assert.deepStrictEqual(res.live.rows[2], { n: 2, component: "UserMessage", requestId: "rewritten", state: "drawn", rewritten: true });
    assert.ok(!JSON.stringify(res.live.rows).includes('"props"'), "the report keeps ids and states, not row text");
    const asked = JSON.parse(fs.readFileSync(path.join(dir, "log.json"), "utf8")).filter((q) => q.subtype === "ui_render" && q.component !== "Theme");
    assert.deepStrictEqual(asked.map((q) => [q.component, q.instance_id]), [["AssistantMessage", "drawn"], ["UserMessage", "rewritten"], ["ToolResult", "refused"], ["AssistantMessage", "late"], ["ToolUse", "native"], ["AssistantMessage", "folded"], ["ToolUse", "late-tool"]]);
    assert.deepStrictEqual(asked[0], { subtype: "ui_render", surface: "desktop", client_id: "mod-kit-preview", component: "AssistantMessage", instance_id: "drawn", props: { text: "a", isFirstOfReply: true }, viewport: { columns: 80, rows: 30, isFullscreen: true } });
  });

  test("checks --site transcript's flags and rows before looking for Desktop", () => {
    const script = path.join(DIR, "preview.mjs");
    const dir = tmp();
    const rowsFile = path.join(dir, "rows.json");
    fs.writeFileSync(rowsFile, "[]");
    const run = (...args) => { const r = cp.spawnSync(process.execPath, [script, ...args], { encoding: "utf8" }); return [r.status, r.stderr.trim()]; };
    assert.deepStrictEqual(run("--site", "transcript"), [2, "--site transcript needs one of --rows <file> or --from-jsonl <session.jsonl>"]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", rowsFile, "--from-jsonl", "s.jsonl", "--plugin", "m"), [2, "--site transcript needs one of --rows <file> or --from-jsonl <session.jsonl>"]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", rowsFile), [2, "--site transcript needs --plugin <mod dir>: each row is asked of its hooks"]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", rowsFile, "--plugin", "m", "--tree", "t.json"), [2, "--site transcript takes no --tree: it draws each row once, as answered"]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", rowsFile, "--plugin", "m", "--press", "k"), [2, "--site transcript takes no --press: it draws each row once, as answered"]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", rowsFile, "--plugin", "m", "--last", "5"), [2, "--last needs --from-jsonl: it keeps the last rows of the session"]);
    assert.deepStrictEqual(run("--site", "transcript", "--from-jsonl", rowsFile, "--plugin", "m", "--last", "0"), [2, "--last takes a whole number of rows from 1 to 500, such as 30; not 0"]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", rowsFile, "--plugin", "m"), [2, "--rows takes a non-empty list of rows, or { \"rows\": [...] }"]);
    assert.deepStrictEqual(run("--site", "transcript", "--from-jsonl", rowsFile, "--plugin", "m"), [2, `--from-jsonl: ${rowsFile} holds no row the preview draws`]);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", path.join(dir, "none.json"), "--plugin", "m")[0], 2);
    assert.deepStrictEqual(run("--site", "transcript", "--rows", path.join(dir, "none.json"), "--plugin", "m")[1].startsWith("--rows: cannot read"), true);
    assert.deepStrictEqual(run("--rows", rowsFile), [2, "--rows needs --site transcript"]);
    assert.deepStrictEqual(run("--from-jsonl", rowsFile, "--plugin", "m"), [2, "--from-jsonl needs --site transcript"]);
  });

  test("a timeline whose site is transcript is refused, as a transcript draws rows asked of a mod", async () => {
    const { readInput } = await load("preview.mjs");
    const file = path.join(tmp(), "timeline.json");
    fs.writeFileSync(file, JSON.stringify({ site: "transcript", frames: [{ t: 0 }] }));
    assert.throws(() => readInput({ timeline: file }), /--timeline takes no site transcript/);
    fs.writeFileSync(file, JSON.stringify({ site: "band", frames: [{ t: 0 }] }));
    assert.strictEqual(readInput({ timeline: file }).site, "band");
  });

  test("the page draws stand-ins by textContent in Desktop's native and withheld wrappers, and a drawn row in its frame", () => {
    const block = pageBlock(/^\s*\} else if \(input\.site === 'transcript'\) \{[\s\S]*?\n {2}\} else \{/m);
    assert.match(block, /rowWrapper\('data-engine-withheld', ''/);
    assert.match(block, /rowWrapper\('data-engine-native', kind/);
    assert.match(block, /setAttribute\('data-engine-row-instance', row\.requestId\)/);
    assert.match(block, /setAttribute\('slot', `engine-\$\{ref\}`\)/);
    assert.match(block, /if \(row\.answered !== true \|\| row\.tree === undefined\) return row/, "every answered tree is checked, a native one included");
    assert.match(block, /checkWireTree\(row\.tree, WireMod\?\.__parseRender, true, row\.props\)/, "with the props the answer carries, as Desktop's pt bounds them");
    assert.match(block, /unanswered\(row, 'wire refused'\)/, "a tree the wire refuses reaches Desktop's store as no answer");
    assert.match(block, /settleRows\(/, "each unanswered row is settled as Desktop's message row does");
    assert.match(block, /for \(const el of \[frame, ground, panel\]\) el\.style\.minHeight = '100vh'/, "the panel surface reaches the bottom of the window");
    assert.match(pageSource, /^import \{ settleRows, unanswered \} from '\.\/answers\.mjs'$/m);
    const stand = pageBlock(/^function standIn\([\s\S]*?\n\}\n/m);
    assert.match(stand, /setAttribute\('data-preview-stand-in', kind\)/);
    assert.doesNotMatch(stand, /innerHTML/, "row text never goes in as HTML");
    assert.match(stand, /textContent/);
  });

  test("a frame that holds the native row and no ink is hidden, as Desktop hides a frameInkOnly row", () => {
    const { hasInk, engineRef } = new Function(`${["linkInk", "styleInk", "hasInk", "engineRef"].map((n) => inkBlock(new RegExp(`^(?:export )?function ${n}\\([\\s\\S]*?\\n\\}\\n`, "m"))).join("\n")}\nreturn { hasInk, engineRef }`)();
    const engine = { type: "engine", ref: 2 };
    assert.strictEqual(engineRef({ type: "Box", children: [{ type: "Text", children: ["a"] }, engine] }), 2);
    assert.strictEqual(engineRef({ type: "Box", children: [] }), null);
    assert.strictEqual(engineRef({ type: "Box", children: [{ type: "Link", children: [engine] }] }), null, "Desktop does not look inside a Link");
    assert.deepStrictEqual([hasInk({ type: "Box", children: [engine, " "] }), hasInk({ type: "Box", children: [{ type: "Text", children: ["a"] }] }), hasInk({ type: "Box", props: { borderStyle: "round" } }), hasInk({ type: "Markdown", props: { text: " " } }), hasInk({ type: "Svg", props: {} })], [false, true, true, false, true]);
  });

  test("ink follows Desktop 18.19841's $s and Qs: a Box's fill or border, a Text's fill or inverse, another node's kept style", () => {
    const { hasInk } = new Function(`${["linkInk", "styleInk", "hasInk"].map((n) => inkBlock(new RegExp(`^(?:export )?function ${n}\\([\\s\\S]*?\\n\\}\\n`, "m"))).join("\n")}\nreturn { hasInk }`)();
    const cases = [
      [{ type: "Box", props: { backgroundColor: "" } }, true, "any string fill on a Box"],
      [{ type: "Box", props: { borderStyle: "" } }, false, "an empty border style"],
      [{ type: "Box", props: { style: "color: red" } }, false, "a Box's style is no ink"],
      [{ type: "Text", props: { inverse: true } }, true, "an inverse Text"],
      [{ type: "Text", props: { borderStyle: "round" } }, false, "a border style on Text"],
      [{ type: "Text", props: { backgroundColor: "red" } }, true, "a Text's fill"],
      [{ type: "section", props: { style: "color: red" } }, true, "another node's style"],
      [{ type: "section", props: { style: "  /* note */ " } }, false, "a style that is only a comment"],
      [{ type: "section", props: { style: "background: url(x)" } }, false, "a style the sanitizer drops"],
      [{ type: "fragment", props: { backgroundColor: "red" }, children: [] }, false, "a fragment draws only its children"],
      [{ type: "Link", props: { href: "h" }, children: [{ type: "Box", children: ["a"] }] }, false, "a Link reads only text children"],
      [{ type: "Link", props: { href: "h" }, children: [{ type: "Text", children: [" b "] }] }, true, "a Link with text"],
      [{ type: "Link", props: { href: "https://x" } }, true, "a Link with no children shows its href"],
    ];
    for (const [node, ink, why] of cases) assert.strictEqual(hasInk(node), ink, why);
  });
});

describe("frame capture", () => {
  // A page of our own: a SMIL square in a sandboxed iframe, as the app draws an interactive Svg. No app code.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="20"><rect id="sq" width="20" height="20" fill="red"><animate attributeName="x" from="0" to="100" dur="1s" fill="freeze"/></rect></svg>';
  // The app's own page holds an animation that follows a scroll, which refuses a time on a clock.
  const page = `<!doctype html><style>@keyframes edge{to{opacity:0}}@supports (animation-timeline:scroll()){body{height:3000px;animation:edge linear;animation-timeline:scroll()}}</style><iframe sandbox="" srcdoc='${svg}'></iframe><script>onload=()=>{window.__report={iframes:1};window.__done=true}</script>`;
  test("pauses a sandboxed frame's SMIL at the asked time, twice with the same bytes, with reduced motion as asked", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    const server = http.createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(page));
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    try {
      const out = tmp();
      // GitHub's Ubuntu runners allow no sandbox for Chrome; only the test, never the preview, turns it off there.
      const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
      const r = await capture([{ url, name: "a", svgTime: 250 }, { url, name: "b", svgTime: 250 }], out, 320, 200, { reducedMotion: true, browserArgs });
      assert.deepStrictEqual(r.map((x) => x.status), ["ok", "ok"]);
      assert.deepStrictEqual(r[0].seek.flatMap((d) => d.smil), [{ id: "sq", attribute: "x", value: 25 }]);
      assert.ok(r[0].seek.every((d) => d.reduced === true));
      assert.strictEqual(r[0].sha256, r[1].sha256);
    } finally {
      server.close();
    }
  });

  test("a scene redrawn with the guide's SMIL begin goes on where it was, and a finished part stays at its end", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    const guide = fs.readFileSync(path.join(__dirname, "..", "skills", "mod-native-guide", "references", "themes.md"), "utf8");
    const beginOf = (now, length, loops) => `${-(loops ? now % length : Math.min(now, length - 1)) / 1000}s`;
    assert.ok(guide.includes(`  const beginOf = ${beginOf}\n`), "the guide shows the function this test plays");
    // Each square goes from 0 to 100 in 2 s. The page's clock stands at 0, as right after a redraw.
    const loop = 'repeatCount="indefinite"', once = 'fill="freeze"';
    const cases = [
      ...[[0, 0], [500, 25], [2000, 0], [5000, 50]].map(([now, x]) => [beginOf(now, 2000, true), loop, x]),
      ...[[0, 0], [500, 25], [1998, 99.9], [1999, 99.95], [2000, 99.95], [5000, 99.95]].map(([now, x]) => [beginOf(now, 2000, false), once, x]),
      ["-2s", once, 0], ["-5s", once, 0], // why the guide stops short of the length
    ];
    const redrawn = `<!doctype html><svg xmlns="http://www.w3.org/2000/svg" width="200" height="20">${cases.map(([begin, more], i) => `<rect id="r-${i}" width="9" height="9"><animate attributeName="x" from="0" to="100" dur="2s" begin="${begin}" ${more}/></rect>`).join("")}</svg><script>onload=()=>{window.__report={iframes:0};window.__done=true}</script>`;
    const server = http.createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(redrawn));
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
      const [shot] = await capture([{ url: `http://127.0.0.1:${server.address().port}/`, name: "a", svgTime: 0 }], tmp(), 320, 200, { browserArgs });
      assert.strictEqual(shot.status, "ok");
      const seen = new Map(shot.seek.flatMap((d) => d.smil).map((s) => [s.id, s.value]));
      assert.deepStrictEqual(cases.map(([begin, more], i) => [begin, more, Math.round(seen.get(`r-${i}`) * 100) / 100]), cases);
    } finally {
      server.close();
    }
  });

  test("a page the browser never opens is tried again, and one that never finishes ends the run with a reason", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // The first request gets no answer, so its page never opens, as when the browser leaves a new page without a process.
    let requests = 0, silences = 0;
    const server = http.createServer((q, r) => {
      if ((q.url === "/silent" && ++silences) || (q.url === "/late" && requests++ === 0)) return;
      r.writeHead(200, { "content-type": "text/html" }).end(q.url === "/late" ? page : "<!doctype html><script>window.__donePromise=new Promise(()=>{})</script>");
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
    try {
      const [late, endless, silent] = await Promise.allSettled([
        capture([{ url: `${url}late`, name: "a" }], tmp(), 320, 200, { browserArgs, limits: { answer: [1500, 30000, 30000], done: 20000 } }),
        capture([{ url: `${url}endless`, name: "b" }], tmp(), 320, 200, { browserArgs, limits: { answer: [20000], done: 1000 } }),
        capture([{ url: `${url}silent`, name: "c" }], tmp(), 320, 200, { browserArgs, limits: { answer: [10000] } }),
      ]);
      assert.deepStrictEqual([late.value?.[0].status, requests > 1], ["ok", true], late.reason?.message);
      assert.match(endless.reason?.message ?? "", /^b: the page did not finish drawing within 1 s$/);
      assert.match(silent.reason?.message ?? "", /^Page\.navigate: the browser gave no answer within 10 s\. If this computer is busy, run it again in a moment$/);
      assert.strictEqual(silences, 1, "it waited for the page that gives no answer, and not for the browser");
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test("a page whose script starts late has the whole time of any other, and one that never starts is opened once more", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // A busy computer runs a page's script after the wait for that page began. Here the page tells when the wait sets its
    // first timer, and gets its script only once all the time a drawing may take has passed since then.
    const done = 3000;
    let isWaited, opened = 0;
    const waited = new Promise((ok) => { isWaited = ok; });
    const server = http.createServer(async (q, r) => {
      if (q.url === "/waited") isWaited();
      if (q.url === "/late.js") await waited.then(() => new Promise((ok) => setTimeout(ok, done)));
      if (q.url === "/never") opened++;
      r.writeHead(200, { "content-type": q.url === "/late.js" ? "text/javascript" : "text/html" }).end({
        "/late": '<!doctype html><script>const real=setInterval;window.setInterval=(...a)=>{fetch("/waited");return real(...a)}</script><script type="module" src="/late.js"></script>',
        "/late.js": "window.__donePromise=Promise.resolve('ok')",
      }[q.url] ?? "<!doctype html>");
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
    try {
      const [late, never] = await Promise.allSettled([
        capture([{ url: `${url}late`, name: "a" }], tmp(), 320, 200, { browserArgs, limits: { done } }),
        capture([{ url: `${url}never`, name: "b" }], tmp(), 320, 200, { browserArgs, limits: { start: 500, answer: [60000, 60000, 60000] } }),
      ]);
      assert.deepStrictEqual([late.value?.[0].status, never.value?.[0].status, opened], ["ok", "timeout", 2], late.reason?.message ?? never.reason?.message);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test("a picture that joins others is no pass when one of them did not load", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    const { pairPage, sheetPage, contactSheet } = await load("preview.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    const dot = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const files = ["here.png", "gone.png"];
    const pages = {
      "/whole": pairPage(["here.png", "here.png"]),
      "/pair": pairPage(files),
      "/sheet": sheetPage([{ label: "band", files }]),
      "/contact": contactSheet({ test: "a.test.ts", desktop: "1.0", cli: "2.0", modes: ["light", "dark"], items: [{ n: 0, site: "band", component: "AbovePrompt", files: { light: files[0], dark: files[1] } }], skipped: [] }),
    };
    const server = http.createServer((q, r) => {
      if (q.url === "/here.png") return r.writeHead(200, { "content-type": "image/png" }).end(dot);
      r.writeHead(pages[q.url] ? 200 : 404, { "content-type": "text/html" }).end(pages[q.url] ?? "");
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
    try {
      const shots = Object.keys(pages).map((p) => ({ url: `http://127.0.0.1:${server.address().port}${p}`, name: p.slice(1) }));
      const r = await capture(shots, tmp(), 320, 200, { browserArgs });
      assert.deepStrictEqual(r.map((x) => x.status), ["ok", ...Array(3).fill("gone.png did not load")]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test("pages taken at once are all awake, so none waits until the ones over it have closed", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // Each page waits for the other three, once open and once more when it has painted, so one that sleeps stops all four.
    const names = { open: new Set(), painted: new Set() }, held = { open: [], painted: [] };
    const server = http.createServer((q, r) => {
      const [, step, page] = /^\/(open|painted)\?(\w+)$/.exec(q.url) ?? [];
      if (step) {
        held[step].push(r);
        if (names[step].add(page).size === 4) for (const one of held[step].splice(0)) one.end();
        return;
      }
      r.writeHead(200, { "content-type": "text/html" }).end(`<script>
const meet = (step) => fetch("/" + step + "?" + location.pathname.slice(1));
window.__donePromise = meet("open").then(() => new Promise(requestAnimationFrame)).then(() => meet("painted")).then(() => "ok");
</script>`);
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
    try {
      const shots = ["a", "b", "c", "d"].map((name) => ({ url: `http://127.0.0.1:${server.address().port}/${name}`, name }));
      const r = await capture(shots, tmp(), 320, 200, { browserArgs, limits: { done: 60000 } });
      assert.deepStrictEqual(r.map((x) => x.status), Array(4).fill("ok"));
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  /** The preview's browser with these pages open, each named by its title. Gives its answer to a DevTools call. */
  async function openPages(t, pages) {
    const { findBrowser, launchBrowser, stopBrowser, tempDir } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    const profile = tempDir("mod-kit-preview-browser-"), { proc } = launchBrowser(profile, 320, 200, process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : []);
    let ws, id = 0;
    const ask = (method, params = {}) => new Promise((ok) => {
      const mine = ++id;
      ws.addEventListener("message", (m) => { const j = JSON.parse(m.data); if (j.id === mine) ok(j.result); });
      ws.send(JSON.stringify({ id: mine, method, params }));
    });
    // It runs when the time is over too. The process started here may have handed over to another and gone, so the
    // browser itself is asked to close.
    t.after(async () => {
      if (ws?.readyState === WebSocket.OPEN) await Promise.race([ask("Browser.close"), new Promise((ok) => setTimeout(ok, 2000))]);
      await stopBrowser(proc, profile);
    });
    let at = null;
    for (const file = path.join(profile, "DevToolsActivePort"); !at && !t.signal.aborted; await new Promise((ok) => setTimeout(ok, 50))) at = fs.existsSync(file) && /^(\d+)\n(\S+)/.exec(fs.readFileSync(file, "utf8"));
    ws = new WebSocket(`ws://127.0.0.1:${at[1]}${at[2]}`);
    await new Promise((ok, no) => { ws.addEventListener("open", ok); ws.addEventListener("error", no); });
    for (const [title, body] of Object.entries(pages)) await ask("Target.createTarget", { url: `data:text/html,<title>${title}</title>${body}` });
    for (let open = []; !Object.keys(pages).every((title) => open.includes(title)) && !t.signal.aborted; await new Promise((ok) => setTimeout(ok, 50))) open = (await ask("Target.getTargets")).targetInfos.map((x) => x.title);
    await new Promise((ok) => setTimeout(ok, 1500));
    return ask;
  }

  test("a page behind another keeps its priority, so a busy computer does not stop it", { skip: process.platform !== "win32" && "it was seen on Windows", timeout: 120000 }, async (t) => {
    const ask = await openPages(t, { a: "", b: "", c: "" });
    if (!ask) return;
    const pages = (await ask("SystemInfo.getProcessInfo")).processInfo.filter((p) => p.type === "renderer");
    assert.ok(pages.length >= 3, `${pages.length} pages`);
    assert.deepStrictEqual(pages.filter((p) => os.getPriority(p.id) > os.constants.priority.PRIORITY_NORMAL), []);
  });

  test("a sandboxed frame is kept in the process of its page, so both are painted together", { timeout: 120000 }, async (t) => {
    // One in a process of its own is a target of its own.
    const ask = await openPages(t, { a: "<iframe sandbox srcdoc=b></iframe><iframe sandbox src=data:image/svg%2Bxml,c></iframe>" });
    if (ask) assert.deepStrictEqual((await ask("Target.getTargets")).targetInfos.filter((x) => x.type === "iframe"), []);
  });

  test("a picture shows every frame of its page at the time asked for", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // Pages with 48 bars that move, at half their time, against one whose bars stand at that place. With each frame in a
    // process of its own, 9 of 20 such pictures showed bars at a moment that was over.
    const bar = (x, style = "") => `<iframe sandbox style="border:0;display:block;width:300px;height:10px" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 10">${style}<rect x="${x}" width="50" height="10" fill="red"/></svg>`)}"></iframe>`;
    const frames = { "/still": bar(100), "/moving": bar(0, "<style>rect{animation:m 1s linear forwards}@keyframes m{to{transform:translateX(200px)}}</style>") };
    const server = http.createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><body style="margin:0">${(frames[q.url] ?? "").repeat(48)}<script>
window.__report = { iframes: 48 };
window.__donePromise = new Promise((ok) => addEventListener("load", () => ok("ok")));
</script>`));
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const shot = (page, svgTime, n) => ({ url: `http://127.0.0.1:${server.address().port}/${page}`, name: `${page}-${svgTime}-${n}`, svgTime });
      const shots = [shot("still", 500, 0), shot("moving", 0, 0), ...Array.from({ length: 12 }, (_, n) => shot("moving", 500, n))];
      const results = await capture(shots, tmp(), 320, 500, { browserArgs: process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [] }), [still, start, ...half] = results;
      assert.deepStrictEqual(results.filter((r) => r.status !== "ok"), []);
      assert.notStrictEqual(start.sha256, still.sha256, "the bars show");
      assert.deepStrictEqual(half.filter((r) => r.sha256 !== still.sha256).map((r) => path.basename(r.file)), []);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test("a page that lost its frame, whenever that was, is opened again, and one that never shows it says so", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // What a page does with its frame each time it is opened. It loses it before the frames are counted, after that, while
    // the picture waits for it to paint, or once it has painted; it draws it hidden, so it never paints; it draws none; or
    // it draws it and gives no answer when it is asked for the frames in sight.
    const pages = {
      changed: ["keep"], counted: ["counted", "keep"], asked: ["asked", "keep"], painting: ["painting", "keep"], painted: ["painted", "keep"],
      hidden: Array(3).fill("hidden"), absent: Array(3).fill("absent"), mixed: ["counted", "painted", "painted"], own: ["asked", "keep"],
      silent: ["asked", "silent", "silent"],
    };
    const opened = Object.fromEntries(Object.keys(pages).map((name) => [name, 0]));
    const server = http.createServer((q, r) => {
      const step = pages[q.url.slice(1)]?.[opened[q.url.slice(1)]++];
      r.writeHead(200, { "content-type": "text/html" }).end(`<script>
const step = ${JSON.stringify(step ?? "keep")};
const draw = () => new Promise((ok) => { const f = document.createElement("iframe"); f.sandbox = ""; f.srcdoc = "<b>drawn</b>"; f.hidden = step === "painting" || step === "hidden"; f.onload = () => ok(f); document.body.append(f); });
window.__report = { iframes: 1 };
let f;
window.__donePromise = new Promise((ok) => addEventListener("load", ok)).then(async () => {
  (await draw()).remove();
  if (step !== "absent") f = await draw();
  if (step === "counted") f.remove();
  return "ok";
});
window.__framesInSight = () => {
  if (step === "asked") f.remove();
  if (step === "painting") setTimeout(() => f.remove(), 1000);
  if (step === "silent") return new Promise(() => {});
  return 1;
};
window.__cropClip = () => { if (step === "painted") f.remove(); return null; };
</script>`);
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
    try {
      const take = (names, answer, more = []) => capture(names.map((name) => ({ url: `http://127.0.0.1:${server.address().port}/${name}`, name, crop: true })), tmp(), 320, 200, { browserArgs: [...browserArgs, ...more], limits: { answer } });
      const lost = ["counted", "asked", "painting", "painted"], late = ["hidden", "absent"];
      const [again, never] = await Promise.allSettled([take(["changed", ...lost], [10000, 60000, 60000]), take(late, [10000, 10000, 10000])]);
      assert.deepStrictEqual(again.value?.map((x) => x.status), Array(5).fill("ok"), again.reason?.message);
      assert.deepStrictEqual(never.value?.map((x) => x.status), ["1 of 1 interactive pictures were not painted within 10 s", "only 0 of 1 frames reached"], never.reason?.message);
      assert.deepStrictEqual([...lost, ...late].filter((name) => opened[name] < 2), [], "each was opened again");
      // Late once and then lost twice: it is opened as often as there are limits, and no more.
      await assert.rejects(take(["mixed"], [10000, 60000, 60000]), /an interactive picture (went away while it was taken|in it)$/);
      assert.strictEqual(opened.mixed, 3);
      await assert.rejects(take(["silent"], [60000, 3000, 3000]), /: the browser gave no answer within 3 s\..* Before that, .*: No frame for given id found$/);
      // A browser that keeps the frame in a process of its own says in another way that it is gone. The last switch counts.
      const [own] = await take(["own"], [10000, 60000, 60000], ["--disable-features=None"]);
      assert.deepStrictEqual([own.status, opened.own], ["ok", 2]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test("a page that the browser could not load whole is opened once more, and then says what is missing", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // The server hangs up on what is not here. The preview's own page misses what it asks for first, or what comes after it.
    const point = (measure) => `<script>window.__done = true; window.__hoverTarget = () => ({ found: true, x: 5, y: 5 }); window.__remeasure = () => ${measure};</script>`;
    const letters = (...files) => `${files.map((file, n) => `<style>@font-face{font-family:a${n};src:url(${file})}</style><p style="font-family:a${n}">x</p>`).join("")}<script>document.body.offsetWidth; window.__donePromise = document.fonts.ready.then(() => "ok");</script>`;
    const pages = { "/pointed": point('fetch("/none")'), "/thrown": point("{ throw new Error('no box'); }"), "/letters": letters("/none1", "/none2", "/none3", "/none4", "/none5"), "/once": letters("/data") };
    const opened = {};
    const server = http.createServer((q, r) => {
      const { pathname, search } = new URL(q.url, "http://127.0.0.1"), file = path.join(DIR, "page", pathname), type = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript" }[path.extname(file)] ?? "text/html";
      opened[pathname] = (opened[pathname] ?? 0) + 1;
      const body = pages[pathname] ?? (fs.existsSync(file) ? fs.readFileSync(file) : pathname === "/__input.json" && search !== "?item=0" ? "{}" : pathname === "/data" && opened["/once"] > 1 ? "" : null);
      if (body === null) q.socket.destroy(); else r.writeHead(200, { "content-type": type }).end(body);
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const shots = ["preview.html?item=0", "preview.html?item=1", "pointed", "thrown", "letters", "once", "gone"].map((page, n) => ({ url: `http://127.0.0.1:${server.address().port}/${page}`, name: `${n}`, hover: /pointed|thrown/.test(page) ? "it" : undefined }));
      const results = await capture(shots, tmp(), 320, 200, { browserArgs: process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [], limits: { done: 20000 } });
      const missing = (file, rest = "") => new RegExp(`^the browser could not load (?:${file} \\(net::ERR_\\w+\\)(?:, )?)+${rest}\\. If this computer is busy, run it again in a moment$`);
      for (const [n, said] of [missing("/__input\\.json"), missing("/\\S+"), missing("/none"), /^the drawing under the pointer was not measured: Error: no box$/, missing("/none\\d", " and 2 more"), /^ok$/, missing("/gone")].entries()) assert.match(results[n].status, said, shots[n].url);
      assert.deepStrictEqual(["/pointed", "/thrown", "/letters", "/once"].map((page) => opened[page]), [2, 1, 2, 2]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  test("shots asked for once the first are in come from the same browser", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    // The first page leaves a cookie: only the browser that got it sends it back.
    const cookies = {}; // of the first time each is asked for: a busy browser can open a page again
    const server = http.createServer((q, r) => { if (!(q.url in cookies)) cookies[q.url] = q.headers.cookie; r.writeHead(200, { "content-type": "text/html", "set-cookie": "run=1" }).end(page); });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    try {
      const out = tmp();
      const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
      const asked = [];
      const names = (results) => results.map((x) => path.basename(x.file));
      const r = await capture([{ url: `${url}first`, name: "a" }], out, 320, 200, {
        browserArgs,
        next: (results) => { asked.push(names(results)); return [{ url: `${url}second`, name: "b" }]; },
      });
      assert.deepStrictEqual(asked, [["a.png"]], "it is asked once, with what came in");
      assert.deepStrictEqual(names(r), ["a.png", "b.png"]);
      assert.deepStrictEqual(r.map((x) => x.status), ["ok", "ok"]);
      assert.deepStrictEqual([cookies["/first"], cookies["/second"]], [undefined, "run=1"]);
      await assert.rejects(capture([{ url: `${url}first`, name: "a" }], out, 320, 200, { browserArgs, next: () => [{ url: "http://example.com/", name: "b" }] }), /loopback only/);
    } finally {
      server.close();
    }
  });

  test("triggers CSS hover via CDP mouse move and clips screenshots when crop is given", async (t) => {
    const { capture, findBrowser } = await load("capture.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    const hoverPage = `<!doctype html><style>body{margin:0}#btn{margin:40px;width:80px;height:28px;background:rgb(200,200,200)}#btn:hover{background:rgb(10,20,30)}</style>
      <button id="btn">Hover me</button>
      <script>
        window.__hoverTarget=(q)=>{const b=document.getElementById("btn").getBoundingClientRect();return{found:q==="Hover me",x:b.x+10,y:b.y+10}};
        window.__remeasure=()=>({bg:getComputedStyle(document.getElementById("btn")).backgroundColor});
        window.__cropClip=(pad)=>({x:30,y:30,width:100+pad,height:48+pad});
        onload=()=>{window.__done=true};
      </script>`;
    const server = http.createServer((q, r) => r.writeHead(200, { "content-type": "text/html" }).end(hoverPage));
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${server.address().port}/`;
    try {
      const out = tmp();
      const browserArgs = process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : [];
      const [res] = await capture([{ url, name: "h" }], out, 400, 300, { hover: "Hover me", crop: 10, browserArgs });
      assert.strictEqual(res.status, "ok");
      assert.strictEqual(res.hovered.bg, "rgb(10, 20, 30)");
      const png = fs.readFileSync(res.file);
      assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [110, 58], "PNG header matches the cropped box");
    } finally {
      server.close();
    }
  });
});

describe("shader playback", () => {
  // Live: this computer's Desktop worker, its CLI and a browser. The fixture paints rgb(51, 102, 153) everywhere.
  test("the flat fixture's 64x40 frost readback is its color within 1/255, after fit and drawn", { timeout: 180000 }, async (t) => {
    const { findBrowser } = await load("capture.mjs");
    const { findAsar } = await load("preview.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    try { findAsar(); } catch { return t.skip("no Claude Desktop install here"); }
    if (cp.spawnSync("claude", ["--version"], { stdio: "ignore" }).status !== 0) return t.skip("no claude CLI on the PATH");
    const out = tmp();
    const r = cp.spawnSync(process.execPath, [path.join(DIR, "preview.mjs"), "--shader", path.join(__dirname, "fixtures", "desktop-preview-shader"), "--shots", out, "--modes", "dark", "--size", "960x600"], { encoding: "utf8", timeout: 170000 });
    assert.strictEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const s = JSON.parse(fs.readFileSync(path.join(out, "preview-dark.json"), "utf8")).shader;
    const said = s.messages.map((m) => m.msg);
    assert.ok(said.includes("fit") && said.includes("drawn"), JSON.stringify(said));
    assert.deepStrictEqual([s.frost.width, s.frost.height], [64, 40]);
    [51, 102, 153, 255].forEach((want, i) => assert.ok(Math.abs(s.frost.mean[i] - want) <= 1, `channel ${i}: ${s.frost.mean[i]}, want ${want}`));
    for (const k of ["gpu", "desktop", "cli", "worker", "driver"]) assert.ok(s[k], `report names the ${k}`);
    assert.deepStrictEqual(s.size, s.sizes.at(-1));
    assert.strictEqual(s.sharpness, Math.round((s.size[0] / 960) * 100) / 100);
  });

  // Live, as above. The click fixture paints white within 24 units of a held pointer, rgb(51, 102, 153) elsewhere.
  test("--click makes the frost cell under the pointer white during the hold and not before", { timeout: 180000 }, async (t) => {
    const { findBrowser } = await load("capture.mjs");
    const { findAsar } = await load("preview.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    try { findAsar(); } catch { return t.skip("no Claude Desktop install here"); }
    if (cp.spawnSync("claude", ["--version"], { stdio: "ignore" }).status !== 0) return t.skip("no claude CLI on the PATH");
    const out = tmp();
    const r = cp.spawnSync(process.execPath, [path.join(DIR, "preview.mjs"), "--shader", path.join(__dirname, "fixtures", "desktop-preview-shader-click"), "--click", "240,150,3000,800", "--shots", out, "--modes", "dark", "--size", "960x600"], { encoding: "utf8", timeout: 170000 });
    assert.strictEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const c = JSON.parse(fs.readFileSync(path.join(out, "preview-dark.json"), "utf8")).shader.click;
    const white = (s) => s.rgba.slice(0, 3).every((v) => v >= 254);
    const of = (phase) => c.samples.filter((s) => s.phase === phase);
    assert.deepStrictEqual(c.cell, [16, 10]);
    assert.ok(of("before").length > 0 && !of("before").some(white), JSON.stringify(of("before")));
    assert.ok(of("hold").some(white), JSON.stringify(of("hold")));
    assert.ok(!white(of("after").at(-1)), JSON.stringify(of("after")));
  });

  // Live, as above. The time fixture paints (fract(time), 0.4, 0.6), so frame n's red is fract(n / 60) at 60 fps.
  test("--frames gives the same PNG bytes in two runs, and frame n reads fract(n / 60) within 1/255", { timeout: 360000 }, async (t) => {
    const { findBrowser } = await load("capture.mjs");
    const { findAsar } = await load("preview.mjs");
    try { findBrowser(); } catch { return t.skip("no Edge, Chrome or Chromium here"); }
    try { findAsar(); } catch { return t.skip("no Claude Desktop install here"); }
    if (cp.spawnSync("claude", ["--version"], { stdio: "ignore" }).status !== 0) return t.skip("no claude CLI on the PATH");
    const run = () => {
      const out = tmp();
      const r = cp.spawnSync(process.execPath, [path.join(DIR, "preview.mjs"), "--shader", path.join(__dirname, "fixtures", "desktop-preview-shader-time"), "--frames", "0,1,30,45", "--shots", out, "--modes", "dark", "--size", "960x600"], { encoding: "utf8", timeout: 170000 });
      assert.strictEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
      return JSON.parse(fs.readFileSync(path.join(out, "shader-frames-dark.json"), "utf8"));
    };
    const a = run(), b = run();
    assert.deepStrictEqual(a.map((f) => f.n), [0, 1, 30, 45]);
    assert.deepStrictEqual(a.map((f) => f.sha256), b.map((f) => f.sha256));
    for (const f of a) {
      const want = [((f.n / 60) % 1) * 255, 102, 153, 255];
      want.forEach((w, i) => assert.ok(Math.abs(f.pixel[i] - w) <= 1, `frame ${f.n} channel ${i}: ${f.pixel[i]}, want ${w}`));
    }
  });

  // Live, as above: --measure on the real clock. Still: the flat fixture. Always moving: the time fixture. Flicker: black
  // and white ten times a second. Heavy: nested loops; a slow stop only where this GPU reaches one.
  const measure = (t, name, ms) => {
    const out = tmp();
    const r = cp.spawnSync(process.execPath, [path.join(DIR, "preview.mjs"), "--shader", path.join(__dirname, "fixtures", name), "--measure", String(ms), "--shots", out, "--modes", "dark", "--size", "960x600"], { encoding: "utf8", timeout: 170000 });
    assert.strictEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const rt = JSON.parse(fs.readFileSync(path.join(out, "preview-dark.json"), "utf8")).shader.runtime;
    assert.strictEqual(rt.clock, "real");
    assert.ok(rt.control.passes.length > 0 && /static estimate/.test(rt.control.source), JSON.stringify(rt.control));
    assert.match(r.stdout, /control dark \(validate, a static estimate, not the same figure\)/);
    for (const k of ["renderer", "desktop", "cli", "stage"]) assert.ok(rt[k], `runtime names the ${k}`);
    assert.deepStrictEqual([rt.restarts.count, rt.restarts.reimplemented], [0, false]);
    return rt;
  };
  const live = async (t) => {
    const { findBrowser } = await load("capture.mjs");
    const { findAsar } = await load("preview.mjs");
    try { findBrowser(); } catch { t.skip("no Edge, Chrome or Chromium here"); return false; }
    try { findAsar(); } catch { t.skip("no Claude Desktop install here"); return false; }
    if (cp.spawnSync("claude", ["--version"], { stdio: "ignore" }).status !== 0) { t.skip("no claude CLI on the PATH"); return false; }
    return true;
  };

  test("--measure: a still Shader rests once it passes 90 calm frames, and a moving one never rests", { timeout: 360000 }, async (t) => {
    if (!(await live(t))) return;
    const still = measure(t, "desktop-preview-shader", 4000);
    assert.ok(still.rests >= 1 && still.firstRestFrame >= 91, JSON.stringify(still.last));
    assert.deepStrictEqual(still.stops, []);
    const moving = measure(t, "desktop-preview-shader-time", 4000);
    assert.ok(moving.frames > 91, `moving fixture drew ${moving.frames} frames`);
    assert.strictEqual(moving.rests, 0, JSON.stringify(moving.last));
  });

  test("--measure: a black-white flicker stops with flash, and a heavy Shader reports any stop it reaches", { timeout: 360000 }, async (t) => {
    if (!(await live(t))) return;
    assert.deepStrictEqual(measure(t, "desktop-preview-shader-flash", 8000).stops, ["flash"]);
    const heavy = measure(t, "desktop-preview-shader-heavy", 8000);
    assert.ok(heavy.stops.every((s) => ["slow", "lost", "unfit"].includes(s)), JSON.stringify(heavy.stops));
    t.diagnostic(`heavy: stops ${heavy.stops.join(",") || "none"}, ms per frame ${JSON.stringify(heavy.msPerFrame)}, sharpness ${JSON.stringify(heavy.sharpness)}`);
  });
});

describe("asar reader", () => {
  function asar(files) {
    let offset = 0;
    const data = [];
    const node = { files: {} };
    for (const [name, text] of Object.entries(files)) {
      const buf = Buffer.from(text);
      node.files[name] = { size: buf.length, offset: String(offset) };
      offset += buf.length;
      data.push(buf);
    }
    const json = Buffer.from(JSON.stringify(node));
    const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4);
    json.copy(padded);
    const head = Buffer.alloc(16);
    head.writeUInt32LE(4, 0);
    head.writeUInt32LE(8 + padded.length, 4);
    head.writeUInt32LE(4 + padded.length, 8);
    head.writeUInt32LE(json.length, 12);
    const file = path.join(tmp(), "app.asar");
    fs.writeFileSync(file, Buffer.concat([head, padded, ...data]));
    return file;
  }

  test("extracts packed files", async () => {
    const { extractAsar } = await load("asar.mjs");
    const out = tmp();
    assert.strictEqual(extractAsar(asar({ "index.html": "<html>", "a.js": "x" }), out), 2);
    assert.strictEqual(fs.readFileSync(path.join(out, "index.html"), "utf8"), "<html>");
  });

  test("refuses an entry that escapes the output folder", async () => {
    const { extractAsar } = await load("asar.mjs");
    assert.throws(() => extractAsar(asar({ "../evil.js": "x" }), path.join(tmp(), "out")), /escapes the output folder/);
  });
});
