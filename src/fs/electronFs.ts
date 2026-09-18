import type { FileItem } from "../core/models";
import { previewKindFor } from "../core/models";
import { getDisplayName, parseTagsFromFilename } from "../core/tagParser";
import { joinPath, parentPathOf } from "../core/paths";
import {
  uniqueName,
  validateEntryName,
  type FileBrowserService,
  type FileClipboardState,
  type FileTransferConflict,
  type SystemClipboardPasteResult,
  type SystemImportInspection,
  type SystemImportResult,
  type SystemPasteInspection,
  type TransferConflictResolutions,
} from "./types";
import { nativeApi, type NativeEntry, type NativePasteEntryInfo, type NativePasteItem } from "./electronApi";

function makeItem(entry: NativeEntry, virtualPath: string, relativePath: string): FileItem {
  const displayName = getDisplayName(entry.name);
  return {
    name: entry.name,
    displayName: displayName.trim() ? displayName : entry.name,
    path: virtualPath,
    relativePath,
    isDirectory: entry.isDirectory,
    previewKind: previewKindFor(entry.name, entry.isDirectory),
    size: entry.size,
    modified: entry.modified,
    tags: parseTagsFromFilename(entry.name),
  };
}

/**
 * FileBrowserService over the Electron IPC bridge. Virtual paths
 * ("loc:{id}/sub/file.ext") map onto an absolute Windows root; deletes go
 * to the Recycle Bin and files open with their default app.
 */
export class ElectronFileBrowser implements FileBrowserService {
  private readonly rootPath: string; // virtual root, loc:{id}
  private readonly nativeRoot: string; // absolute Windows path

  constructor(rootPath: string, nativeRoot: string) {
    this.rootPath = rootPath;
    this.nativeRoot = nativeRoot.replace(/[\\/]+$/, "");
  }

  /** loc:{id}/a/b -> {nativeRoot}\a\b */
  private toNative(virtualPath: string): string {
    const trimmed = virtualPath.trim().replace(/\/+$/, "");
    if (!trimmed.toLowerCase().startsWith(this.rootPath.toLowerCase())) {
      throw new Error(`Path is outside the current location root: ${virtualPath}`);
    }
    const rest = trimmed.slice(this.rootPath.length).replace(/^\//, "");
    if (!rest) return this.nativeRoot;
    return `${this.nativeRoot}\\${rest.replaceAll("/", "\\")}`;
  }

  private fromNative(nativePath: string): string | null {
    const normalized = nativePath.trim().replace(/[\\/]+$/, "");
    const root = this.nativeRoot.toLowerCase();
    const candidate = normalized.toLowerCase();
    if (candidate === root) return this.rootPath;
    if (!candidate.startsWith(`${root}\\`)) return null;
    return joinPath(this.rootPath, normalized.slice(this.nativeRoot.length + 1).replaceAll("\\", "/"));
  }

  async loadDirectory(path: string): Promise<FileItem[]> {
    const entries = await nativeApi().list(this.toNative(path));
    return entries.map((entry) => makeItem(entry, joinPath(path, entry.name), ""));
  }

  async pathExists(path: string): Promise<boolean> {
    return nativeApi().pathExists(this.toNative(path));
  }

  async listRecursive(path: string): Promise<FileItem[]> {
    const virtualRoot = path.trim().replace(/\/+$/, "");
    const entries = await nativeApi().listRecursive(this.toNative(path));
    return entries.map((entry) => {
      const virtualPath =
        entry.relativeParent === "."
          ? joinPath(virtualRoot, entry.name)
          : joinPath(virtualRoot, `${entry.relativeParent}/${entry.name}`);
      return makeItem(entry, virtualPath, entry.relativeParent);
    });
  }

  async createDirectory(parentPath: string, preferredName: string): Promise<string> {
    const siblings = await nativeApi().list(this.toNative(parentPath));
    const name = uniqueName(
      new Set(siblings.map((s) => s.name)),
      validateEntryName(preferredName),
    );
    await nativeApi().mkdir(`${this.toNative(parentPath)}\\${name}`);
    return joinPath(parentPath, name);
  }

  async rename(path: string, newName: string): Promise<string> {
    const name = validateEntryName(newName);
    const normalized = path.trim().replace(/\/+$/, "");
    const parent = parentPathOf(normalized);
    if (parent === null || normalized.toLowerCase() === this.rootPath.toLowerCase()) {
      throw new Error(`Cannot rename root directory: ${path}`);
    }
    await nativeApi().rename(this.toNative(normalized), name);
    return joinPath(parent, name);
  }

  async deleteMany(paths: string[], permanently = false): Promise<boolean> {
    const nativePaths = paths.map((path) => this.toNative(path));
    const result = permanently
      ? await nativeApi().deletePermanently(nativePaths)
      : await nativeApi().trash(nativePaths);
    return !result.aborted;
  }

  async transferMany(
    paths: string[],
    destinationPath: string,
    move: boolean,
    resolutions: TransferConflictResolutions = {},
  ): Promise<boolean> {
    // Resolution keys arrive as virtual paths; the main process plans Shell
    // batches from native paths, so re-key them here.
    const nativeResolutions: Record<string, string> = {};
    for (const [key, action] of Object.entries(resolutions)) {
      nativeResolutions[this.toNative(key).toLowerCase()] = action;
    }
    const result = await nativeApi().transfer(
      paths.map((path) => this.toNative(path)),
      this.toNative(destinationPath),
      move,
      nativeResolutions,
    );
    return !result.aborted;
  }

  async writeFileClipboard(paths: string[], move: boolean): Promise<void> {
    await nativeApi().writeFileClipboard(paths.map((path) => this.toNative(path)), move);
  }

  /** Maps main-process inspection items onto renderer conflict cards. */
  private conflictsFromInspection(items: NativePasteItem[]): FileTransferConflict[] {
    const toItem = (info: NativePasteEntryInfo, nativePath: string): FileItem =>
      makeItem(
        {
          name: info.name,
          path: nativePath,
          relativeParent: "",
          isDirectory: info.isDirectory,
          size: info.size,
          modified: info.modified,
        },
        // Conflict cards are display-only; sources can sit outside the
        // location root, so keep the native path as the identifier.
        this.fromNative(nativePath) ?? nativePath,
        "",
      );
    return items
      .filter((item) => item.conflict !== null)
      .map((item): FileTransferConflict => ({
        sourcePath: item.path,
        source: toItem(item, item.path),
        destination: item.conflict ? toItem(item.conflict, item.conflict.path) : null,
        sameDirectory: false,
      }));
  }

  async inspectPasteFileClipboard(destinationPath: string): Promise<SystemPasteInspection> {
    const inspection = await nativeApi().inspectPasteFileClipboard(this.toNative(destinationPath));
    return {
      hasFiles: inspection.hasFiles,
      move: inspection.move,
      conflicts: this.conflictsFromInspection(inspection.items),
    };
  }

  async pasteFileClipboard(
    destinationPath: string,
    resolutions: TransferConflictResolutions = {},
  ): Promise<SystemClipboardPasteResult> {
    return {
      ...(await nativeApi().pasteFileClipboard(this.toNative(destinationPath), resolutions)),
      supported: true,
    };
  }

  async readFileClipboard(): Promise<FileClipboardState> {
    const state = await nativeApi().readFileClipboard();
    return {
      paths: state.paths.flatMap((path) => {
        const virtual = this.fromNative(path);
        return virtual ? [virtual] : [];
      }),
      move: state.move,
      supported: true,
    };
  }

  async inspectExternalImport(
    sourcePaths: string[],
    destinationPath: string,
  ): Promise<SystemImportInspection> {
    const inspection = await nativeApi().inspectExternalImport(
      sourcePaths,
      this.toNative(destinationPath),
    );
    return {
      conflicts: this.conflictsFromInspection(inspection.items),
      sameVolume: inspection.sameVolume ?? null,
    };
  }

  async importExternalPaths(
    sourcePaths: string[],
    destinationPath: string,
    move: boolean,
    resolutions: TransferConflictResolutions = {},
  ): Promise<SystemImportResult> {
    // Sources and resolution keys are OS paths already; only the destination
    // needs mapping out of the virtual scheme.
    return nativeApi().importExternalPaths(sourcePaths, this.toNative(destinationPath), move, resolutions);
  }

  async undoNativePaste(): Promise<boolean> {
    return (await nativeApi().undoNativePaste()).handled;
  }

  async redoNativePaste(): Promise<boolean> {
    return (await nativeApi().redoNativePaste()).handled;
  }

  async restoreDeleted(paths: string[]): Promise<void> {
    await nativeApi().restoreDeleted(paths.map((path) => this.toNative(path)));
  }

  async watchDirectory(path: string, onChanged: () => void): Promise<() => void> {
    const unsubscribe = nativeApi().onDirectoryChanged(onChanged);
    const token = await nativeApi().watchDirectory(this.toNative(path));
    return () => {
      unsubscribe();
      void nativeApi().unwatchDirectory(token);
    };
  }

  async getFileBlob(path: string): Promise<Blob | null> {
    try {
      const buffer = await nativeApi().readFile(this.toNative(path));
      return new Blob([buffer]);
    } catch {
      return null;
    }
  }

  thumbnailUrl(path: string, item: FileItem): string | null {
    if (item.previewKind === "none") return null;
    // mtime + size invalidate the cached thumbnail when the file changes.
    return nativeApi().thumbnailUrl(this.toNative(path), `${item.modified ?? 0}-${item.size}`);
  }

  /** Opens a file with its Windows default app (explorer double-click). */
  async openExternally(path: string): Promise<boolean> {
    return nativeApi().openPath(this.toNative(path));
  }

  /** Shows the item selected in File Explorer. */
  async revealInShell(path: string): Promise<boolean> {
    return nativeApi().reveal(this.toNative(path));
  }
}
