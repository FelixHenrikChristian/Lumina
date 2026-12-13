import type { FileItem } from "./models";

/**
 * True when two listings would render identically: same entries in the
 * same order with the same name, kind, size, and modification time. Lets a
 * refresh triggered by watcher noise leave the current `files` array (and
 * every mounted card) untouched.
 */
export function sameListing(a: readonly FileItem[], b: readonly FileItem[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.path !== y.path ||
      x.name !== y.name ||
      x.isDirectory !== y.isDirectory ||
      x.size !== y.size ||
      x.modified !== y.modified ||
      x.relativePath !== y.relativePath
    ) {
      return false;
    }
  }
  return true;
}
