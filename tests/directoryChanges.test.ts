import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { sameListing } from "../src/core/listingDiff.ts";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const { createChangeFilter } = require(join(root, "electron", "directoryChanges.cjs"));

const stat = (mtimeMs: number, size: number, isDirectory = false) => ({
  mtimeMs,
  size,
  isDirectory: () => isDirectory,
});

test("access-time-only changes to listed files are dropped", () => {
  const filter = createChangeFilter();
  filter.remember([
    { path: "C:\\Pics\\a.jpg", modified: 1000, size: 10, isDirectory: false },
    { path: "C:\\Pics\\sub", modified: null, size: 0, isDirectory: true },
  ]);
  // Thumbnail read: same mtime and size (case-insensitive path).
  assert.equal(filter.shouldNotify("change", "C:\\pics\\A.JPG", stat(1000, 10)), false);
  // Real edit: mtime moved.
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\a.jpg", stat(2000, 10)), true);
  // The edit is now the baseline, so re-reading it is noise again.
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\a.jpg", stat(2000, 10)), false);
  // Size change alone counts too.
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\a.jpg", stat(2000, 11)), true);
});

test("renames, unknown paths, directories, and unreadable stats always notify", () => {
  const filter = createChangeFilter();
  filter.remember([{ path: "C:\\Pics\\a.jpg", modified: 1000, size: 10, isDirectory: false }]);
  assert.equal(filter.shouldNotify("rename", "C:\\Pics\\a.jpg", stat(1000, 10)), true);
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\new.jpg", stat(1, 1)), true);
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\sub", stat(1, 0, true)), true);
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\a.jpg", null), true);
  assert.equal(filter.shouldNotify("change", null, null), true);
  filter.clear();
  assert.equal(filter.shouldNotify("change", "C:\\Pics\\a.jpg", stat(1000, 10)), true);
});

test("the main process stats change events and remembers listings per watcher", () => {
  const main = readFileSync(join(root, "electron", "main.cjs"), "utf8");
  assert.match(main, /filter: createChangeFilter\(\)/);
  assert.match(main, /if \(entry\.filter\.shouldNotify\(eventType, fullPath, stat\)\) notify\(\);/);
  // Both listing handlers feed the filter so recursive views are covered.
  assert.equal((main.match(/\?\.filter\.remember\(/g) ?? []).length, 2);
});

test("sameListing ignores object identity but not content or order", () => {
  const item = (path: string, extra: Partial<{ size: number; modified: number | null; name: string }> = {}) => ({
    name: extra.name ?? path.split("/").pop()!,
    displayName: "",
    path,
    relativePath: "",
    isDirectory: false,
    previewKind: "none" as const,
    size: extra.size ?? 1,
    modified: extra.modified ?? 5,
    tags: [],
  });
  const a = [item("loc:1/x.txt"), item("loc:1/y.txt")];
  assert.equal(sameListing(a, [item("loc:1/x.txt"), item("loc:1/y.txt")]), true);
  assert.equal(sameListing(a, [item("loc:1/y.txt"), item("loc:1/x.txt")]), false);
  assert.equal(sameListing(a, [item("loc:1/x.txt"), item("loc:1/y.txt", { size: 2 })]), false);
  assert.equal(sameListing(a, [item("loc:1/x.txt"), item("loc:1/y.txt", { modified: 6 })]), false);
  assert.equal(sameListing(a, [item("loc:1/x.txt"), item("loc:1/y.txt", { name: "y[tag].txt" })]), false);
  assert.equal(sameListing(a, [item("loc:1/x.txt")]), false);
});

test("a refresh that finds no change keeps the current files array", () => {
  const store = readFileSync(join(root, "src", "state", "store.ts"), "utf8");
  assert.match(store, /if \(options\?\.keepFiles && sameListing\(get\(\)\.files, sorted\)\) set\(\{ isBusy: false \}\);/);
});
