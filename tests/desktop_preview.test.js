"use strict";

// The Desktop preview script: its settings reader keeps only the listed keys, its locator names the anchor a new
// build broke, its cache never lands in a Git work tree, its server answers only loopback requests for its own files,
// and its asar reader never writes outside its output folder. Every fixture is synthetic; no app code is used.

const { test, describe, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const cp = require("node:child_process");
const { pathToFileURL } = require("node:url");

const DIR = path.join(__dirname, "..", "scripts", "desktop-preview");
const load = (name) => import(pathToFileURL(path.join(DIR, name)).href);
const made = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-preview-test-")); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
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
    'var Df=["pointer-events-auto isolate"];',
    'Hm={display:"block",minWidth:0};',
    '({"data-plugin-drawn":a,...b,className:"host-cls"});',
    "let{shapeTree:p,x}=e,q=p===void 0?Yf:p;",
    'function band(e){let s=e.shapeTree??fh;return {component:"AbovePrompt",className:Sm,surfaceCss:xm}}',
    '({component:"Pane",instanceId:i,className:"pane-cls"});',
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
    assert.deepStrictEqual(["attach", "build", "siteClass", "defaultShaper", "bandShaper", "bandClass", "bandCss", "glass", "backdropSite", "backdropLayer", "backdropMark", "backdropOn", "applyTheme"].map(value),
      ["Ld", "Vd", "Df", "Yf", "fh", "Sm", "xm", "Ea", "so", "lo", "uo", "Ji", "t"]);
    assert.strictEqual(value("hostClass"), "host-cls");
    assert.strictEqual(value("paneClass"), "pane-cls");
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

  // Desktop 18.19841 binds the tree to a local before its checks, then runs the schema's safeParse.
  test("finds the Desktop 18.19841 wire validator, and names why wire validation is unavailable", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle({ layout: "18.19841" });
    const wire = path.join(bundle, "assets", "v1", "wire.js");
    const head = 'var x="pressableLinks",y="client_modules",z=262144;';
    fs.writeFileSync(wire, `${head}function Pt(e){let t=typeof e=="object"&&e&&"tree"in e?e.tree:void 0;if(!ke(t)||_t(t))return null;let n=Nt.safeParse(e);if(!n.success)return null;return n.data}`);
    const r = locate(bundle);
    assert.deepStrictEqual([r.wire, r.wireMissing], [{ wireFile: "wire.js", patched: "/assets/v1/__preview-wire.js", parseRender: "Pt" }, null]);
    assert.match(fs.readFileSync(path.join(bundle, "assets", "v1", "__preview-wire.js"), "utf8"), /\nexport\{Pt as __parseRender\};\n$/);
    fs.writeFileSync(wire, `${head}function Pt(e){return e}`);
    const noAnchor = locate(bundle);
    assert.deepStrictEqual([noAnchor.wire, noAnchor.wireMissing], [null, 'anchor "parseRender" not found in wire.js']);
    // The page reads the reason from the names file the locator writes.
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(bundle, "__preview-names.json"), "utf8")).wireMissing, 'anchor "parseRender" not found in wire.js');
    fs.rmSync(wire);
    const noChunk = locate(bundle);
    assert.deepStrictEqual([noChunk.wire, noChunk.wireMissing], [null, 'no chunk holds "pressableLinks", "client_modules" and "262144"']);
  });

  // A hand-written size pre-check with other minified names and other figures than any Desktop build.
  test("reads the installed build's size pre-check limits, and names why they are absent", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle();
    const missing = locate(bundle);
    assert.deepStrictEqual([missing.sizeLimits, missing.sizeLimitsMissing, missing.names.build.value], [null, 'no chunk holds "above:0,nesting:1" and "JSON.parse"', "Vd"]);
    const chunk = path.join(bundle, "assets", "v1", "pre.js");
    const pre = 'function Qx(e){let s=[{value:e,above:0,nesting:1}],c=0;for(let e=s.pop();e!==void 0;e=s.pop()){let{value:u,above:v,nesting:w}=e;if(typeof u!="object"||!u)continue;let k=+("type"in u);if(c+=k,c>3e4||v+k-1>40||w>120)return!1;for(let e of Object.values(u))s.push({value:e,above:v+k,nesting:w+1})}return!0}';
    fs.writeFileSync(chunk, `${pre}function Rx(e,t){if(e.length>100000)return null;let q;try{q=JSON.parse(e)}catch{return null}if(!Qx(q))return null;return q}`);
    const r = locate(bundle);
    assert.deepStrictEqual([r.sizeLimits, r.sizeLimitsMissing], [{ file: "pre.js", chars: 100000, nodes: 30000, depth: 40, nesting: 120 }, null]);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(bundle, "__preview-names.json"), "utf8")).sizeLimits, r.sizeLimits, "the page reads them from the names file");
    fs.writeFileSync(chunk, `${pre}function Rx(e){return JSON.parse(e)}`);
    assert.deepStrictEqual([locate(bundle).sizeLimits, locate(bundle).sizeLimitsMissing], [null, 'anchor "sizeLimits" not found in pre.js']);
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

  test("extracts optional footer, stillGround, backdropMovingSite, ThemeStyle and wire-validator anchors when present", async () => {
    const { locate } = await load("locate.mjs");
    const bundle = fakeBundle();
    const v1 = path.join(bundle, "assets", "v1");
    fs.appendFileSync(path.join(v1, "engine.js"), '\n,Wh={surfaceCss:Uh,shapeTree:Vh};function Gh(e,t){let n=e.scrollWidth>e.clientWidth;return n}var Kh={component:"SessionMode"};');
    fs.writeFileSync(path.join(v1, "sites.js"), [
      "ENGINE_MOUNTS;",
      'function Ea(e,t,n){let r=Q(e,"data-engine-glass")}',
      'function ua(e){if(!F(e)||ia(e.scene)||ia(e.glass))return null;let{color:t}=e;return{style:{}}}',
      'function Ia(e){if(e.length>131072)return null;return e}',
      "var oo={surfaceCss:ya,shapeTree:ao(Va)},so={surfaceCss:ya,shapeTree:sh(x)};function lz(e){return{matchMedia:1}}",
      'function lo(e){let t=e.createElement("div");return t.setAttribute("aria-hidden","true"),t.setAttribute("inert",""),t}',
      'function uo(e,t){e.toggleAttribute("data-engine-backdrop-unseen",!t)}',
      'function Ji(e){let t=Q(e,"data-engine-backdrop-on")}',
    ].join("\n"));
    fs.writeFileSync(path.join(v1, "style.css"), "[data-engine-style]{color:inherit}");
    fs.writeFileSync(path.join(v1, "style.js"), 'function ze(e){try{if(!Be(e))throw new P(`style may hold at most 1`)}catch{}}function rn(e,t){let n=new Map,r=[],i=(e,t)=>{for(let[r,i]of Object.entries(t))i!==void 0&&n.set(`--engine-${e}`,i)};return{variables:n}}export{Cn as ThemeStyle};');
    fs.writeFileSync(path.join(v1, "wire.js"), 'var x="pressableLinks",y="client_modules",z=262144;function At(e){if(!Ae(typeof e=="object"&&e&&"tree"in e?e.tree:void 0))return null;return e}');
    const r = locate(bundle);
    assert.deepStrictEqual(r.extra, { footerSite: "Wh", footerCss: "Uh", footerShaper: "Vh", backdropMovingSite: "oo", stillGround: "ua", sanitizeScene: "Ia" });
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
    const actions = parseActions(["--press", "open-btn", "--input", "filter=hello"]);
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
    assert.deepStrictEqual(res.live.actions.map((a) => [a.kind, a.key, a.handled]), [["press", "open-btn", true], ["input", "filter", true]]);
  });
});

describe("preview cache and server", () => {
  test("refuses a cache inside a Git work tree", async () => {
    const { assertOutsideGit } = await load("preview.mjs");
    const repo = tmp();
    cp.execFileSync("git", ["init", "-q", repo]);
    assert.throws(() => assertOutsideGit(path.join(repo, "cache", "6.0")), /inside the Git work tree/);
    assert.doesNotThrow(() => assertOutsideGit(path.join(tmp(), "cache")));
  });

  test("reuses the located bundle index on warm runs and re-locates when the hash changes", async () => {
    const { prepareBundle } = await load("preview.mjs");
    const cache = path.join(tmp(), "warm-cache");
    const bundle = fakeBundle();
    fs.mkdirSync(cache, { recursive: true });
    fs.cpSync(bundle, path.join(cache, "bundle"), { recursive: true });
    const first = prepareBundle({ asar: "unused", version: "1.0", cache });
    const engPath = path.join(cache, "bundle", "assets", "v1", "__preview-engine.js");
    fs.appendFileSync(engPath, "// warm-marker\n");
    prepareBundle({ asar: "unused", version: "1.0", cache });
    assert.match(fs.readFileSync(engPath, "utf8"), /warm-marker/, "warm cache skips rewriting the chunks");
    const namesPath = path.join(cache, "bundle", "__preview-names.json");
    fs.writeFileSync(namesPath, JSON.stringify({ ...first.found, locatorHash: "stale" }));
    prepareBundle({ asar: "unused", version: "1.0", cache });
    assert.doesNotMatch(fs.readFileSync(engPath, "utf8"), /warm-marker/, "a changed locator hash re-runs locate");
  });

  test("accepts all seven site names and parses ordered interactive flags", async () => {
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
});

const pageSource = fs.readFileSync(path.join(DIR, "page", "preview.js"), "utf8");
const pageBlock = (re) => { const m = pageSource.match(re); assert.ok(m, `page/preview.js holds no block matching ${re}`); return m[0]; };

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
    new Function("window", "input", "document", "regionRef", "hostRef", "cs", "innerWidth", "innerHeight", pageBlock(/^window\.__cropClip = [\s\S]*?\n\}\n/m))(
      win, { site: "pane" }, { querySelectorAll: () => [] }, { getBoundingClientRect: () => ({ left: 100, top: 0, right: 110, bottom: 10 }) }, { shadowRoot }, (el) => el.computed, 1000, 1000);
    assert.deepStrictEqual(win.__cropClip(), { x: 76, y: 0, width: 458, height: 34 });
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
  const { checkWireTree, wireVerdict, treeToDraw } = new Function(`${["withWireHandles", "collectDegraded", "checkWireTree", "wireVerdict", "treeToDraw"].map((n) => pageBlock(new RegExp(`^function ${n}\\([\\s\\S]*?\\n\\}\\n`, "m"))).join("\n")}\nreturn { checkWireTree, wireVerdict, treeToDraw }`)();
  const verdict = (tree, validator, missing = null, limits = null) => { const { parsedTree, ...info } = checkWireTree(tree, validator, true, limits); return wireVerdict(info, missing); };
  const wide = { type: "Box", props: {}, children: Array.from({ length: 2001 }, () => "x") };
  // Hands the tree back with each Svg whose alt is empty degraded to a fragment, as the 18.19841 schema does.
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
    assert.deepStrictEqual(diags.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "warn"], ["WIRE_NODE_DEGRADED", "warn"]]);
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

  // The figures 18.19841's own size pre-check holds, as the locator hands them on.
  const own = { file: "pre.js", chars: 262144, nodes: 20000, depth: 32, nesting: 98 };
  const chain = (levels) => { let t = { type: "Box", props: {}, children: [] }; for (let i = 1; i < levels; i++) t = { type: "Box", props: {}, children: [t] }; return t; };
  const nested = (levels) => { let v = "x"; for (let i = 1; i < levels; i++) v = { v }; return { type: "Box", props: { v } }; };
  const ok = (tree, limits) => checkWireTree(tree, undefined, true, limits).limitsOk;

  test("with the build's own limits only typed objects are nodes: 2,001 strings or Boxes pass where the 6.28899.6 limits refuse, 20,001 Boxes do not", () => {
    // Short typed objects, so 20,001 of them stay under the char limit; the pre-check counts any object with a type key.
    const boxes = (n) => ({ type: "Box", children: Array.from({ length: n }, () => ({ type: "T" })) });
    assert.deepStrictEqual([ok(wide, own), ok(boxes(2000), own), ok(wide, null), ok(boxes(2000), null)], [true, true, false, false]);
    assert.deepStrictEqual([ok(boxes(19999), own), ok(boxes(20000), own)], [true, false]);
    assert.deepStrictEqual(checkWireTree(wide, undefined, true, own).limits, { source: "pre.js", chars: 262144, nodes: 20000, depth: 32, nesting: 98 });
    assert.strictEqual(checkWireTree(wide, undefined, true).limits.source, "6.28899.6");
  });

  test("with the build's own limits 33 typed levels pass and 34 do not; the 6.28899.6 limits refuse 32", () => {
    assert.deepStrictEqual([ok(chain(33), own), ok(chain(34), own), ok(chain(31), null), ok(chain(32), null)], [true, false, true, false]);
  });

  test("with the build's own limits nesting 98 passes and 99 does not, and a JSON string of exactly the char limit passes", () => {
    assert.deepStrictEqual([checkWireTree(nested(97), undefined, true, own).nesting, ok(nested(97), own), ok(nested(98), own)], [98, true, false]);
    const sized = (len) => { const t = { type: "Text", props: {}, children: [""] }; t.children[0] = "x".repeat(len - JSON.stringify(t).length); return t; };
    assert.deepStrictEqual([JSON.stringify(sized(262144)).length, ok(sized(262144), own), ok(sized(262145), own), ok(sized(262144), null)], [262144, true, false, false]);
  });

  test("past the build's own limits the tree is refused before any schema: an error and an empty site, with or without a validator", () => {
    const big = chain(34);
    for (const validator of [undefined, refusesTags, degradesBareSvg]) {
      const checked = checkWireTree(big, validator, true, own);
      const { diags } = verdict(big, validator, validator ? null : "no validator", own);
      assert.deepStrictEqual(diags.map((d) => [d.code, d.severity]), [["TREE_LIMIT_EXCEEDED", "error"]]);
      assert.match(diags[0].message, /this Desktop build's own size pre-check .*refuses it before any schema runs; the site clears on screen/);
      assert.strictEqual(treeToDraw(big, checked), null);
    }
    const small = chain(2);
    assert.strictEqual(treeToDraw(small, checkWireTree(small, undefined, true, own)), small, "within the limits and with no validator the input draws");
  });

  test("the page passes the limits the locator read to the wire check", () => {
    assert.match(pageSource, /checkWireTree\(rawTree, WireMod\?\.__parseRender, input\.wireSource === 'cli', info\.sizeLimits \?\? null\)/);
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

describe("frame capture", () => {
  // A page of our own: a SMIL square in a sandboxed iframe, as the app draws an interactive Svg. No app code.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="20"><rect id="sq" width="20" height="20" fill="red"><animate attributeName="x" from="0" to="100" dur="1s" fill="freeze"/></rect></svg>';
  const page = `<!doctype html><iframe sandbox="" srcdoc='${svg}'></iframe><script>onload=()=>{window.__report={iframes:1};window.__done=true}</script>`;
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
