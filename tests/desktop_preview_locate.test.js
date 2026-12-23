"use strict";

// The Desktop preview locator on the Desktop 19.9903 layout: the sites chunk no longer holds ENGINE_MOUNTS, the
// ThemeGround parser stays in another chunk, and the footer and ground anchors declare with var; and on 19.56994, which
// writes the class of the element that holds a drawing in the element itself. Every fixture is synthetic; no app code
// is used.

const { test, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const load = () => import(pathToFileURL(path.join(__dirname, "..", "scripts", "desktop-preview", "locate.mjs")).href);
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });

// The smallest bundle the locator reads, with each chunk's text given by the caller.
function bundle(chunks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-locate-test-"));
  dirs.push(root);
  const v1 = path.join(root, "assets", "v1");
  fs.mkdirSync(v1, { recursive: true });
  fs.writeFileSync(path.join(root, "index.html"), "<html>");
  for (const [name, text] of Object.entries(chunks)) fs.writeFileSync(path.join(v1, name), text);
  return root;
}

const engine = [
  '"data-engine-row";liftsHoverCards;',
  "Ld(e.host,e.surfaceCss);",
  "Vd(e.host,t,{handlers:h});",
  'var Df=["pointer-events-auto isolate"];jsS("div",{"data-engine-site-drawn":d,className:Df});',
  'Hm={display:"block",minWidth:0};',
  '({"data-plugin-drawn":a,...b,className:"host-cls"});',
  "let{shapeTree:p,x}=e,q=p===void 0?Yf:p;",
  'function band(e){let s=e.shapeTree??fh;return {component:"AbovePrompt",className:Sm,surfaceCss:xm}}',
  '({component:"Pane",instanceId:i,className:"pane-cls"});',
  ',UB={surfaceCss:yf,shapeTree:vo};function Th(e,t){var n=e!==null&&e.scrollWidth>e.clientWidth;return n}var aB={component:"SessionMode"};',
].join("\n");
const sites = (ground) => [
  'function Ea(e,t,n){let r=Q(e,"data-engine-glass")}',
  ground ?? "",
  ",so={surfaceCss:ya,shapeTree:sh(x)};function lz(e){return{matchMedia:1}}",
  'function lo(e){let t=e.createElement("div");return t.setAttribute("aria-hidden","true"),t.setAttribute("inert",""),t}',
  'function uo(e,t){e.toggleAttribute("data-engine-backdrop-unseen",!t)}',
  'function Ji(e){let t=Q(e,"data-engine-backdrop-on")}',
].join("\n");
const theme = 'function at(n,o={}){if(o.target===void 0&&typeof document>"u")throw Error("applyTheme needs a document")}export{at as t};';
const yw = "function yw(e){if(!nD(e)||PR(e.scene)||PR(e.glass))return null;var{color:t}=e;return{style:{}}}";

test("reads the Desktop 19.9903 layout: a sites chunk without ENGINE_MOUNTS, the ground parser in its own copy, a var footer", async () => {
  const { locate } = await load();
  const root = bundle({ "engine.js": engine, "sites.js": sites(), "theme.js": theme, "mounts.js": `ENGINE_MOUNTS;${yw}` });
  const r = locate(root);
  assert.strictEqual(r.sitesFile, "sites.js");
  assert.deepStrictEqual([r.extra.footerSite, r.extra.footerCss, r.extra.footerShaper, r.extra.stillGround], ["UB", "yf", "vo", undefined]);
  assert.deepStrictEqual(r.ground, { groundFile: "mounts.js", patched: "/assets/v1/__preview-ground.js", stillGround: "yw" });
  assert.match(fs.readFileSync(path.join(root, "assets", "v1", "__preview-ground.js"), "utf8"), /\nexport\{yw as __stillGround\};\n$/);
});

test("reads the class of the element that holds a drawing from a list of pieces and, as Desktop 19.56994 writes it, from the element", async () => {
  const { locate } = await load();
  const list = 'var Df=["pointer-events-auto isolate"];jsS("div",{"data-engine-site-drawn":d,className:Df});';
  const siteClass = (text) => locate(bundle({ "engine.js": engine.replace(list, () => text), "sites.js": sites(yw), "theme.js": theme })).names.siteClass.value;
  const inPlace = (cls) => `(jsS("div",{ref:b,role:"group","data-engine-site":n,"data-engine-site-instance":r,"data-engine-site-drawn":_e,className:${cls},children:c}));`;
  assert.strictEqual(siteClass(`var c$=["pointer-events-auto isolate -mx-1","px-1 outline-none","[contain:paint]"].join(" ");${inPlace("c$")}`), "pointer-events-auto isolate -mx-1 px-1 outline-none [contain:paint]");
  assert.strictEqual(siteClass(inPlace('"pointer-events-auto isolate px-1 [contain:paint]"')), "pointer-events-auto isolate px-1 [contain:paint]");
  assert.strictEqual(siteClass(`var a=["pointer-events-auto isolate of another"].join(" ");${inPlace('"pointer-events-auto isolate"')}`), "pointer-events-auto isolate", "the element says which class is its own");
  // A class it cannot read whole is a reason, never a drawing with part of it.
  for (const [form, why] of [
    [inPlace("c$"), "a name with no list"],
    [`var c$=["a"].join(" "),b=["c"];function f(){var c$=["b"]}${inPlace("c$")}`, "a name with two lists"],
    [inPlace('"pointer-events-auto isolate "+x'), "the start of a longer text"],
    [inPlace('x?"pointer-events-auto isolate":"b"'), "one of two"],
    [`var c$=["pointer-events-auto isolate",x].join(" ");${inPlace("c$")}`, "a list with a piece that is no text"],
  ]) assert.throws(() => siteClass(form), /anchor "siteClass" not found in engine\.js/, why);
});

test("a ground parser in the sites chunk needs no ground copy", async () => {
  const { locate } = await load();
  const root = bundle({ "engine.js": engine, "sites.js": sites(yw), "theme.js": theme });
  const r = locate(root);
  assert.strictEqual(r.extra.stillGround, "yw");
  assert.strictEqual(r.ground, null);
  assert.strictEqual(fs.existsSync(path.join(root, "assets", "v1", "__preview-ground.js")), false);
});
