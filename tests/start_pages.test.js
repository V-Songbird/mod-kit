/*@LAYOUT_INDEX
 * Every start page's skeleton, taken from the page as it is written, is a mod that passes the kit's own check and draws.
 * FILL: what each page says is yours, the least that makes its skeleton whole.
 * modFrom: writes one page's skeleton, contract and test as a mod in a temp folder.
 * check: mod-check on each mod, all at once; it needs the engine's types, so it is skipped where none are found.
 * look: the preview of each, two at a time; it needs Claude Desktop and Claude Code, so it is skipped without them.
 * long words: the band and the pane again, with words too long for their place and with nothing to list.
 */
"use strict";
const { describe, test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const ROOT = path.join(__dirname, "..");
const PAGES = path.join(ROOT, "skills", "mod-native-guide", "references");
const PREVIEW = path.join(ROOT, "scripts", "desktop-preview");

const bandOf = (name) => `const readInfo = async (_: EngineInterface): Promise<Info> => ({ name: '${name}', detail: '2 changed files' })`;
const paneOf = (items) => [
  "const EMPTY: Data = { items: [], error: null }",
  "const cut = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text)",
  "const summaryOf = (d: Data) => (d.items.length === 0 ? 'No notes' : d.items.length === 1 ? '1 note' : `${d.items.length} notes`)",
  "const showMore = () => {}",
  `const readAll = async (_: EngineInterface): Promise<Data> => ({ error: null, items: ${items} })`,
].join("\n");

const FILL = {
  band: {
    types: "export type Info = { name: string; detail: string }",
    code: bandOf("main"),
    look: ["band"],
  },
  pane: {
    types: "export type Data = { items: { id: string; label: string; folder: string; file: string }[]; error: string | null }",
    code: paneOf("[1, 2, 3, 4, 5, 6].map((n) => ({ id: `n${n}`, label: `Note ${n}`, folder: 'src/', file: `file-${n}.ts:${n}` }))"),
    look: ["pane my-pane"],
  },
  footer: { types: "", code: "const countNotes = async (_: EngineInterface): Promise<number | null> => 3", look: ["footer"] },
  transcript: {
    types: "",
    code: [
      "export const tookNote = (ms: number | undefined) => (ms === undefined || ms < 1000 ? null : `Took ${(ms / 1000).toFixed(1)} s`)",
      "export const readingNote = (text: string) => { const words = text.split(/\\s+/).length; return words < 5 ? null : `${words} words` }",
    ].join("\n"),
    look: ["message"],
  },
  theme: {
    types: "",
    code: "",
    look: ["theme"],
    copies: ["make-colors.js", "make-colors.d.ts"],
    // Page, ink and muted text of light and of dark, then accent, danger, success, warning and pro.
    holes: ["#efe6d3", "#2a241d", "#6a5f50", "#1f1a15", "#f0e7d7", "#aca08d", "#2f5d8c", "#b3392f", "#4e7d3a", "#a86f14", "#6d4f94"],
  },
};
const KINDS = Object.keys(FILL);

const load = (file) => import(pathToFileURL(path.join(PREVIEW, file)).href);
const run = (args) => new Promise((ok) => {
  const p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, CLAUDE_CODE_PLUGIN_DIRS: "", CLAUDE_CODE_PLUGIN_DIR_WATCH: "" } });
  let out = "";
  p.stdout.on("data", (d) => { out += d; });
  p.stderr.on("data", (d) => { out += d; });
  p.on("close", (code) => ok({ code, out }));
});

/** The folder of the newest plugin-authoring skill the CLI unpacked here, or null. */
function bundledGuide() {
  const root = path.join(os.tmpdir(), "claude", "bundled-skills");
  const found = [];
  for (const v of fs.existsSync(root) ? fs.readdirSync(root) : []) for (const h of fs.readdirSync(path.join(root, v))) {
    const dir = path.join(root, v, h, "plugin-authoring");
    if (fs.existsSync(path.join(dir, "make-colors.js"))) found.push([fs.statSync(dir).mtimeMs, dir]);
  }
  return found.sort((a, b) => b[0] - a[0])[0]?.[1] ?? null;
}

describe("the start pages' skeletons", () => {
  let tmp;
  const guide = bundledGuide();
  const noTypes = guide ? false : "no plugin-authoring skill unpacked here, so there are no engine types to check against";
  const dirOf = (kind) => path.join(tmp, `my-${{ footer: "chip", transcript: "rows" }[kind] ?? kind}`);

  /** The page's skeleton, contract and test, with what the page leaves to its reader, as a mod in `dir`. */
  const modFrom = (kind, dir = dirOf(kind), isFilled = true, code = FILL[kind].code) => {
    const page = fs.readFileSync(path.join(PAGES, `start-${kind}.md`), "utf8");
    const blocks = [...page.matchAll(/```tsx\n([\s\S]*?)```/g)].map((m) => m[1]);
    const contract = page.match(/`(declare module 'claude-code' \{[^`]*\})`/)?.[1];
    const { types, copies = [], holes = [] } = FILL[kind];
    assert.strictEqual(blocks[0].match(/'#\.{6}'/g)?.length ?? 0, holes.length, `start-${kind}.md: one color for each hole`);
    for (const hex of isFilled ? holes : []) blocks[0] = blocks[0].replace("'#......'", `'${hex}'`);
    const own = types.match(/type (\w+)/)?.[1];
    for (const d of [".claude-plugin", "hooks", "types", "tests"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude-plugin", "plugin.json"), JSON.stringify({ name: path.basename(dir), version: "0.1.0", description: "A start page's skeleton", ...(contract && { types: "./types/index.d.ts" }) }));
    fs.writeFileSync(path.join(dir, "hooks", "hooks.json"), '{ "modules": ["./register.tsx"] }');
    fs.writeFileSync(path.join(dir, "hooks", "register.tsx"), `${own ? `import type { ${own} } from '../types'\n` : ""}${blocks[0]}\n${code}\n`);
    if (contract) fs.writeFileSync(path.join(dir, "types", "index.d.ts"), `${types}\n${contract}\n`);
    if (blocks[1]) fs.writeFileSync(path.join(dir, "tests", "page.test.tsx"), blocks[1]);
    for (const f of copies) if (guide) fs.copyFileSync(path.join(guide, f), path.join(dir, "hooks", f));
    return dir;
  };

  /** Why nothing can be drawn on this computer, or null. */
  const cannotDraw = async () => {
    const { findBrowser } = await load("capture.mjs");
    const { findAsar } = await load("preview.mjs");
    try { findBrowser(); await findAsar(); } catch (e) { return e.message; }
    return noTypes || null;
  };

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mod-kit-start-pages-"));
    for (const kind of KINDS) modFrom(kind);
  });
  after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

  test("pass mod-check: validate, their own tests, colors, look and types", { skip: noTypes }, async () => {
    const reports = await Promise.all(KINDS.map(async (kind) => {
      const r = await run([path.join(ROOT, "scripts", "mod-check.mjs"), "--json", dirOf(kind)]);
      return { kind, code: r.code, out: r.out };
    }));
    for (const { kind, code, out } of reports) assert.strictEqual(code, 0, `start-${kind}.md: ${out}`);
  });

  test("draw in the installed app with nothing refused and no diagnostic", async (t) => {
    const why = await cannotDraw();
    if (why) return t.skip(why);
    const shots = path.join(tmp, "shots");
    const draw = async (kind) => {
      const r = await run([path.join(PREVIEW, "preview.mjs"), "--plugin", dirOf(kind), "--crop", "--shots", path.join(shots, kind)]);
      assert.strictEqual(r.code, 0, `start-${kind}.md: ${r.out}`);
      for (const place of FILL[kind].look) assert.match(r.out, new RegExp(`^looked at ${place}`, "m"), `start-${kind}.md: ${r.out}`);
      for (const line of r.out.split("\n").filter((l) => l.startsWith("diagnostics "))) assert.match(line, /: none$/, `start-${kind}.md: ${line}`);
    };
    // A theme with a color left out must not load, so nobody ships the page's own palette, and one Desktop would not
    // paint must say why, in the words the mod logged.
    const refused = (name, fill, says) => async () => {
      const mod = modFrom("theme", path.join(tmp, name), Boolean(fill));
      if (fill) fs.writeFileSync(path.join(mod, "hooks", "register.tsx"), fill(fs.readFileSync(path.join(mod, "hooks", "register.tsx"), "utf8")));
      const r = await run([path.join(PREVIEW, "preview.mjs"), "--plugin", mod, "--shots", path.join(shots, name)]);
      assert.strictEqual(r.code, 1, r.out);
      assert.match(r.out, says);
    };
    const jobs = [
      ...KINDS.map((kind) => () => draw(kind)),
      refused("holed-theme", null, /^FAILED the mod did not load: .*#\.{6}/m),
      refused("faint-theme", (code) => code.replace("muted: '#6a5f50'", "muted: '#d8cdb8'"), /^the mod logged: Theme not set: Desktop won't paint this theme/m),
    ];
    for (let i = 0; i < jobs.length; i += 2) await Promise.all(jobs.slice(i, i + 2).map((job) => job()));
  });

  // Each of these reached a session that had copied the page: a long name broke the band over three lines, a long path
  // lost its file name, and an empty pane said twice that it was empty.
  test("hold long words, and say once that there is nothing", async (t) => {
    const why = await cannotDraw();
    if (why) return t.skip(why);
    const deep = "a-long-folder-name/".repeat(6);
    /** What each mode drew: every word, and the right edge of the place that holds them. */
    const drawn = async (kind, name, code) => {
      const mod = modFrom(kind, path.join(tmp, name, `my-${kind}`), true, code);
      const shots = path.join(tmp, "shots", name);
      const r = await run([path.join(PREVIEW, "preview.mjs"), "--plugin", mod, "--crop", "--size", "560x900", "--shots", shots]);
      assert.strictEqual(r.code, 0, `${name}: ${r.out}`);
      return ["light", "dark"].map((mode) => {
        const { texts, region } = JSON.parse(fs.readFileSync(path.join(shots, `preview-${mode}.json`), "utf8"));
        return { texts, end: region.x + region.w, said: `${name}, ${mode}: ${JSON.stringify(texts)}` };
      });
    };
    const row = (id, folder) => `{ id: '${id}', label: 'Note ${id}', folder: '${folder}', file: 'NotificationPreferences.tsx:12' }`;
    const [band, pane] = await Promise.all([
      drawn("band", "long-name", bandOf(deep)),
      drawn("pane", "long-path", paneOf(`[${row("a", "src/")}, ${row("b", deep)}]`)),
    ]);
    const empty = await drawn("pane", "nothing", paneOf("[]"));

    for (const { texts, end, said } of band) {
      assert.deepStrictEqual(texts.map((x) => x.text.slice(0, 15)), ["a-long-folder-n", "2 changed files", "Refresh"], said);
      for (const [i, x] of texts.entries()) {
        assert.ok(x.h < 30 && Math.abs(x.y - texts[0].y) < 2, `the name and its detail share one line. ${said}`);
        assert.ok(x.w > 40 && x.x + x.w <= (texts[i + 1]?.x ?? end), `nothing is squeezed out, lies over the next or leaves the band. ${said}`);
      }
    }
    for (const { texts, end, said } of pane) {
      const [short, long] = texts.filter((x) => x.text === "NotificationPreferences.tsx:12");
      assert.ok(short.x + short.w < end - 100, `after a short folder the file name has room to spare, so it is whole. ${said}`);
      assert.ok(long.w === short.w && long.x + long.w <= end, `the deep folder gives way, not the file name. ${said}`);
    }
    for (const { texts, said } of empty) assert.deepStrictEqual(texts.map((x) => x.text), ["No notes", "Refresh"], said);
  });
});
