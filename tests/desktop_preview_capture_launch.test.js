"use strict";

// How the Desktop preview starts its headless browser. The "browser" here is this Node binary, which refuses the
// browser's first flag, prints why to stderr and exits 9: no browser is needed.

const { test, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const CAPTURE = pathToFileURL(path.join(__dirname, "..", "scripts", "desktop-preview", "capture.mjs")).href;
const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "capture-launch-")); dirs.push(d); return d; };
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const withBrowser = async (bin, fn) => {
  const before = process.env.PREVIEW_BROWSER;
  process.env.PREVIEW_BROWSER = bin;
  try { return await fn(); } finally { if (before === undefined) delete process.env.PREVIEW_BROWSER; else process.env.PREVIEW_BROWSER = before; }
};

test("the browser's stderr goes to a log file in its profile, never a pipe to this process", async () => {
  const { launchBrowser } = await import(CAPTURE);
  const profile = tmp();
  const { proc, errLog } = await withBrowser(process.execPath, () => launchBrowser(profile, 320, 200));
  // A pipe would show here as a stream; on Windows a process the browser starts can hold it open past the browser.
  assert.strictEqual(proc.stderr, null);
  assert.strictEqual(path.dirname(errLog), profile);
  const code = await new Promise((ok) => proc.on("exit", ok));
  assert.strictEqual(code, 9);
  assert.match(fs.readFileSync(errLog, "utf8"), /bad option: --headless=new/);
});

test("a browser that exits before DevTools starts fails the capture with its stderr's last lines", async () => {
  const { capture } = await import(CAPTURE);
  await withBrowser(process.execPath, () =>
    assert.rejects(capture([{ url: "http://127.0.0.1:9/", name: "a" }], tmp(), 320, 200), /browser exited with 9 before DevTools started: .*bad option: --hide-scrollbars$/s));
});

test("a browser that cannot start fails the capture at once and says so", async () => {
  const { capture } = await import(CAPTURE);
  const from = Date.now();
  await withBrowser(path.join(tmp(), "gone.exe"), () =>
    assert.rejects(capture([{ url: "http://127.0.0.1:9/", name: "a" }], tmp(), 320, 200), /the browser did not start: .*ENOENT/s));
  // Waiting for DevTools would take a minute.
  assert.ok(Date.now() - from < 20000, `${Date.now() - from} ms`);
});
