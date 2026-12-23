"use strict";

// The pre-commit hook prints only the suite's summary, and after it the
// failing tests when one fails, instead of the whole spec output, and all of
// it when the run dies before the summary. It runs here against a fixture
// repository with its own tests/, so the result does not depend on this
// plugin's suite. Every path is taken from the plugin root, so this file
// passes unchanged in each plugin that carries the same
// scripts/git-hooks/pre-commit.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

// The spawn limit this plugin's tests/helpers.js exports, or 30 s where it
// exports none, so the file stays the same in every plugin that carries it.
const SPAWN_TIMEOUT_MS = (() => {
  try {
    return require("./helpers").SPAWN_TIMEOUT_MS || 30000;
  } catch {
    return 30000;
  }
})();
const PRE_COMMIT = path.join(__dirname, "..", "scripts", "git-hooks", "pre-commit");

// Only a fixture run sets this, so the crash fixture never kills another runner.
const CRASH_MARKER = "PRE_COMMIT_TEST_KILL_RUNNER";
// The reporter must print the first fixture test's line before the runner dies.
const CRASH_DELAY_MS = 2000;

// Windows can hold a folder for a moment after the program that used it ended.
const GONE = { recursive: true, force: true, maxRetries: 50, retryDelay: 100 };

// A temporary Git repository with an empty tests/, and a function that runs
// the hook there.
function fixture() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "pre-commit-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  const tests = path.join(root, "tests");
  const run = () => {
    const result = cp.spawnSync(process.execPath, [PRE_COMMIT], { cwd: root, env, encoding: "utf8", timeout: SPAWN_TIMEOUT_MS });
    if (result.error && result.error.code === "ETIMEDOUT") throw new Error(`pre-commit timed out after ${SPAWN_TIMEOUT_MS} ms`);
    if (result.error) throw result.error;
    return { ...result, stdout: result.stdout.replace(/\x1b\[[\d;]*m/g, "") };
  };
  try {
    cp.execFileSync("git", ["init", "-q"], { cwd: root, env, stdio: "pipe" });
    fs.mkdirSync(tests);
  } catch (error) {
    fs.rmSync(root, GONE);
    throw error;
  }
  return { root, env, tests, run };
}

test("prints the summary, and the failing tests only when one fails", () => {
  const { root, tests, run } = fixture();
  try {
    fs.writeFileSync(path.join(tests, "pass.test.js"), 'require("node:test")("fixture passes", () => {});\n');
    fs.writeFileSync(
      path.join(tests, "fail.test.js"),
      'require("node:test")("fixture fails", () => { throw new Error("fixture failure"); });\n'
    );

    const bad = run();
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /^ℹ tests 2\n/);
    assert.match(bad.stdout, /failing tests:[\s\S]*fixture fails[\s\S]*fixture failure/);
    assert.doesNotMatch(bad.stdout, /fixture passes/);
    assert.match(bad.stderr, /\[pre-commit\] `node --test tests\/\*\.test\.js` failed/);

    fs.unlinkSync(path.join(tests, "fail.test.js"));
    const good = run();
    assert.equal(good.status, 0);
    assert.match(good.stdout, /^ℹ tests 1\n[\s\S]*ℹ pass 1\n[\s\S]*ℹ fail 0\n/);
    assert.deepEqual(good.stdout.split("\n").filter((line) => line && !line.startsWith("ℹ ")), []);
  } finally {
    fs.rmSync(root, GONE);
  }
});

test("prints all of the output when the run dies before its summary", () => {
  const { root, env, tests, run } = fixture();
  try {
    env[CRASH_MARKER] = "1";
    fs.writeFileSync(
      path.join(tests, "crash.test.js"),
      [
        'const { test } = require("node:test");',
        'test("fixture passes before the crash", () => {});',
        'test("fixture kills the runner", async () => {',
        `  await new Promise((resolve) => setTimeout(resolve, ${CRASH_DELAY_MS}));`,
        `  if (process.env.${CRASH_MARKER} === "1") { process.kill(process.ppid, "SIGKILL"); process.exit(1); }`,
        "});",
        "",
      ].join("\n")
    );

    const crashed = run();
    assert.notEqual(crashed.status, 0);
    assert.match(crashed.stdout, /fixture passes before the crash/);
    assert.doesNotMatch(crashed.stdout, /ℹ tests/);
  } finally {
    // Windows can keep the killed runner's directory locked for seconds after
    // it exits; a leftover temp directory is not what this test checks.
    try {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    } catch (error) {
      if (error.code !== "EBUSY" && error.code !== "EPERM") throw error;
    }
  }
});

test("blocks a commit when a staged deletion breaks an asset link even with passing tests", () => {
  const { root, env, tests, run } = fixture();
  const git = (args) => cp.execFileSync("git", args, { cwd: root, env, stdio: "pipe" });
  try {
    fs.writeFileSync(path.join(tests, "pass.test.js"), 'require("node:test")("fixture passes", () => {});\n');
    fs.mkdirSync(path.join(root, "assets"), { recursive: true });
    fs.writeFileSync(path.join(root, "assets", "diagram.svg"), "<svg/>");
    fs.writeFileSync(
      path.join(root, "README.md"),
      [
        '<p><a href="#a">A</a> <a href="#b">B</a> <a href="#c">C</a></p>',
        '<img src="assets/diagram.svg" />',
        "## A",
        "## B",
        "## C",
        "",
      ].join("\n")
    );
    git(["add", "."]);
    git(["-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false",
      "commit", "-q", "--no-verify", "-m", "initial"]);

    git(["rm", "-q", "assets/diagram.svg"]);
    const blocked = run();
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /"assets\/diagram\.svg" points at a file or asset that does not exist/);
  } finally {
    fs.rmSync(root, GONE);
  }
});

test("CI workflow checks root marketplace version, plugin icon existence, and private-details on main pushes", () => {
  const workflowPath = path.join(__dirname, "..", ".github", "workflows", "test.yml");
  const workflow = fs.readFileSync(workflowPath, "utf8");

  // Extract the exact Manifests parse node -e snippet from CI and execute it on fixtures.
  const manifestMatch = workflow.match(/- name: Manifests parse\r?\n\s+run: \|\r?\n\s+node -e '\r?\n([\s\S]*?)\r?\n\s+'/);
  assert.ok(manifestMatch, "Manifests parse node -e block not found in test.yml");
  const manifestScript = manifestMatch[1];

  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "ci-manifest-"));
  const runManifestCheck = () =>
    cp.spawnSync(process.execPath, ["-e", manifestScript], { cwd: dir, encoding: "utf8", timeout: SPAWN_TIMEOUT_MS });
  try {
    fs.mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(dir, "assets", "icon.png"), "png");
    const writeManifests = (plugin, marketplace) => {
      fs.writeFileSync(path.join(dir, ".claude-plugin", "plugin.json"), JSON.stringify(plugin));
      fs.writeFileSync(path.join(dir, ".claude-plugin", "marketplace.json"), JSON.stringify(marketplace));
    };

    writeManifests(
      { version: "1.0.0", icon: "./assets/icon.png" },
      { version: "1.0.0", plugins: [{ version: "1.0.0" }] }
    );
    assert.equal(runManifestCheck().status, 0);

    // Mismatched root marketplace version must fail even when plugins[0].version matches.
    writeManifests(
      { version: "1.0.0", icon: "./assets/icon.png" },
      { version: "0.9.0", plugins: [{ version: "1.0.0" }] }
    );
    assert.notEqual(runManifestCheck().status, 0);

    // Missing icon file must fail.
    writeManifests(
      { version: "1.0.0", icon: "./assets/missing.png" },
      { version: "1.0.0", plugins: [{ version: "1.0.0" }] }
    );
    assert.notEqual(runManifestCheck().status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // private-details job must run on both pull_request and push events.
  const detailsSection = workflow.slice(workflow.indexOf("private-details:"), workflow.indexOf("  test:"));
  assert.match(detailsSection, /github\.event_name == 'pull_request' \|\| github\.event_name == 'push'/);
  assert.match(detailsSection, /github\.event\.before/);
  assert.match(detailsSection, /github\.event_name == 'push'.*secrets\.PRIVATE_DETAILS/);
});
