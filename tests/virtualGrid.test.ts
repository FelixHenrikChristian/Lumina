import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { computeGridWindow, gridColumnsFor } from "../src/components/useVirtualGrid.ts";

const explorer = readFileSync(new URL("../src/components/FileExplorer.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const overlays = readFileSync(new URL("../src/components/overlays.tsx", import.meta.url), "utf8");

test("column count matches Chromium's auto-fill for the card track", () => {
  // 1266px window − 28px padding: five 240px cards need 5*240 + 4*12 = 1248.
  assert.equal(gridColumnsFor(1238, 240), 5);
  assert.equal(gridColumnsFor(1248, 240), 5);
  assert.equal(gridColumnsFor(1247, 240), 4);
  // Narrower than one card: the track shrinks to 100%, still one column.
  assert.equal(gridColumnsFor(150, 240), 1);
  assert.equal(gridColumnsFor(0, 240), 1);
});

test("the window covers the viewport plus overscan and accounts for every row", () => {
  const base = { itemCount: 10_000, columns: 5, rowHeight: 200, viewportHeight: 800 };
  const top = computeGridWindow({ ...base, scrollTop: 0 });
  assert.deepEqual(top, { start: 0, end: 30, columns: 5, rowsAbove: 0, rowsBelow: 1994 });

  const mid = computeGridWindow({ ...base, scrollTop: 100_006 });
  // Row 500 is at the top; rows 498..505 mounted (4 visible + 2 overscan each side).
  assert.equal(mid.rowsAbove, 498);
  assert.equal(mid.start, 498 * 5);
  assert.equal(mid.end, 506 * 5);
  assert.equal(mid.rowsAbove + (mid.end - mid.start) / 5 + mid.rowsBelow, 2000);

  const bottom = computeGridWindow({ ...base, scrollTop: 10_000_000 });
  assert.equal(bottom.end, 10_000);
  assert.equal(bottom.rowsBelow, 0);

  const partial = computeGridWindow({ itemCount: 7, columns: 5, rowHeight: 200, viewportHeight: 800, scrollTop: 0 });
  assert.deepEqual(partial, { start: 0, end: 7, columns: 5, rowsAbove: 0, rowsBelow: 0 });
  assert.deepEqual(computeGridWindow({ ...base, itemCount: 0, scrollTop: 0 }), { start: 0, end: 0, columns: 5, rowsAbove: 0, rowsBelow: 0 });
});

test("the grid mounts only the window and pads with row-spanning spacers", () => {
  assert.match(explorer, /files\.slice\(virtual\.start, virtual\.end\)\.map/);
  assert.doesNotMatch(explorer, /\{files\.map\(\(file\) =>/);
  assert.match(explorer, /gridRow: `span \$\{virtual\.rowsAbove\}`/);
  assert.match(explorer, /gridRow: `span \$\{virtual\.rowsBelow\}`/);
  assert.match(css, /\.file-grid-spacer \{\s*grid-column: 1 \/ -1;\s*pointer-events: none;/);
  // Keyboard navigation reveals by index, never by querying an unmounted card.
  assert.match(explorer, /ensureIndexVisible\(target\);/);
  assert.doesNotMatch(explorer, /scrollIntoView/);
});

test("cards are memoized and receive only stable callbacks", () => {
  assert.match(explorer, /const FileCard = memo\(function FileCard\(/);
  assert.match(explorer, /const restoreGridFocus = useCallback\(/);
  assert.match(explorer, /const requestDeleteToTrash = useCallback\(\(\) => requestDelete\(false\), \[requestDelete\]\);/);
  assert.match(explorer, /onRequestDelete=\{requestDeleteToTrash\}/);
  assert.doesNotMatch(explorer, /onRequestDelete=\{\(\) =>/);
  // The overlay context value is memoized so menus don't re-render every card.
  assert.match(overlays, /const api = useMemo\(\(\) => \(\{ openMenu, closeMenu \}\), \[openMenu, closeMenu\]\);/);
});
