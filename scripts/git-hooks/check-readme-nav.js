#!/usr/bin/env node
"use strict";

// Front-page navigation, heading anchor, relative link, and asset path check.
//
// GitHub builds a heading's anchor from its text, so renaming a section
// silently breaks every link pointing at it from the same page or another one.
// Renaming or deleting a linked file or image breaks links just as quietly.
// This resolves every in-page anchor, every relative link to another page's
// anchor (other.md#section), every anchor-less relative link (other.md,
// LICENSE, references/), and every relative image/asset path (including
// staged deletions).
//
//   node check-readme-nav.js                  -- every Markdown file Git tracks
//   node check-readme-nav.js staged           -- the same, from the index, when a .md file is staged or any file is staged for deletion
//   node check-readme-nav.js a.md b.md        -- those files
//
// The nav line is required of the root README.md only, or of a README.md named
// on the command line. Nested and fixture READMEs need no nav line, though
// their anchors, relative links, and asset paths still have to resolve.

const fs = require("fs");
const path = require("path");
const { execSync, execFileSync } = require("child_process");
const slugCharacters = require("./vendor/github-slugger-regex");

// The minimum that reads as a nav rather than one stray cross-reference.
const MIN_LINKS = 3;

function repoRoot() {
  return execSync("git rev-parse --show-toplevel", { encoding: "utf-8" }).trim();
}

// Preserve Unicode letters and each literal space: removing an em dash
// between two spaces must leave two hyphens, not collapse them into one.
function slug(text) {
  return text.toLowerCase().replace(slugCharacters, "").replace(/ /g, "-");
}

// The lines outside code blocks. A code block is content, not structure. Each
// code line becomes a blank one, so a block still ends a paragraph and no code
// span can open before it and close after it.
//
// A backtick fence's info string holds no backtick, so "```x``` text" is a
// line of text. An indented block opens after a blank line, four columns past
// the content of the innermost list item it sits in, if any. An item opens
// within three columns of that content, so it can nest; an item ends the lists
// indented past it, and a less indented line after a blank one ends the lists
// whose content it does not reach. A paragraph's lazy continuation is never
// code.
function linesOutsideFences(markdown) {
  const lines = [], lists = [];
  let fence = null, code = false, blank = true;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (marker && (fence || marker[1][0] === "~" || !marker[2].includes("`"))) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      lines.push("");
      code = false;
      blank = true;
      continue;
    }
    if (fence) { lines.push(""); continue; }
    const indent = line.replace(/^[ \t]+/, (ws) => { let col = 0; for (const c of ws) col += c === "\t" ? 4 - col % 4 : 1; return " ".repeat(col); }).search(/\S/);
    if (indent === -1) { lines.push(line); blank = true; continue; }
    if ((code || blank) && indent >= (lists.at(-1) ?? 0) + 4) { lines.push(""); code = true; continue; }
    const item = line.match(/^(?:[ \t]*)([-+*]|\d{1,9}[.)])( {1,4}|\t)\S/);
    if (item || blank) while (indent < lists.at(-1)) lists.pop();
    if (item) {
      const marker = indent + item[1].length;
      const content = marker + (item[2] === "\t" ? 4 - marker % 4 : item[2].length);
      if (indent <= (lists.at(-1) ?? 0) + 3) lists.push(content);
    }
    lines.push(line);
    code = blank = false;
  }
  return lines;
}

// A link written in code is an example, not a link -- documentation may show an
// app's `[title](#terminal/<id>)` form, which no heading could ever match.
// An inline span opens on a whole backtick run and closes on a run of exactly
// its length, within a paragraph. A backslash-escaped backtick is text, and a
// run with no closer is text. A removed span leaves a space, so [a]`x`(#b)
// does not turn into a link.
//
// An HTML <code> element hides Markdown only inside an HTML block, which opens
// on a line that starts with a block-level tag, or holds one tag alone, and
// ends at a blank line; elsewhere GitHub renders a [label](#x) in it as a live
// link. An <a href> is live in either place, so only its href stays. The
// innermost element goes first, so a nested one leaves its parent whole, and
// one with no closer within its block is text.
const CODE_SPAN = /\\[\\`]|(`+)(?!`)(?:[^\n]|\n(?!\s*\n))*?(?<!`)\1(?!`)|`+/g;
const CODE_ELEMENT = /<code(?=[\s>])[^>]*>(?:(?!<\/?code[\s>])(?:[^\n]|\n(?!\s*\n)))*<\/code\s*>/gi;
const HTML_BLOCK = new RegExp("^ {0,3}(?:<\\/?(?:address|article|aside|base|basefont|blockquote|body|caption|" +
  "center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|" +
  "frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|" +
  "option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:[\\s/>]|$)|" +
  "<\\/?[a-z][a-z\\d-]*(?:\\s[^<>]*)?\\/?>\\s*$)", "i");
function withoutCode(markdown) {
  let text = linesOutsideFences(markdown).join("\n").replace(CODE_SPAN, (match, run) => (run ? " " : match));
  const hrefsInHtmlBlock = (element, at, whole) =>
    HTML_BLOCK.test((whole.slice(0, at) + element).split(/\n\s*\n/).pop().replace(/^\n+/, "").split("\n")[0])
      ? ` ${(element.match(/(?<![\w-])(?:href|src|srcset)\s*=\s*(?:"[^"]*"|'[^']*')/gi) || []).join(" ")} `
      : element.replace(/<\/?code\b/gi, (tag) => tag.replace("<", "&lt;"));
  for (let prev; prev !== text;) [prev, text] = [text, text.replace(CODE_ELEMENT, hrefsInHtmlBlock)];
  return text;
}

// Headings inside a fenced block are content, not sections -- a README can
// quote Markdown whose `##` lines would otherwise register as anchors.
function headingSlugs(markdown) {
  const slugs = new Set();
  for (const line of linesOutsideFences(markdown)) {
    const m = line.match(/^ {0,3}#{1,6}\s+(.*)$/);
    if (m) {
      const text = m[1].replace(/\s+#+\s*$/, "").replace(/<[^>]+>/g, "")
        .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1");
      const base = slug(text.trim());
      let anchor = base, suffix = 0;
      while (slugs.has(anchor)) anchor = `${base}-${++suffix}`;
      slugs.add(anchor);
    }
  }
  return slugs;
}

// Both spellings count: <a href="#x"> in the centered HTML block, and a plain
// markdown [label](#x) elsewhere in the page.
function anchorsIn(markdown) {
  markdown = withoutCode(markdown);
  const found = [];
  for (const m of markdown.matchAll(/href="#([^"]+)"/g)) found.push(m[1]);
  for (const m of markdown.matchAll(/\]\(#([^)]+)\)/g)) found.push(m[1]);
  return found;
}

// Links to another page's anchor, as [page, anchor] pairs: [x](other.md#a) or
// href="../README.md#a". A URL or a root-relative path has no page here to read.
function linkedAnchorsIn(markdown) {
  markdown = withoutCode(markdown);
  const found = [];
  for (const m of markdown.matchAll(
    /(?:href="([^"()#\s]+\.md)#([^")\s]+)"|href='([^'()#\s]+\.md)#([^')\s]+)'|\]\(([^"()#\s]+\.md)#([^")\s]+))/gi
  )) {
    const page = m[1] ?? m[3] ?? m[5];
    const anchor = m[2] ?? m[4] ?? m[6];
    if (/^[a-z][a-z\d+.-]*:|^\//i.test(page)) continue;
    found.push([page, anchor]);
  }
  return found;
}

// Relative file, directory, and asset links that do not target a Markdown
// heading anchor: anchor-less links ([x](other.md), [LICENSE](LICENSE),
// [refs](dir/), href="...") and image/asset paths (![x](img.png),
// src="img.png#gh-light-mode-only", srcset="..."). Query strings and fragments
// (such as #gh-light-mode-only or #L10) are stripped before existence checks.
function relativeLinksIn(markdown) {
  markdown = withoutCode(markdown);
  const found = [];
  const add = (raw, isLinkAttr) => {
    const trimmed = raw.trim();
    if (!trimmed || /^[a-z][a-z\d+.-]*:/i.test(trimmed) || trimmed.startsWith("/") || trimmed.startsWith("#")) return;
    const hashAt = trimmed.indexOf("#");
    const queryAt = trimmed.indexOf("?");
    const pathEnd = Math.min(hashAt === -1 ? trimmed.length : hashAt, queryAt === -1 ? trimmed.length : queryAt);
    const filePart = trimmed.slice(0, pathEnd);
    if (!filePart) return;
    // Relative links to a Markdown heading anchor (other.md#heading) are
    // checked by linkedAnchorsIn (which checks both the file and the heading).
    if (
      isLinkAttr &&
      queryAt === -1 &&
      hashAt !== -1 &&
      hashAt < trimmed.length - 1 &&
      !/["'()\s]/.test(trimmed) &&
      /\.md$/i.test(filePart)
    ) {
      return;
    }
    found.push(filePart);
  };
  for (const m of markdown.matchAll(/(?<![\w-])href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    add(m[1] ?? m[2], true);
  }
  for (const m of markdown.matchAll(/(?<![\w-])src\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    add(m[1] ?? m[2], false);
  }
  for (const m of markdown.matchAll(/(?<![\w-])srcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    for (const candidate of (m[1] ?? m[2]).split(",")) {
      const url = candidate.trim().split(/\s+/)[0];
      if (url) add(url, false);
    }
  }
  for (const m of markdown.matchAll(/(?<!\\)\]\(\s*(?:<([^<>\r\n]+)>|([^\s()]+(?:\([^\s()]*\)[^\s()]*)*))/g)) {
    add(m[1] ?? m[2], true);
  }
  return found;
}

// "Under the badges" in practice means before the page's own first section.
// A "## " line inside a fenced block is an example, not that section.
function navRegion(markdown) {
  const lines = linesOutsideFences(markdown);
  const firstSection = lines.findIndex((l) => /^ {0,3}##\s+/.test(l));
  return (firstSection === -1 ? lines : lines.slice(0, firstSection)).join("\n");
}

// readLinked(page) returns a linked page's text, or null when it does not
// exist; targetExists(target) returns whether a relative file, directory, or
// asset exists (falling back to readLinked when omitted). Without either,
// links to other files go unchecked.
function checkMarkdown(markdown, label, { nav = true, readLinked, targetExists } = {}) {
  const problems = [];
  const heads = headingSlugs(markdown);

  if (nav && anchorsIn(navRegion(markdown)).length < MIN_LINKS) {
    problems.push(
      `${label}: no nav line. Put ${MIN_LINKS} or more in-page links above the first "## " section, ` +
        `so a reader can jump straight to the part they came for.`
    );
  }

  for (const encoded of anchorsIn(markdown)) {
    let a;
    try { a = decodeURIComponent(encoded); }
    catch { problems.push(`${label}: invalid encoded anchor #${encoded}`); continue; }
    if (!heads.has(a)) {
      problems.push(
        `${label}: "#${a}" matches no heading in this file. GitHub builds anchors from heading ` +
          `text, so renaming a section breaks its link with no warning.`
      );
    }
  }

  for (const [target, encoded] of readLinked ? linkedAnchorsIn(markdown) : []) {
    let page, a;
    try { page = decodeURIComponent(target); a = decodeURIComponent(encoded); }
    catch { problems.push(`${label}: invalid encoded link ${target}#${encoded}`); continue; }
    const linked = readLinked(page);
    if (linked === null) {
      problems.push(`${label}: "${page}#${a}" points at a page that does not exist.`);
    } else if (!headingSlugs(linked).has(a)) {
      problems.push(
        `${label}: "${page}#${a}" matches no heading in ${page}. GitHub builds anchors from heading ` +
          `text, so renaming a section breaks its link with no warning.`
      );
    }
  }

  const exists = targetExists || (readLinked ? (target) => readLinked(target) !== null : null);
  for (const raw of exists ? relativeLinksIn(markdown) : []) {
    let target;
    try { target = decodeURIComponent(raw); }
    catch { problems.push(`${label}: invalid encoded link ${raw}`); continue; }
    if (!exists(target)) {
      problems.push(`${label}: "${target}" points at a file or asset that does not exist.`);
    }
  }
  return problems;
}

function resolveTarget(page, target) {
  const dir = path.posix.dirname(page.split(path.sep).join("/"));
  return path.posix.normalize(path.posix.join(dir, target));
}

// read(page) returns a page's text, or null when it does not exist. A page's
// links are read the same way, from the page's own directory. When exists is
// omitted, relative link existence falls back to read(target) !== null.
function checkPages(pages, read, needsNav, suffix = "", exists) {
  const problems = [];
  for (const page of pages) {
    const text = read(page);
    if (text === null) continue;
    const readLinked = (target) => read(resolveTarget(page, target));
    const targetExists = exists ? (target) => exists(resolveTarget(page, target)) : undefined;
    problems.push(...checkMarkdown(text, page + suffix, { nav: needsNav(page), readLinked, targetExists }));
  }
  return problems;
}

function readFile(file) {
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file, "utf-8") : null;
  } catch {
    return null;
  }
}

function pathExists(file, mustBeDir = false) {
  try {
    const stat = fs.statSync(file);
    return mustBeDir ? stat.isDirectory() : true;
  } catch {
    return false;
  }
}

function inRepo(rel) {
  const clean = rel.replace(/\/+$/, "");
  return !(clean === ".." || clean.startsWith("../") || path.posix.isAbsolute(clean));
}

function trackedPages(root) {
  return execFileSync("git", ["ls-files", "-z", "--", "*.md"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
}

function indexEntries(root) {
  const files = new Set(
    execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean)
  );
  const dirs = new Set();
  for (const file of files) {
    let dir = path.posix.dirname(file);
    while (dir && dir !== ".") {
      dirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  return { files, dirs };
}

// A renamed heading or deleted file/asset breaks links in pages that are not
// staged, so any staged Markdown file or any staged deletion checks every
// tracked page against the Git index.
function checkStaged(root) {
  const tokens = execFileSync("git", ["diff", "--cached", "--name-status", "--no-renames", "-z"],
    { cwd: root, encoding: "utf8" }).split("\0");
  let shouldCheck = false;
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const status = tokens[i];
    const file = tokens[i + 1];
    if (!status) continue;
    if (status === "D" || file.endsWith(".md")) {
      shouldCheck = true;
      break;
    }
  }
  if (!shouldCheck) return [];
  const { files, dirs } = indexEntries(root);
  const show = (page) => {
    const clean = page.replace(/\/+$/, "");
    if (!files.has(clean)) return null;
    try { return execFileSync("git", ["show", `:${clean}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
    catch { return null; }
  };
  const exists = (target) => {
    if (!inRepo(target)) return false;
    const mustBeDir = target.endsWith("/");
    const clean = target.replace(/\/+$/, "");
    if (clean === "" || clean === ".") return files.size > 0;
    return mustBeDir ? dirs.has(clean) : (files.has(clean) || dirs.has(clean));
  };
  const mdPages = [...files].filter((f) => f.endsWith(".md"));
  return checkPages(mdPages, show, (page) => page === "README.md", " (staged)", exists);
}

// argv is a parameter, not read from process: the hooks that call this run it
// after another check has already rewritten process.argv.
function main(argv = process.argv.slice(2)) {
  const args = argv;
  let problems;
  if (args[0] === "staged") problems = checkStaged(repoRoot());
  else if (args.length) {
    problems = checkPages(
      args,
      readFile,
      (f) => path.basename(f) === "README.md",
      "",
      (target) => pathExists(target, target.endsWith("/"))
    );
  } else {
    const root = repoRoot();
    problems = checkPages(
      trackedPages(root),
      (page) => (inRepo(page) ? readFile(path.join(root, page)) : null),
      (page) => page === "README.md",
      "",
      (target) => inRepo(target) && pathExists(path.join(root, target), target.endsWith("/"))
    );
  }
  if (problems.length === 0) return 0;

  process.stderr.write("\nMarkdown nav and anchor check:\n\n");
  for (const p of problems) process.stderr.write(`  - ${p}\n`);
  process.stderr.write("\n");
  return 1;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { main, slug, headingSlugs, anchorsIn, linkedAnchorsIn, relativeLinksIn, navRegion, checkMarkdown, checkPages, checkStaged };
