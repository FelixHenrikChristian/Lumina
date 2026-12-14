import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const hook = readFileSync(new URL("../src/components/useThumbnail.ts", import.meta.url), "utf8");
const explorer = readFileSync(new URL("../src/components/FileExplorer.tsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
const preload = readFileSync(new URL("../electron/preload.cjs", import.meta.url), "utf8");
const adapter = readFileSync(new URL("../src/fs/electronFs.ts", import.meta.url), "utf8");

test("desktop previews are served by the thumbnail protocol, never as original bytes", () => {
  // The renderer asks the adapter for a URL and hands it straight to <img>.
  assert.match(hook, /getThumbnailUrl\(current\)/);
  assert.doesNotMatch(hook, /getThumbnail\(file\.path\)/);
  // Web adapters (no pipeline) still fall back to a Blob for images only.
  assert.match(hook, /current\.previewKind !== "image"\) return/);
  // A failed load reverts to the glyph instead of a broken image.
  assert.match(explorer, /onError=\{onThumbError\}/);
  // The preload builds the URL without an IPC round trip.
  assert.match(preload, /thumbnailUrl: \(nativePath, version\)/);
  assert.doesNotMatch(preload, /lumina:thumbnail"/);
  // mtime + size version the cache so edits invalidate stale previews.
  assert.match(adapter, /`\$\{item\.modified \?\? 0\}-\$\{item\.size\}`/);
});

test("the thumbnail protocol is privileged, path-checked, and off the main thread", () => {
  assert.match(main, /scheme: THUMBNAIL_PROTOCOL,\s*privileges: \{[^}]*stream: true/);
  assert.match(main, /protocol\.handle\(THUMBNAIL_PROTOCOL/);
  assert.match(main, /nativePath = assertAllowed\(nativePath\)/);
  assert.match(main, /fs\.readFile\(cached,\s*\{\s*signal:\s*request\.signal\s*\}\)/);
  assert.doesNotMatch(main, /new Response\([^)]*createReadStream/);
  // Generation runs in PowerShell workers, not nativeImage on the main process.
  assert.doesNotMatch(main, /nativeImage/);
  assert.match(main, /thumbnail-worker\.ps1/);
  assert.match(main, /stopThumbnailService\(\)/);
});
