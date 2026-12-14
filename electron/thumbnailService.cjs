// Thumbnail pipeline for the desktop app. Previews used to travel as the
// original file bytes (ArrayBuffer -> Blob -> object URL, decoded at full
// resolution by Chromium); a 1200-photo album moved ~3 GB over IPC per
// scroll. Now a pool of PowerShell workers asks the Windows Shell for a
// bounded JPEG, the result is cached on disk keyed by path + mtime + size,
// and the renderer points <img src> at a custom protocol that streams the
// cached file. Nothing here touches the main-process event loop for longer
// than a stat.
//
// Pure helpers (cache keys, URL parsing, queue policy) are exported for
// tests; the worker pool takes its spawn function as a parameter for the
// same reason.
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const THUMBNAIL_PROTOCOL = "lumina-thumb";
const THUMBNAIL_WIDTH = 640;
const THUMBNAIL_HEIGHT = 360;
const THUMBNAIL_QUALITY = 85;
// Bump when the output format or size changes so stale cache entries miss.
const CACHE_VERSION = "1";
const READY_MARKER = "LUMINA_THUMB_READY";
const RESPONSE_PREFIX = "LUMINA_THUMB:";

/** URL the renderer puts in <img src>; `version` is the item's mtime+size. */
function thumbnailUrlFor(nativePath, version) {
  return `${THUMBNAIL_PROTOCOL}://file/${encodeURIComponent(nativePath)}?v=${encodeURIComponent(version)}`;
}

/** Inverse of thumbnailUrlFor; throws on anything malformed. */
function thumbnailRequestFromUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== `${THUMBNAIL_PROTOCOL}:` || parsed.host !== "file") {
    throw new Error("Invalid thumbnail URL.");
  }
  const nativePath = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const version = parsed.searchParams.get("v") ?? "";
  if (!nativePath || !version) throw new Error("Invalid thumbnail URL.");
  return { nativePath, version };
}

/** Stable cache file name: same file + same version => same thumbnail. */
function cacheFileName(nativePath, version) {
  const key = `${CACHE_VERSION}|${nativePath.toLowerCase()}|${version}`;
  return `${crypto.createHash("sha1").update(key, "utf8").digest("hex")}.jpg`;
}

/**
 * Pending jobs are served newest-first: while scrolling, the cards that
 * just came into view matter more than the ones already scrolled past.
 */
function takeNextJob(queue) {
  return queue.pop() ?? null;
}

/**
 * Deletes cache files beyond `maxBytes`, oldest first. Returns the number
 * removed. Errors are swallowed: pruning is best-effort housekeeping.
 */
async function pruneCacheDirectory(directory, maxBytes) {
  let names;
  try {
    names = await fs.readdir(directory);
  } catch {
    return 0;
  }
  const entries = [];
  for (const name of names) {
    if (!name.endsWith(".jpg")) continue;
    try {
      const stat = await fs.stat(path.join(directory, name));
      entries.push({ name, size: stat.size, mtimeMs: stat.mtimeMs });
    } catch {
      // Raced with a delete; ignore.
    }
  }
  let total = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (total <= maxBytes) return 0;
  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  let removed = 0;
  for (const entry of entries) {
    if (total <= maxBytes) break;
    try {
      await fs.unlink(path.join(directory, entry.name));
      total -= entry.size;
      removed++;
    } catch {
      // Best effort.
    }
  }
  return removed;
}

/**
 * Worker pool. `spawnWorker()` must return a child process whose stdout
 * emits READY_MARKER once, then one RESPONSE_PREFIX line per request.
 */
function createThumbnailService({ cacheDirectory, spawnWorker, workerCount = 2, log = () => undefined }) {
  const workers = [];
  const queue = []; // { key, source, output, resolve, reject, aborted }
  const inFlight = new Map(); // cache file name -> promise
  let stopped = false;
  let cacheReady = null;

  function ensureCacheDirectory() {
    cacheReady ??= fs.mkdir(cacheDirectory, { recursive: true }).catch((error) => {
      cacheReady = null;
      throw error;
    });
    return cacheReady;
  }

  function startWorker() {
    const child = spawnWorker();
    const worker = { child, ready: false, busy: null, buffer: "" };
    child.stdin?.on?.("error", () => undefined);
    child.stdout.setEncoding("utf8");
    child.stderr?.resume?.();
    child.stdout.on("data", (chunk) => {
      worker.buffer += chunk;
      for (;;) {
        const newline = worker.buffer.indexOf("\n");
        if (newline < 0) break;
        const line = worker.buffer.slice(0, newline).trim();
        worker.buffer = worker.buffer.slice(newline + 1);
        if (line === READY_MARKER) {
          worker.ready = true;
          pump();
          continue;
        }
        if (!line.startsWith(RESPONSE_PREFIX)) continue;
        const job = worker.busy;
        worker.busy = null;
        if (job) {
          try {
            const response = JSON.parse(Buffer.from(line.slice(RESPONSE_PREFIX.length), "base64").toString("utf8"));
            if (response.ok) job.resolve();
            else job.reject(new Error(response.error || "Thumbnail generation failed."));
          } catch (error) {
            job.reject(error);
          }
        }
        pump();
      }
    });
    const onGone = (reason) => {
      const index = workers.indexOf(worker);
      if (index >= 0) workers.splice(index, 1);
      if (worker.busy) {
        worker.busy.reject(new Error(`Thumbnail worker exited (${reason}).`));
        worker.busy = null;
      }
      // Replace the worker unless we're shutting down, so one crash does
      // not silently disable previews for the rest of the session.
      if (!stopped && workers.length < workerCount) {
        log(`thumbnail worker exited (${reason}); restarting`);
        workers.push(startWorker());
      }
      pump();
    };
    child.on("exit", (code) => onGone(`code ${code}`));
    child.on("error", (error) => onGone(error.message));
    return worker;
  }

  function pump() {
    if (stopped) return;
    for (const worker of workers) {
      if (!worker.ready || worker.busy) continue;
      let job = takeNextJob(queue);
      while (job && job.aborted) job = takeNextJob(queue);
      if (!job) return;
      worker.busy = job;
      const payload = Buffer.from(
        JSON.stringify({
          id: job.key,
          source: job.source,
          output: job.output,
          width: THUMBNAIL_WIDTH,
          height: THUMBNAIL_HEIGHT,
          quality: THUMBNAIL_QUALITY,
        }),
        "utf8",
      ).toString("base64");
      worker.child.stdin.write(`${payload}\n`, "utf8", (error) => {
        if (!error || worker.busy !== job) return;
        worker.busy = null;
        job.reject(error);
        pump();
      });
    }
  }

  function start() {
    if (stopped) return;
    while (workers.length < workerCount) workers.push(startWorker());
  }

  function stop() {
    stopped = true;
    for (const job of queue.splice(0)) job.reject(new Error("Thumbnail service stopped."));
    for (const worker of workers.splice(0)) {
      if (worker.busy) worker.busy.reject(new Error("Thumbnail service stopped."));
      worker.busy = null;
      try {
        worker.child.stdin.end();
        worker.child.kill();
      } catch {
        // Already gone.
      }
    }
  }

  /**
   * Resolves to the cached JPEG path for the file, generating it on a
   * worker if needed. `signal` (optional AbortSignal) drops a job that is
   * still queued when the requester loses interest.
   */
  async function thumbnailPathFor(nativePath, version, signal) {
    const name = cacheFileName(nativePath, version);
    const output = path.join(cacheDirectory, name);
    const existing = inFlight.get(name);
    if (existing) {
      await existing;
      return output;
    }
    try {
      await fs.access(output);
      return output;
    } catch {
      // Cache miss: fall through to generation.
    }
    // Re-check after the await above, then claim the slot synchronously so
    // a second request for the same file joins this one instead of queuing
    // its own job.
    const raced = inFlight.get(name);
    if (raced) {
      await raced;
      return output;
    }
    if (stopped) throw new Error("Thumbnail service stopped.");
    if (workers.length === 0) start();
    const generation = generate(name, nativePath, output, signal).finally(() => inFlight.delete(name));
    inFlight.set(name, generation);
    await generation;
    return output;
  }

  async function generate(name, nativePath, output, signal) {
    await ensureCacheDirectory();
    if (stopped) throw new Error("Thumbnail service stopped.");
    await new Promise((resolve, reject) => {
      const job = { key: name, source: nativePath, output, resolve, reject, aborted: false };
      if (signal) {
        if (signal.aborted) {
          reject(new Error("Thumbnail request aborted."));
          return;
        }
        signal.addEventListener(
          "abort",
          () => {
            // Only queued jobs can be dropped; a running one finishes and
            // lands in the cache for the next visit.
            if (queue.includes(job)) {
              job.aborted = true;
              reject(new Error("Thumbnail request aborted."));
            }
          },
          { once: true },
        );
      }
      queue.push(job);
      pump();
    });
  }

  return {
    start,
    stop,
    thumbnailPathFor,
    get queuedCount() {
      return queue.length;
    },
    get workerCount() {
      return workers.length;
    },
  };
}

module.exports = {
  THUMBNAIL_PROTOCOL,
  THUMBNAIL_WIDTH,
  THUMBNAIL_HEIGHT,
  READY_MARKER,
  RESPONSE_PREFIX,
  thumbnailUrlFor,
  thumbnailRequestFromUrl,
  cacheFileName,
  takeNextJob,
  pruneCacheDirectory,
  createThumbnailService,
};
