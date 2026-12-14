import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const {
  READY_MARKER,
  RESPONSE_PREFIX,
  cacheFileName,
  createThumbnailService,
  pruneCacheDirectory,
  takeNextJob,
  thumbnailRequestFromUrl,
  thumbnailUrlFor,
} = require(join(root, "electron", "thumbnailService.cjs"));

test("thumbnail URLs round-trip native paths with spaces, unicode, and hashes", () => {
  for (const nativePath of ["C:\\Photos\\2026 夏天\\IMG #1.jpg", "D:\\a&b\\c?d.png"]) {
    const url = thumbnailUrlFor(nativePath, "1700000000000-2048");
    assert.deepEqual(thumbnailRequestFromUrl(url), { nativePath, version: "1700000000000-2048" });
  }
  assert.throws(() => thumbnailRequestFromUrl("lumina-thumb://other/x?v=1"));
  assert.throws(() => thumbnailRequestFromUrl("lumina-thumb://file/x"));
  assert.throws(() => thumbnailRequestFromUrl("file:///C:/x.jpg"));
});

test("the preload builds exactly the URL the main process parses", () => {
  const preload = readFileSync(join(root, "electron", "preload.cjs"), "utf8");
  const template = preload.match(/thumbnailUrl: \(nativePath, version\) =>\s*`([^`]+)`/)?.[1];
  assert.ok(template, "preload exposes thumbnailUrl");
  const rendered = template
    .replace("${encodeURIComponent(nativePath)}", encodeURIComponent("C:\\x y\\z.jpg"))
    .replace("${encodeURIComponent(version)}", encodeURIComponent("5-6"));
  assert.equal(rendered, thumbnailUrlFor("C:\\x y\\z.jpg", "5-6"));
});

test("cache names are case-insensitive on the path and change with the version", () => {
  assert.equal(cacheFileName("C:\\A\\B.jpg", "1-2"), cacheFileName("c:\\a\\b.JPG", "1-2"));
  assert.notEqual(cacheFileName("C:\\A\\B.jpg", "1-2"), cacheFileName("C:\\A\\B.jpg", "1-3"));
  assert.match(cacheFileName("C:\\A\\B.jpg", "1-2"), /^[0-9a-f]{40}\.jpg$/);
});

test("queued jobs are served newest-first so freshly visible cards win", () => {
  const queue = ["a", "b", "c"];
  assert.equal(takeNextJob(queue), "c");
  assert.equal(takeNextJob(queue), "b");
  assert.equal(takeNextJob(queue), "a");
  assert.equal(takeNextJob(queue), null);
});

test("pruning removes the oldest thumbnails until the cache fits", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumina-thumb-prune-"));
  try {
    for (const [name, age] of [["old.jpg", 3], ["mid.jpg", 2], ["new.jpg", 1], ["ignored.txt", 4]]) {
      writeFileSync(join(dir, name), Buffer.alloc(100));
      const when = new Date(Date.now() - age * 86_400_000);
      utimesSync(join(dir, name), when, when);
    }
    assert.equal(await pruneCacheDirectory(dir, 250), 1);
    assert.throws(() => statSync(join(dir, "old.jpg")));
    statSync(join(dir, "mid.jpg"));
    statSync(join(dir, "new.jpg"));
    statSync(join(dir, "ignored.txt"));
    assert.equal(await pruneCacheDirectory(join(dir, "missing"), 1), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A scripted stand-in for the PowerShell worker: replies to each request
// line by writing the requested output file (or failing on demand).
function fakeWorker({ failWhen = () => false, delayMs = 0 } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stdout.setEncoding = () => undefined;
  child.stderr = { resume() {} };
  child.requests = [];
  child.stdin = {
    write(line, _encoding, callback) {
      const request = JSON.parse(Buffer.from(line.trim(), "base64").toString("utf8"));
      child.requests.push(request);
      setTimeout(() => {
        let response;
        if (failWhen(request)) response = { id: request.id, ok: false, error: "no thumbnail" };
        else {
          writeFileSync(request.output, "jpeg-bytes");
          response = { id: request.id, ok: true, width: request.width, height: request.height };
        }
        child.stdout.emit("data", `${RESPONSE_PREFIX}${Buffer.from(JSON.stringify(response)).toString("base64")}\n`);
      }, delayMs);
      callback?.(null);
    },
    end() {},
  };
  child.kill = () => child.emit("exit", 0);
  setTimeout(() => child.stdout.emit("data", `${READY_MARKER}\n`), 0);
  return child;
}

test("the service generates once per file, serves cache hits without a worker, and reports failures", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumina-thumb-svc-"));
  const spawned = [];
  const service = createThumbnailService({
    cacheDirectory: join(dir, "cache"),
    workerCount: 1,
    spawnWorker: () => {
      const child = fakeWorker({ failWhen: (request) => request.source.endsWith("broken.txt") });
      spawned.push(child);
      return child;
    },
  });
  try {
    const [first, second] = await Promise.all([
      service.thumbnailPathFor("C:\\Pictures\\a.jpg", "1-1"),
      service.thumbnailPathFor("C:\\Pictures\\a.jpg", "1-1"),
    ]);
    assert.equal(first, second);
    assert.equal(readFileSync(first, "utf8"), "jpeg-bytes");
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].requests.length, 1, "concurrent requests for one file coalesce");
    assert.equal(spawned[0].requests[0].width, 640);

    await service.thumbnailPathFor("C:\\Pictures\\a.jpg", "1-1");
    assert.equal(spawned[0].requests.length, 1, "cache hit needs no worker");

    await assert.rejects(service.thumbnailPathFor("C:\\Pictures\\broken.txt", "1-1"), /no thumbnail/);
    assert.equal(spawned[0].requests.length, 2);
  } finally {
    service.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an aborted request is dropped while queued and a crashed worker is replaced", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumina-thumb-abort-"));
  const spawned = [];
  const service = createThumbnailService({
    cacheDirectory: join(dir, "cache"),
    workerCount: 1,
    spawnWorker: () => {
      const child = fakeWorker({ delayMs: 30 });
      spawned.push(child);
      return child;
    },
  });
  try {
    const running = service.thumbnailPathFor("C:\\P\\1.jpg", "v");
    const controller = new AbortController();
    const queued = service.thumbnailPathFor("C:\\P\\2.jpg", "v", controller.signal);
    controller.abort();
    await assert.rejects(queued, /aborted/);
    await running;
    assert.deepEqual(spawned[0].requests.map((r) => r.source), ["C:\\P\\1.jpg"], "aborted job never reached the worker");

    spawned[0].emit("exit", 1);
    assert.equal(spawned.length, 2, "crash spawns a replacement");
    await service.thumbnailPathFor("C:\\P\\3.jpg", "v");
    assert.equal(spawned[1].requests.length, 1);
  } finally {
    service.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("stopping the service rejects pending requests cleanly instead of hanging", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumina-thumb-stop-"));
  const service = createThumbnailService({
    cacheDirectory: join(dir, "cache"),
    workerCount: 1,
    spawnWorker: () => fakeWorker({ delayMs: 50 }),
  });
  try {
    const pending = service.thumbnailPathFor("C:\\P\\slow.jpg", "v");
    service.stop();
    await assert.rejects(pending, /stopped/);
    await assert.rejects(service.thumbnailPathFor("C:\\P\\after.jpg", "v"), /stopped/);
  } finally {
    service.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
