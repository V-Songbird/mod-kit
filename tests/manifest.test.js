"use strict";
// One version and one description of the plugin, wherever they are written: a release that bumps one place and forgets
// another would ship two numbers.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const plugin = JSON.parse(read(".claude-plugin/plugin.json"));
const market = JSON.parse(read(".claude-plugin/marketplace.json"));

test("every place that writes the version writes the same one", () => {
  const found = { "plugin.json": plugin.version, "marketplace.json": market.version, "marketplace.json, its plugin": market.plugins[0].version };
  for (const { name } of fs.readdirSync(path.join(ROOT, "skills"), { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(`skills/${name}/SKILL.md`))[1];
    found[`skills/${name}`] = /^metadata:\r?\n {2}version: "([^"]+)"/m.exec(head)?.[1];
  }
  assert.deepStrictEqual(found, Object.fromEntries(Object.keys(found).map((place) => [place, plugin.version])));
});

test("the marketplace describes the plugin in the plugin's own words", () => {
  assert.strictEqual(market.plugins[0].description, plugin.description);
});
