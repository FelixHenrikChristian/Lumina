// Decides which recursive fs.watch events deserve a renderer refresh.
//
// libuv's Windows watcher subscribes to FILE_NOTIFY_CHANGE_LAST_ACCESS, so
// merely reading a file (which the thumbnail workers do for every card)
// raises a "change" event once its NTFS last-access time is stale (>1 h by
// default). Each such event used to trigger a full relist and re-render; a
// first scroll through a large folder produced dozens of them.
//
// The filter remembers the mtime and size of every entry the renderer has
// been told about. A "change" whose stat still matches is access-time
// noise and is dropped. Everything else (renames, creates, deletes, real
// content changes, directories, unknown paths) passes through.
function createChangeFilter() {
  const known = new Map(); // lower-cased full path -> { mtimeMs, size, isDirectory }

  const keyOf = (fullPath) => fullPath.toLowerCase();

  return {
    /** Records listing results so later change events can be compared. */
    remember(entries) {
      for (const entry of entries) {
        known.set(keyOf(entry.path), {
          mtimeMs: entry.modified,
          size: entry.size,
          isDirectory: entry.isDirectory,
        });
      }
    },
    /** Forgets everything; call when the watched directory changes. */
    clear() {
      known.clear();
    },
    /**
     * `stat` is the fresh fs.Stats for the path, or null when it could not
     * be read (deleted, locked, or the watcher gave no filename).
     */
    shouldNotify(eventType, fullPath, stat) {
      if (eventType !== "change" || !fullPath || !stat) return true;
      if (stat.isDirectory()) return true; // contents changed
      const previous = known.get(keyOf(fullPath));
      if (!previous || previous.isDirectory) return true;
      const unchanged = previous.mtimeMs === stat.mtimeMs && previous.size === Number(stat.size);
      if (unchanged) return false;
      known.set(keyOf(fullPath), { mtimeMs: stat.mtimeMs, size: Number(stat.size), isDirectory: false });
      return true;
    },
    get size() {
      return known.size;
    },
  };
}

module.exports = { createChangeFilter };
