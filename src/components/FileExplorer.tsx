import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { tagStyleFor, useLumina, useT, type FileTransferConflict } from "../state/store";
import type { TransferConflictAction, TransferConflictResolutions } from "../fs/types";
import type {
  FileItem,
  FileSortDirection,
  FileSortField,
  LocationPathSegment,
} from "../core/models";
import { externalDropMoves } from "../core/models";
import {
  CARD_WIDTH_ZOOM_LEVELS,
  cardHeightForWidth,
  cssColorFor,
  glyphKindFor,
} from "../core/models";
import { formatModified, formatSize } from "../core/format";
import { getDisplayNameWithoutExtension } from "../core/tagParser";
import {
  isElectron,
  nativeApi,
  type NativeFileOperationProgress,
} from "../fs/electronApi";
import {
  addDemoLocation,
  addRealLocation,
  canAddRealFolder,
} from "./locationActions";
import { searchResultParentPath } from "./searchResultNavigation";
import { useLazyThumbnail } from "./useThumbnail";
import { useVirtualGrid } from "./useVirtualGrid";
import {
  endTagDrag,
  beginTagDrag,
  getActiveTagDrag,
  hasTagDrag,
  readTagDrag,
} from "./tagDrag";
import {
  ConfirmDialog,
  GlassDialog,
  GlassDialogFooter,
  useOverlay,
} from "./overlays";
import { LiquidGlassButton } from "./LiquidGlassButton";
import { GlassTagChip } from "./GlassTagChip";
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassCounter,
} from "./liquid-glass";
import { GlassInput } from "./liquid-glass/glass-input";
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuLabel,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from "./liquid-glass/glass-menu";
import {
  GlassPopover,
  GlassPopoverContent,
  GlassPopoverTrigger,
} from "./liquid-glass/glass-popover";
import {
  BackIcon,
  ChevronRightIcon,
  CloseIcon,
  FilterIcon,
  FolderIcon,
  ForwardIcon,
  GlyphIcon,
  MinusIcon,
  OpenIcon,
  PlusIcon,
  RefreshIcon,
  RenameIcon,
  SearchIcon,
  SortIcon,
  TrashIcon,
  UpIcon,
} from "./icons";

const SORT_FIELDS: { field: FileSortField; labelKey: string }[] = [
  { field: "name", labelKey: "SortName" },
  { field: "modified", labelKey: "SortModified" },
  { field: "type", labelKey: "SortType" },
  { field: "size", labelKey: "SortSize" },
];

interface PendingTransfer {
  /** "transfer": in-app clipboard fallback; "systemPaste": native Ctrl+V;
      "externalImport": files dropped in from Windows Explorer. */
  readonly kind: "transfer" | "systemPaste" | "externalImport";
  /** Virtual paths, except externalImport where they are OS paths. */
  readonly paths: string[];
  readonly move: boolean;
  readonly conflicts: FileTransferConflict[];
  readonly index: number;
  readonly resolutions: TransferConflictResolutions;
  /** externalImport only: drop destination (other kinds paste into the current folder). */
  readonly destinationPath?: string;
}

export function FileExplorer() {
  const t = useT();
  const selectedLocationId = useLumina((s) => s.selectedLocationId);
  const currentPath = useLumina((s) => s.currentPath);
  const files = useLumina((s) => s.files);
  const isBusy = useLumina((s) => s.isBusy);
  const errorMessage = useLumina((s) => s.errorMessage);
  const selectedCount = useLumina((s) => s.selectedPaths.size);
  const focusedPath = useLumina((s) => s.focusedPath);
  const zoomLevelIndex = useLumina((s) => s.zoomLevelIndex);
  const isNativeLocation = useLumina(
    (s) => s.locations.find((l) => l.id === s.selectedLocationId)?.kind === "native",
  );
  const locationsCount = useLumina((s) => s.locations.length);
  const sort = useLumina((s) => s.sort);
  const canAddFolder = canAddRealFolder();
  const cardWidth = CARD_WIDTH_ZOOM_LEVELS[zoomLevelIndex];

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [permanentDelete, setPermanentDelete] = useState(false);
  const [pendingTransfer, setPendingTransfer] = useState<PendingTransfer | null>(null);
  const [fileOperation, setFileOperation] = useState<NativeFileOperationProgress | null>(null);
  const [showFileOperation, setShowFileOperation] = useState(false);
  const [cutPaths, setCutPaths] = useState<Set<string>>(() => new Set());
  // Highlighted destination of a Windows Explorer drag: a folder card's
  // virtual path, or the current folder when the grid itself is the target.
  const [externalDropPath, setExternalDropPath] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const clipboardRef = useRef<{ paths: string[]; cut: boolean } | null>(null);
  const clipboardWriteRef = useRef<Promise<void> | null>(null);
  const fileOperationRef = useRef<NativeFileOperationProgress | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const virtual = useVirtualGrid(gridRef, files.length, cardWidth, cardHeightForWidth(cardWidth));
  const { ensureIndexVisible } = virtual;

  // Ctrl+wheel zoom needs preventDefault, which React's passive wheel
  // listeners cannot deliver — attach natively.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      useLumina.getState().zoomByWheelDelta(-Math.sign(event.deltaY));
    };
    grid.addEventListener("wheel", onWheel, { passive: false });
    return () => grid.removeEventListener("wheel", onWheel);
  }, [selectedLocationId]);

  // Same-directory reloads (tag drop, rename, delete, undo) re-focus the
  // acted-on file; follow it if the reload re-sorted it out of view. The
  // card may not be mounted yet, so reveal by index rather than by DOM.
  useEffect(() => {
    if (!focusedPath) return;
    ensureIndexVisible(useLumina.getState().files.findIndex((f) => f.path === focusedPath));
  }, [focusedPath, ensureIndexVisible]);

  useEffect(() => {
    let disposed = false;
    let stopWatching: () => void = () => undefined;
    void useLumina
      .getState()
      .watchCurrentDirectory(() => {
        if (!disposed) void useLumina.getState().refresh();
      })
      .then((stop) => {
        if (disposed) stop();
        else stopWatching = stop;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      stopWatching();
    };
  }, [selectedLocationId, currentPath]);

  useEffect(() => {
    let cancelled = false;
    const syncSystemClipboard = async () => {
      const clipboard = await useLumina.getState().readSystemClipboard();
      if (cancelled || !clipboard.supported) return;
      clipboardRef.current = null;
      setCutPaths(clipboard.move ? new Set(clipboard.paths) : new Set());
    };
    const onFocus = () => void syncSystemClipboard();
    void syncSystemClipboard();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [selectedLocationId]);

  // Themed progress for native Shell operations. One dialog tracks the most
  // recent session; it only appears after 300ms so quick operations never
  // flash it. "cancelling" is sticky — later progress ticks keep the numbers
  // fresh but cannot flip the label back.
  useEffect(() => {
    if (!isElectron()) return;
    const clearRevealTimer = () => {
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
    };
    const unsubscribe = nativeApi().onFileOperationProgress((event) => {
      if (event.phase === "started") {
        clearRevealTimer();
        fileOperationRef.current = event;
        setFileOperation(event);
        setShowFileOperation(false);
        revealTimerRef.current = window.setTimeout(() => {
          if (fileOperationRef.current?.id === event.id) setShowFileOperation(true);
        }, 300);
        return;
      }
      const current = fileOperationRef.current;
      if (!current || current.id !== event.id) return;
      if (event.phase === "completed" || event.phase === "failed") {
        clearRevealTimer();
        fileOperationRef.current = null;
        setShowFileOperation(false);
        setFileOperation(null);
        return;
      }
      const next: NativeFileOperationProgress = {
        ...current,
        ...event,
        phase: current.phase === "cancelling" && event.phase === "progress"
          ? "cancelling"
          : event.phase,
      };
      fileOperationRef.current = next;
      setFileOperation(next);
    });
    return () => {
      clearRevealTimer();
      unsubscribe();
    };
  }, []);

  // App-level shortcuts (skipped while typing in a field).
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      const state = useLumina.getState();
      if (typing) return;
      if (event.ctrlKey && (event.code === "KeyF" || event.code === "KeyE")) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (event.key === "F5") {
        event.preventDefault();
        void state.refresh();
      } else if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        void state.navigateBack();
      } else if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        void state.navigateForward();
      } else if (event.altKey && event.key === "ArrowUp") {
        event.preventDefault();
        void state.navigateToParent();
      } else if (event.key === "Backspace") {
        event.preventDefault();
        void state.navigateBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const columnsOf = (): number => virtual.columns;

  const restoreGridFocus = useCallback(() => {
    window.requestAnimationFrame(() => gridRef.current?.focus({ preventScroll: true }));
  }, []);

  const moveFocus = (delta: number, extend: boolean, focusOnly: boolean) => {
    const state = useLumina.getState();
    if (state.files.length === 0) return;
    const current = state.focusedPath ?? [...state.selectedPaths][0] ?? null;
    const currentIndex = current
      ? state.files.findIndex((f) => f.path === current)
      : -1;
    const target =
      currentIndex < 0
        ? 0
        : Math.min(Math.max(currentIndex + delta, 0), state.files.length - 1);
    const path = state.files[target].path;
    ensureIndexVisible(target);
    if (extend) state.extendSelectionTo(path);
    else if (focusOnly) state.focusPath(path);
    else state.selectOnly(path);
  };

  // File-operation shortcuts belong to the explorer window, not to the grid
  // element's DOM focus. A pointer-selected card is a non-focusable div, so
  // grid-only handlers silently miss Ctrl+C/X/V (and Ctrl+Z/Y) after a click.
  useEffect(() => {
    const onFileShortcut = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      const overlayOpen = document.querySelector('[role="dialog"], [role="menu"], .lg-popover');
      if (typing || overlayOpen || !event.ctrlKey || event.altKey) return;

      const state = useLumina.getState();
      if (!state.selectedLocationId) return;
      const key = event.key.toLowerCase();
      const isLetter = (letter: string) =>
        event.code === `Key${letter.toUpperCase()}` || key === letter.toLowerCase();

      if (isLetter("a") && !event.shiftKey) {
        event.preventDefault();
        state.selectAll();
        return;
      }

      if ((isLetter("c") || isLetter("x")) && !event.shiftKey) {
        if (state.selectedPaths.size === 0) return;
        event.preventDefault();
        const cut = isLetter("x");
        const paths = [...state.selectedPaths];
        clipboardRef.current = { paths, cut };
        setCutPaths(cut ? new Set(paths) : new Set());
        clipboardWriteRef.current = state.copyPathsToSystemClipboard(paths, cut);
        return;
      }

      if (isLetter("v") && !event.shiftKey) {
        event.preventDefault();
        void (async () => {
          await clipboardWriteRef.current;
          const currentState = useLumina.getState();
          try {
            // Native locations: inspect the system clipboard first so any
            // conflict is settled in Lumina's dialog — the Shell operation
            // then runs with all Windows prompts suppressed.
            const inspection = await currentState.inspectSystemClipboardPaste();
            if (inspection) {
              if (!inspection.hasFiles) return;
              if (inspection.conflicts.length > 0) {
                setPendingTransfer({
                  kind: "systemPaste",
                  paths: [],
                  move: inspection.move,
                  conflicts: inspection.conflicts,
                  index: 0,
                  resolutions: {},
                });
                return;
              }
              const result = await currentState.pasteSystemClipboard();
              if (result.pasted) {
                clipboardRef.current = null;
                setCutPaths(new Set());
              }
              return;
            }

            // Adapters without a system clipboard fall back to the in-app one.
            const clipboard = clipboardRef.current;
            if (!clipboard) return;
            const conflicts = await currentState.inspectTransfer(clipboard.paths, clipboard.cut);
            if (conflicts.length > 0) {
              setPendingTransfer({
                kind: "transfer",
                paths: clipboard.paths,
                move: clipboard.cut,
                conflicts,
                index: 0,
                resolutions: {},
              });
            } else {
              await currentState.transferPaths(clipboard.paths, clipboard.cut);
              if (clipboard.cut) setCutPaths(new Set());
            }
          } catch (error) {
            useLumina.setState({
              errorMessage: error instanceof Error ? error.message : String(error),
            });
          }
        })();
        return;
      }

      if (isLetter("d") && !event.shiftKey) {
        if (state.selectedPaths.size === 0) return;
        event.preventDefault();
        setPermanentDelete(false);
        setConfirmDelete(true);
        return;
      }

      if (isLetter("n") && event.shiftKey) {
        event.preventDefault();
        void state.createFolder();
        return;
      }

      if (isLetter("z")) {
        event.preventDefault();
        if (event.shiftKey) void state.redoLastFileOperation();
        else void state.undoLastFileOperation();
        return;
      }

      if (isLetter("y") && !event.shiftKey) {
        event.preventDefault();
        void state.redoLastFileOperation();
      }
    };

    window.addEventListener("keydown", onFileShortcut);
    return () => window.removeEventListener("keydown", onFileShortcut);
  }, []);

  const resolveTransferConflict = (action: TransferConflictAction) => {
    if (!pendingTransfer) return;
    const conflict = pendingTransfer.conflicts[pendingTransfer.index];
    const resolutions = {
      ...pendingTransfer.resolutions,
      [conflict.sourcePath.toLowerCase()]: action,
    };
    const next = pendingTransfer.index + 1;
    if (next < pendingTransfer.conflicts.length) {
      setPendingTransfer({ ...pendingTransfer, index: next, resolutions });
      return;
    }
    setPendingTransfer(null);
    if (pendingTransfer.kind === "externalImport") {
      if (pendingTransfer.destinationPath) {
        void useLumina.getState().importExternalPaths(
          pendingTransfer.paths,
          pendingTransfer.destinationPath,
          pendingTransfer.move,
          resolutions,
        );
      }
      return;
    }
    if (pendingTransfer.kind === "systemPaste") {
      void (async () => {
        const result = await useLumina.getState().pasteSystemClipboard(resolutions);
        if (result.pasted) {
          clipboardRef.current = null;
          setCutPaths(new Set());
        }
      })();
      return;
    }
    void useLumina.getState().transferPaths(pendingTransfer.paths, pendingTransfer.move, resolutions);
    if (pendingTransfer.move) setCutPaths(new Set());
  };

  const requestDelete = useCallback((permanently: boolean) => {
    setPermanentDelete(permanently);
    setConfirmDelete(true);
  }, []);
  // Stable per-card callback so memoized cards skip re-rendering.
  const requestDeleteToTrash = useCallback(() => requestDelete(false), [requestDelete]);

  const cancelFileOperation = () => {
    const operation = fileOperationRef.current;
    if (!operation || operation.phase === "cancelling") return;
    const cancelling = { ...operation, phase: "cancelling" as const };
    fileOperationRef.current = cancelling;
    setFileOperation(cancelling);
    void nativeApi().cancelFileOperation(operation.id);
  };

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).tagName === "INPUT") return;
    const state = useLumina.getState();
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        moveFocus(-1, event.shiftKey, event.ctrlKey && !event.shiftKey);
        break;
      case "ArrowRight":
        event.preventDefault();
        moveFocus(1, event.shiftKey, event.ctrlKey && !event.shiftKey);
        break;
      case "ArrowUp":
        if (event.altKey) break;
        event.preventDefault();
        moveFocus(-columnsOf(), event.shiftKey, event.ctrlKey && !event.shiftKey);
        break;
      case "ArrowDown":
        event.preventDefault();
        moveFocus(columnsOf(), event.shiftKey, event.ctrlKey && !event.shiftKey);
        break;
      case "Home":
        event.preventDefault();
        moveFocus(-state.files.length, event.shiftKey, event.ctrlKey && !event.shiftKey);
        break;
      case "End":
        event.preventDefault();
        moveFocus(state.files.length, event.shiftKey, event.ctrlKey && !event.shiftKey);
        break;
      case "Enter": {
        if (event.altKey) break;
        const focused = state.files.find((f) => f.path === state.focusedPath);
        if (focused) {
          event.preventDefault();
          void state.openFile(focused);
        }
        break;
      }
      case "F2":
        if (state.focusedPath) {
          event.preventDefault();
          state.beginRename(state.focusedPath);
        }
        break;
      case "Delete":
        if (state.selectedPaths.size > 0) {
          event.preventDefault();
          requestDelete(event.shiftKey);
        }
        break;
      case " ":
        if (event.ctrlKey && state.focusedPath) {
          event.preventDefault();
          state.toggleSelect(state.focusedPath);
        }
        break;
      case "Escape":
        state.clearSelection();
        break;
    }
  };

  const onGridPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!target.closest("input, button, [contenteditable='true']")) {
      gridRef.current?.focus({ preventScroll: true });
    }
    if (event.target === event.currentTarget) {
      useLumina.getState().clearSelection();
    }
  };

  // Windows Explorer drops: the grid imports into the folder being viewed and
  // a folder card imports into that folder. Lumina never drags files out, so
  // "Files" payloads always come from outside the app.
  const externalDropTargetOf = (event: DragEvent<HTMLDivElement>): string | null => {
    if (!isNativeLocation || !isElectron() || !event.dataTransfer.types.includes("Files")) {
      return null;
    }
    const state = useLumina.getState();
    const card = (event.target as HTMLElement).closest("[data-path]");
    if (card) {
      const target = state.files.find((f) => f.path === card.getAttribute("data-path"));
      if (target?.isDirectory) return target.path;
    }
    // Search and tag-filter grids mix files from many folders; only folder
    // cards name an unambiguous destination there.
    const recursive = state.searchQuery.trim() !== "" || state.selectedTagFilterIds.size > 0;
    return recursive ? null : state.currentPath || null;
  };

  const onGridDragOver = (event: DragEvent<HTMLDivElement>) => {
    const destination = externalDropTargetOf(event);
    if (destination === null) return;
    event.preventDefault();
    // Explorer-style modifier override. Chromium hides the dragged paths until
    // the drop, so "system" can't know the volume yet: the badge shows "move"
    // (Explorer's same-volume default) and the drop falls back to copy when the
    // sources turn out to live on another volume.
    const preference = useLumina.getState().settings.externalDropDefault;
    event.dataTransfer.dropEffect = externalDropMoves(preference, event, preference === "system")
      ? "move"
      : "copy";
    setExternalDropPath(destination);
  };

  const onGridDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setExternalDropPath(null);
    }
  };

  const onGridDrop = (event: DragEvent<HTMLDivElement>) => {
    setExternalDropPath(null);
    const destination = externalDropTargetOf(event);
    if (destination === null) return;
    event.preventDefault();
    const modifiers = { ctrlKey: event.ctrlKey, shiftKey: event.shiftKey };
    const sourcePaths = [...event.dataTransfer.files]
      .map((file) => {
        try {
          return nativeApi().pathForFile(file);
        } catch {
          return "";
        }
      })
      .filter((sourcePath) => sourcePath !== "");
    if (sourcePaths.length === 0) return;
    void (async () => {
      const state = useLumina.getState();
      const inspection = await state.inspectExternalImport(sourcePaths, destination);
      if (inspection === null) return;
      const move = externalDropMoves(state.settings.externalDropDefault, modifiers, inspection.sameVolume);
      if (inspection.conflicts.length > 0) {
        setPendingTransfer({
          kind: "externalImport",
          paths: sourcePaths,
          destinationPath: destination,
          move,
          conflicts: inspection.conflicts,
          index: 0,
          resolutions: {},
        });
        return;
      }
      await useLumina.getState().importExternalPaths(sourcePaths, destination, move);
    })();
  };

  if (!selectedLocationId) {
    return (
      <div className="explorer">
        <div className="explorer-empty">
          <div className="explorer-empty-badge">
            <GlyphIcon kind="folder" size={44} className="explorer-empty-icon" />
          </div>
          <h3>{t("NoLocationSelected")}</h3>
          <p>{t("NoLocationHint")}</p>
          {locationsCount === 0 && (
            <div className="explorer-empty-actions">
              {canAddFolder && (
                <LiquidGlassButton
                  size="compact"
                  variant="primary"
                  onClick={() => void addRealLocation()}
                >
                  <PlusIcon size={12} />
                  {t("AddLocation")}
                </LiquidGlassButton>
              )}
              <LiquidGlassButton size="compact" onClick={addDemoLocation}>
                {t("AddDemoLocation")}
              </LiquidGlassButton>
            </div>
          )}
        </div>
      </div>
    );
  }

  const currentSortLabelKey =
    SORT_FIELDS.find((entry) => entry.field === sort.field)?.labelKey ?? "SortName";

  return (
    <div className="explorer">
      <ExplorerToolbar
        searchRef={searchRef}
        onRequestDelete={requestDeleteToTrash}
      />
      <Breadcrumbs />
      <ActiveTagFilters />

      {errorMessage && (
        <div className="explorer-error" role="alert">
          {errorMessage}
          <GlassButton
            size="sm"
            pull={false}
            className="!h-7 !w-7 !px-0 ml-auto"
            title={t("Cancel")}
            aria-label={t("Cancel")}
            onClick={() => useLumina.setState({ errorMessage: null })}
          >
            <CloseIcon size={13} />
          </GlassButton>
        </div>
      )}

      <div
        ref={gridRef}
        className={`file-grid${externalDropPath !== null && externalDropPath === currentPath ? " is-external-drop" : ""}`}
        style={
          {
            // Explorer-style distribution: tracks flex to share leftover row
            // space while the card itself stays at --card-width, centered in
            // its track (fixed rows: intrinsic row sizing of column-flex
            // cards is unreliable in Chromium).
            "--card-width": `${cardWidth}px`,
            gridTemplateColumns: `repeat(auto-fill, minmax(min(${cardWidth}px, 100%), 1fr))`,
            gridAutoRows: `${cardHeightForWidth(cardWidth)}px`,
          } as CSSProperties
        }
        tabIndex={0}
        role="grid"
        onKeyDown={onGridKeyDown}
        onPointerDown={onGridPointerDown}
        onDragOver={onGridDragOver}
        onDragLeave={onGridDragLeave}
        onDrop={onGridDrop}
      >
        {virtual.rowsAbove > 0 && (
          <div className="file-grid-spacer" style={{ gridRow: `span ${virtual.rowsAbove}` }} aria-hidden="true" />
        )}
        {files.slice(virtual.start, virtual.end).map((file) => (
          <FileCard
            key={file.path}
            file={file}
            isCut={cutPaths.has(file.path)}
            isExternalDropTarget={externalDropPath === file.path}
            onRenameComplete={restoreGridFocus}
            onRequestDelete={requestDeleteToTrash}
          />
        ))}
        {virtual.rowsBelow > 0 && (
          <div className="file-grid-spacer" style={{ gridRow: `span ${virtual.rowsBelow}` }} aria-hidden="true" />
        )}
        {!isBusy && files.length === 0 && !errorMessage && (
          <div className="explorer-empty">
            <div className="explorer-empty-badge">
              <GlyphIcon kind="folder" size={44} className="explorer-empty-icon" />
            </div>
            <h3>{t("EmptyFolder")}</h3>
            <p>{t("EmptyFolderHint")}</p>
          </div>
        )}
        {isBusy && files.length === 0 && (
          <div className="explorer-loading">
            <span className="lg-spinner" />
            {t("Loading")}
          </div>
        )}
      </div>

      <footer className="explorer-status">
        <StatusCount template={t("ItemsCount", "\u0000")} value={files.length} />
        {selectedCount > 0 && (
          <StatusCount template={t("SelectedCount", "\u0000")} value={selectedCount} />
        )}
        <span className="explorer-status-meta">
          {t(currentSortLabelKey)} {sort.direction === "ascending" ? "↑" : "↓"}
        </span>
      </footer>

      {confirmDelete && (
        <ConfirmDialog
          title={t("Delete")}
          message={t(!permanentDelete && isNativeLocation ? "DeleteConfirmTrash" : "DeleteConfirm", selectedCount)}
          confirmLabel={t("Delete")}
          cancelLabel={t("Cancel")}
          danger
          onConfirm={() => {
            setConfirmDelete(false);
            void useLumina.getState().deleteSelected(permanentDelete);
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
      {pendingTransfer && (
        <TransferConflictDialog
          conflict={pendingTransfer.conflicts[pendingTransfer.index]}
          move={pendingTransfer.move}
          onAction={resolveTransferConflict}
          onCancel={() => setPendingTransfer(null)}
        />
      )}
      {showFileOperation && fileOperation && (
        <FileOperationProgressDialog progress={fileOperation} onCancel={cancelFileOperation} />
      )}
    </div>
  );
}

function StatusCount({ template, value }: { template: string; value: number }) {
  const [prefix = "", suffix = ""] = template.split("\u0000");
  return (
    <span className="explorer-status-item">
      {prefix.trim() && <span>{prefix.trim()}</span>}
      <GlassCounter value={value} className="explorer-status-count" />
      {suffix.trim() && <span>{suffix.trim()}</span>}
    </span>
  );
}

function FileOperationProgressDialog({
  progress,
  onCancel,
}: {
  progress: NativeFileOperationProgress;
  onCancel(): void;
}) {
  const t = useT();
  const title = t(
    progress.action === "copy"
      ? "FileOperationCopyTitle"
      : progress.action === "move"
        ? "FileOperationMoveTitle"
        : "FileOperationDeleteTitle",
  );
  // Points are the Shell's own progress axis (the standard dialog's bar);
  // fall back to bytes, then item counts, else stay indeterminate.
  const pair = (progress.pointsTotal ?? 0) > 0
    ? [progress.pointsCurrent ?? 0, progress.pointsTotal ?? 0]
    : (progress.sizeTotal ?? 0) > 0
      ? [progress.sizeCurrent ?? 0, progress.sizeTotal ?? 0]
      : (progress.itemsTotal ?? 0) > 0
        ? [progress.itemsCurrent ?? 0, progress.itemsTotal ?? 0]
        : null;
  const percent = pair
    ? Math.max(0, Math.min(100, Math.round((pair[0] / pair[1]) * 100)))
    : null;
  const details = progress.phase === "cancelling"
    ? t("FileOperationCancelling")
    : (progress.sizeTotal ?? 0) > 0
      ? t(
          "FileOperationBytesProgress",
          formatSize(Math.min(progress.sizeCurrent ?? 0, progress.sizeTotal ?? 0)),
          formatSize(progress.sizeTotal ?? 0),
        )
      : (progress.itemsTotal ?? 0) > 0
        ? t(
            "FileOperationItemsProgress",
            Math.min(progress.itemsCurrent ?? 0, progress.itemsTotal ?? 0),
            progress.itemsTotal ?? 0,
          )
        : t("FileOperationPreparing", progress.itemCount);

  return (
    <GlassDialog
      title={title}
      onDismiss={() => undefined}
      width={420}
      footer={
        <GlassDialogFooter>
          <LiquidGlassButton
            disabled={progress.phase === "cancelling"}
            onClick={onCancel}
            autoFocus
          >
            {t("Cancel")}
          </LiquidGlassButton>
        </GlassDialogFooter>
      }
    >
      <div className="file-operation-status" role="status" aria-live="polite">
        <progress
          className="file-operation-progress"
          max={100}
          value={percent ?? undefined}
          aria-label={percent === null ? details : `${title}: ${percent}%`}
        />
        <div className="file-operation-details">
          <span>{details}</span>
          {percent !== null && <strong>{percent}%</strong>}
        </div>
      </div>
    </GlassDialog>
  );
}

function TransferConflictDialog({
  conflict,
  move,
  onAction,
  onCancel,
}: {
  conflict: FileTransferConflict;
  move: boolean;
  onAction(action: TransferConflictAction): void;
  onCancel(): void;
}) {
  const t = useT();
  const describe = (file: FileItem) =>
    `${file.isDirectory ? t("Folder") : formatSize(file.size)} · ${
      file.modified ? formatModified(file.modified) : t("UnknownDate")
    }`;
  if (conflict.sameDirectory) {
    return (
      <GlassDialog
        title={t("PasteInterruptedTitle")}
        onDismiss={onCancel}
        width={460}
        footer={
          <GlassDialogFooter>
            <LiquidGlassButton onClick={onCancel}>
              {t("Cancel")}
            </LiquidGlassButton>
            <LiquidGlassButton variant="primary" onClick={() => onAction("skip")} autoFocus>
              {t("ConflictSkip")}
            </LiquidGlassButton>
          </GlassDialogFooter>
        }
      >
        <p className="lg-dialog-message">{t("PasteSameFolderMessage", conflict.source.name)}</p>
      </GlassDialog>
    );
  }
  return (
    <GlassDialog
      title={t("FileConflictTitle")}
      onDismiss={onCancel}
      width={520}
      footer={
        <GlassDialogFooter stack={false} className="conflict-dialog-footer">
          <LiquidGlassButton onClick={onCancel}>
            {t("Cancel")}
          </LiquidGlassButton>
          <LiquidGlassButton onClick={() => onAction("skip")}>
            {t("ConflictSkip")}
          </LiquidGlassButton>
          <LiquidGlassButton onClick={() => onAction("keepBoth")}>
            {t("ConflictKeepBoth")}
          </LiquidGlassButton>
          <LiquidGlassButton
            variant={move ? "danger" : "primary"}
            onClick={() => onAction("replace")}
            autoFocus
          >
            {t("ConflictReplace")}
          </LiquidGlassButton>
        </GlassDialogFooter>
      }
    >
      <p className="lg-dialog-message">{t("FileConflictMessage", conflict.source.name)}</p>
      <div className="file-conflict-details">
        <div className="file-conflict-card">
          <span className="file-conflict-label">{t("ConflictSource")}</span>
          <span className="file-conflict-meta">{describe(conflict.source)}</span>
        </div>
        {conflict.destination && (
          <div className="file-conflict-card">
            <span className="file-conflict-label">{t("ConflictDestination")}</span>
            <span className="file-conflict-meta">{describe(conflict.destination)}</span>
          </div>
        )}
      </div>
    </GlassDialog>
  );
}

function ExplorerToolbar({
  searchRef,
  onRequestDelete,
}: {
  searchRef: React.RefObject<HTMLInputElement | null>;
  onRequestDelete(): void;
}) {
  const t = useT();
  const backStack = useLumina((s) => s.backStack);
  const forwardStack = useLumina((s) => s.forwardStack);
  const scope = useLumina((s) => s.scope);
  const currentPath = useLumina((s) => s.currentPath);
  const searchQuery = useLumina((s) => s.searchQuery);
  const zoomLevelIndex = useLumina((s) => s.zoomLevelIndex);
  const selectedCount = useLumina((s) => s.selectedPaths.size);
  const filterCount = useLumina((s) => s.selectedTagFilterIds.size);
  const locations = useLumina((s) => s.locations);
  const selectedLocationId = useLumina((s) => s.selectedLocationId);
  const glass = useLumina((s) => s.settings.glass);

  const searchTimer = useRef<number | undefined>(undefined);

  const canGoUp = scope !== null && scope.tryGetParentPath(currentPath) !== null;
  const locationName =
    locations.find((l) => l.id === selectedLocationId)?.name ?? "";
  const searchScopeName = useMemo(() => {
    if (!scope || !currentPath) return locationName;
    try {
      const breadcrumbs = scope.getBreadcrumbs(currentPath, locationName);
      return breadcrumbs.at(-1)?.name ?? locationName;
    } catch {
      return locationName;
    }
  }, [scope, currentPath, locationName]);

  const onSearchChange = (value: string) => {
    useLumina.getState().setSearchQuery(value);
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      void useLumina.getState().runSearch();
    }, 300);
  };

  return (
    <div className="explorer-toolbar">
      <GlassButtonGroup
        aria-label={t("AppTitle")}
        size="md"
        material="clear"
        tempo={glass.tempo}
      >
        <GlassButtonGroupItem
          className="toolbar-glass-item !px-2.5"
          title={t("Back")}
          aria-label={t("Back")}
          disabled={backStack.length === 0}
          onClick={() => void useLumina.getState().navigateBack()}
        >
          <BackIcon size={15} />
        </GlassButtonGroupItem>
        <GlassButtonGroupItem
          className="toolbar-glass-item !px-2.5"
          title={t("Forward")}
          aria-label={t("Forward")}
          disabled={forwardStack.length === 0}
          onClick={() => void useLumina.getState().navigateForward()}
        >
          <ForwardIcon size={15} />
        </GlassButtonGroupItem>
        <GlassButtonGroupItem
          className="toolbar-glass-item !px-2.5"
          title={t("UpOneLevel")}
          aria-label={t("UpOneLevel")}
          disabled={!canGoUp}
          onClick={() => void useLumina.getState().navigateToParent()}
        >
          <UpIcon size={15} />
        </GlassButtonGroupItem>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem
          className="toolbar-glass-item !px-2.5"
          title={t("Refresh")}
          aria-label={t("Refresh")}
          onClick={() => void useLumina.getState().refresh()}
        >
          <RefreshIcon size={15} />
        </GlassButtonGroupItem>
      </GlassButtonGroup>

      <GlassInput
        ref={searchRef}
        type="search"
        size="md"
        material="clear"
        clearable
        clearLabel={t("Cancel")}
        start={<SearchIcon size={15} />}
        placeholder={searchScopeName ? t("SearchInFolder", searchScopeName) : t("Search")}
        aria-label={searchScopeName ? t("SearchInFolder", searchScopeName) : t("Search")}
        value={searchQuery}
        onValueChange={(next) => onSearchChange(next)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            window.clearTimeout(searchTimer.current);
            void useLumina.getState().runSearch();
          } else if (e.key === "Escape" && searchQuery) {
            e.stopPropagation();
            onSearchChange("");
          }
        }}
        className="explorer-glass-search flex-1 min-w-[140px]"
      />

      <div className="toolbar-actions">
        <GlassButtonGroup
          aria-label={t("NewFolder")}
          size="md"
          material="clear"
          tempo={glass.tempo}
        >
          <GlassButtonGroupItem
            className="toolbar-glass-item !px-2.5"
            title={t("NewFolder")}
            aria-label={t("NewFolder")}
            onClick={() => void useLumina.getState().createFolder()}
          >
            <PlusIcon size={15} />
          </GlassButtonGroupItem>
          <GlassButtonGroupItem
            className="toolbar-glass-item !px-2.5"
            title={t("Delete")}
            aria-label={t("Delete")}
            disabled={selectedCount === 0}
            onClick={onRequestDelete}
          >
            <TrashIcon size={15} />
          </GlassButtonGroupItem>
        </GlassButtonGroup>

        <SortMenuButton />
        <TagFilterPopover filterCount={filterCount} />

        <GlassButtonGroup
          aria-label={t("Zoom")}
          size="md"
          material="clear"
          tempo={glass.tempo}
        >
          <GlassButtonGroupItem
            className="toolbar-glass-item !px-2.5"
            title={t("ZoomOut")}
            aria-label={t("ZoomOut")}
            disabled={zoomLevelIndex === 0}
            onClick={() => useLumina.getState().zoomByWheelDelta(-1)}
          >
            <MinusIcon size={15} />
          </GlassButtonGroupItem>
          <GlassButtonGroupItem
            className="toolbar-glass-item !px-2.5"
            title={t("ZoomIn")}
            aria-label={t("ZoomIn")}
            disabled={zoomLevelIndex === CARD_WIDTH_ZOOM_LEVELS.length - 1}
            onClick={() => useLumina.getState().zoomByWheelDelta(1)}
          >
            <PlusIcon size={15} />
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
    </div>
  );
}

function SortMenuButton() {
  const t = useT();
  const sort = useLumina((s) => s.sort);
  const setSort = useLumina((s) => s.setSort);
  const glass = useLumina((s) => s.settings.glass);
  const currentSortLabelKey =
    SORT_FIELDS.find((entry) => entry.field === sort.field)?.labelKey ?? "SortName";
  const sortTitle = `${t("SortBy")}: ${t(currentSortLabelKey)} (${t(sort.direction === "ascending" ? "SortAscending" : "SortDescending")})`;

  return (
    <GlassMenu tempo={glass.tempo}>
      <GlassMenuTrigger
        title={sortTitle}
        aria-label={sortTitle}
        className="!h-10 !w-10 !px-0"
      >
        <SortIcon size={15} />
      </GlassMenuTrigger>
      <GlassMenuContent align="end" className="text-[13px]">
        <GlassMenuGroup>
          <GlassMenuLabel>{t("SortByHeading")}</GlassMenuLabel>
          <GlassMenuRadioGroup
            value={sort.field}
            onValueChange={(value) => void setSort(value as FileSortField, undefined)}
          >
            {SORT_FIELDS.map(({ field, labelKey }) => (
              <GlassMenuRadioItem key={field} value={field} className="!h-9 !text-[13px]">
                {t(labelKey)}
              </GlassMenuRadioItem>
            ))}
          </GlassMenuRadioGroup>
        </GlassMenuGroup>
        <GlassMenuSeparator />
        <GlassMenuGroup>
          <GlassMenuLabel>{t("SortOrderHeading")}</GlassMenuLabel>
          <GlassMenuRadioGroup
            value={sort.direction}
            onValueChange={(value) => void setSort(undefined, value as FileSortDirection)}
          >
            {(["ascending", "descending"] as const).map((direction) => (
              <GlassMenuRadioItem key={direction} value={direction} className="!h-9 !text-[13px]">
                {t(direction === "ascending" ? "SortAscending" : "SortDescending")}
              </GlassMenuRadioItem>
            ))}
          </GlassMenuRadioGroup>
        </GlassMenuGroup>
      </GlassMenuContent>
    </GlassMenu>
  );
}

function TagFilterPopover({ filterCount }: { filterCount: number }) {
  const t = useT();
  const tagGroups = useLumina((s) => s.tagGroups);
  const tagStyles = useLumina((s) => s.tagStyles);
  const selectedIds = useLumina((s) => s.selectedTagFilterIds);
  const toggleTagFilter = useLumina((s) => s.toggleTagFilter);
  const clearTagFilters = useLumina((s) => s.clearTagFilters);
  const glass = useLumina((s) => s.settings.glass);
  const hasTags = tagGroups.some((g) => g.tags.length > 0);

  return (
    <GlassPopover from="top" tempo={glass.tempo}>
      <GlassPopoverTrigger
        title={t("Tags")}
        aria-label={t("Tags")}
        className={`relative !h-10 !w-10 !px-0${filterCount > 0 ? " toolbar-item-active" : ""}`}
      >
        <FilterIcon size={15} />
        {filterCount > 0 && <span className="nav-badge">{filterCount}</span>}
      </GlassPopoverTrigger>
      <GlassPopoverContent over="edge" side="bottom" align="end" className="w-80">
        <div className="tag-filter">
          <div className="tag-filter-header">
            <span className="tag-filter-heading">{t("Tags")}</span>
            <LiquidGlassButton
              size="compact"
              disabled={selectedIds.size === 0}
              onClick={() => void clearTagFilters()}
            >
              <CloseIcon size={11} />
              {t("ClearTagFilters")}
            </LiquidGlassButton>
          </div>
          {!hasTags && <p className="sidebar-empty">{t("TagFilterEmpty")}</p>}
          {hasTags && (
            <div className="tag-filter-scroll">
              {tagGroups.map(
                (group) =>
                  group.tags.length > 0 && (
                    <div key={group.id} className="tag-filter-group">
                      <span className="tag-filter-title">{group.name}</span>
                      <div className="tag-chips">
                        {group.tags.map((tag) => {
                          const style = tagStyleFor(tagStyles, tag.name);
                          const active = selectedIds.has(tag.id);
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              className={`tag-chip tag-filter-chip${active ? " is-filtered" : ""}`}
                              style={
                                {
                                  "--tag-filter-color": cssColorFor(style.color),
                                  ...(active
                                    ? { background: cssColorFor(style.color), color: style.textColor }
                                    : {}),
                                } as CSSProperties
                              }
                              onClick={() => void toggleTagFilter(tag.id)}
                            >
                              {tag.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ),
              )}
            </div>
          )}
        </div>
      </GlassPopoverContent>
    </GlassPopover>
  );
}

function Breadcrumbs() {
  const scope = useLumina((s) => s.scope);
  const currentPath = useLumina((s) => s.currentPath);
  const locations = useLumina((s) => s.locations);
  const selectedLocationId = useLumina((s) => s.selectedLocationId);

  const segments = useMemo<LocationPathSegment[]>(() => {
    if (!scope || !currentPath) return [];
    const name = locations.find((l) => l.id === selectedLocationId)?.name ?? "";
    try {
      return scope.getBreadcrumbs(currentPath, name);
    } catch {
      return [];
    }
  }, [scope, currentPath, locations, selectedLocationId]);

  if (segments.length === 0) return null;
  return (
    <nav className="breadcrumbs" aria-label="breadcrumbs">
      {segments.map((segment, index) => {
        const isCurrent = index === segments.length - 1;
        return (
          <span key={segment.path} className="breadcrumb-item-wrap">
            {index > 0 && <ChevronRightIcon size={12} className="breadcrumb-sep" />}
            {isCurrent ? (
              <span className="breadcrumb-item is-current" aria-current="page">
                {segment.name}
              </span>
            ) : (
              <button
                type="button"
                className="breadcrumb-item"
                onClick={() => void useLumina.getState().openDirectory(segment.path)}
              >
                {segment.name}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
}

function ActiveTagFilters() {
  const t = useT();
  const tagGroups = useLumina((s) => s.tagGroups);
  const tagStyles = useLumina((s) => s.tagStyles);
  const selectedIds = useLumina((s) => s.selectedTagFilterIds);
  const toggleTagFilter = useLumina((s) => s.toggleTagFilter);
  const clearTagFilters = useLumina((s) => s.clearTagFilters);

  const activeTags = useMemo(() => {
    if (selectedIds.size === 0) return [];
    const list: { id: string; name: string }[] = [];
    for (const group of tagGroups) {
      for (const tag of group.tags) {
        if (selectedIds.has(tag.id)) list.push({ id: tag.id, name: tag.name });
      }
    }
    return list;
  }, [tagGroups, selectedIds]);

  if (activeTags.length === 0) return null;

  return (
    <div className="active-filters-bar" role="region" aria-label={t("ActiveFilters")}>
      <span className="active-filters-label">
        <FilterIcon size={11} />
        {t("ActiveFilters")}
      </span>
      <div className="active-filters-chips">
        {activeTags.map((tag) => {
          const style = tagStyleFor(tagStyles, tag.name);
          return (
            <GlassTagChip
              key={tag.id}
              color={cssColorFor(style.color)}
              label={tag.name}
              className="active-filter-chip"
              title={t("RemoveFilter", tag.name)}
              aria-label={t("RemoveFilter", tag.name)}
              trailing={<CloseIcon size={10} className="active-filter-remove" />}
              onClick={() => void toggleTagFilter(tag.id)}
            />
          );
        })}
      </div>
      <LiquidGlassButton
        size="compact"
        className="active-filters-clear-btn !h-[26px] !px-2.5 !text-[11.5px]"
        onClick={() => void clearTagFilters()}
      >
        <CloseIcon size={10} />
        {t("ClearTagFilters")}
      </LiquidGlassButton>
    </div>
  );
}

// Memoized: the grid re-renders on every scroll step and selection change,
// and only the cards whose own props or subscribed state changed should
// pay for it. All callbacks passed in are stable.
const FileCard = memo(function FileCard({
  file,
  isCut,
  isExternalDropTarget,
  onRenameComplete,
  onRequestDelete,
}: {
  file: FileItem;
  isCut: boolean;
  /** True while a Windows Explorer drag hovers this folder card. */
  isExternalDropTarget: boolean;
  onRenameComplete(): void;
  onRequestDelete(): void;
}) {
  const t = useT();
  const selected = useLumina((s) => s.selectedPaths.has(file.path));
  const focused = useLumina((s) => s.focusedPath === file.path);
  const renaming = useLumina((s) => s.renamingPath === file.path);
  const hideExtension = useLumina((s) => s.settings.hideFileExtension);
  const showParent = useLumina((s) => s.settings.showParentFolderInRecursiveSearch);
  const isNativeLocation = useLumina(
    (s) => s.locations.find((l) => l.id === s.selectedLocationId)?.kind === "native",
  );
  const { openMenu } = useOverlay();

  const [thumbRef, thumbUrl, onThumbError] = useLazyThumbnail(file);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const chipsRef = useRef<HTMLDivElement | null>(null);

  const displayName =
    !file.isDirectory && hideExtension
      ? getDisplayNameWithoutExtension(file.name)
      : file.displayName;
  const parentPath = searchResultParentPath(file, showParent);

  const select = (event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    const state = useLumina.getState();
    if (event.shiftKey) state.extendSelectionTo(file.path);
    else if (event.ctrlKey || event.metaKey) state.toggleSelect(file.path);
    else state.selectOnly(file.path);
  };

  const cardMenu = () => [
    {
      key: "open",
      label: t("Open"),
      icon: <OpenIcon />,
      onSelect: () => void useLumina.getState().openFile(file),
    },
    ...(isNativeLocation
      ? [
          {
            key: "reveal",
            label: t("ShowInExplorer"),
            icon: <FolderIcon />,
            onSelect: () => void useLumina.getState().revealFile(file),
          },
        ]
      : []),
    {
      key: "rename",
      label: t("Rename"),
      icon: <RenameIcon />,
      onSelect: () => useLumina.getState().beginRename(file.path),
    },
    {
      key: "delete",
      label: t("Delete"),
      icon: <TrashIcon />,
      danger: true,
      separatorAbove: true,
      onSelect: onRequestDelete,
    },
  ];

  const insertionIndexFrom = (event: DragEvent): number => {
    const chips = chipsRef.current;
    if (!chips) return file.tags.length;
    let index = 0;
    for (const child of chips.querySelectorAll<HTMLElement>("[data-chip-index]")) {
      const rect = child.getBoundingClientRect();
      const after =
        event.clientY > rect.bottom ||
        (event.clientY >= rect.top && event.clientX > rect.left + rect.width / 2);
      if (after) index = Number(child.dataset.chipIndex) + 1;
    }
    return index;
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (file.isDirectory || !hasTagDrag(event.dataTransfer)) return;
    if (getActiveTagDrag()?.sourcePath === file.path) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDropIndex(insertionIndexFrom(event));
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    setDropIndex(null);
    const payload = readTagDrag(event.dataTransfer);
    if (!payload || file.isDirectory) return;
    event.preventDefault();
    const state = useLumina.getState();
    const index = insertionIndexFrom(event);
    void (async () => {
      // Chips dragged off another card move rather than copy.
      if (payload.sourcePath && payload.sourcePath !== file.path) {
        const source = state.files.find((f) => f.path === payload.sourcePath);
        if (source) await state.removeTagFromFile(source, payload.name);
      }
      const current = useLumina
        .getState()
        .files.find((f) => f.path === file.path) ?? file;
      await state.insertTagIntoFile(current, payload.name, index);
    })();
  };

  const chips: (string | { preview: true })[] = [...file.tags];
  if (dropIndex !== null) {
    chips.splice(Math.min(dropIndex, chips.length), 0, { preview: true });
  }

  return (
    <div
      data-path={file.path}
      className={[
        "file-card",
        isCut ? "is-cut" : "",
        selected ? "is-selected" : "",
        focused ? "is-focused" : "",
        renaming ? "is-renaming" : "",
        dropIndex !== null || isExternalDropTarget ? "is-drop-target" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      role="gridcell"
      aria-selected={selected}
      onPointerDown={(e) => {
        if (e.button === 0) select(e);
      }}
      onDoubleClick={() => void useLumina.getState().openFile(file)}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!selected) select(e);
        openMenu(e.clientX, e.clientY, cardMenu());
      }}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropIndex(null);
      }}
      onDrop={onDrop}
    >
      <div className={`file-preview${file.tags.length > 0 || dropIndex !== null ? " has-tags" : ""}`} ref={thumbRef}>
        {thumbUrl ? (
          <img src={thumbUrl} alt="" draggable={false} loading="lazy" decoding="async" onError={onThumbError} />
        ) : (
          <GlyphIcon kind={glyphKindFor(file)} size={54} className="file-glyph" />
        )}
        {(file.tags.length > 0 || dropIndex !== null) && (
          <div className="file-tags" ref={chipsRef}>
            {chips.map((chip, index) =>
              typeof chip === "string" ? (
                <FileTagChip key={`${chip}-${index}`} file={file} name={chip} index={index} />
              ) : (
                <span key="preview" className="tag-chip is-preview">
                  {getActiveTagDrag()?.name ?? t("DropTagHint")}
                </span>
              ),
            )}
          </div>
        )}
      </div>
      <div className="file-info">
        {renaming ? (
          <RenameInput file={file} onComplete={onRenameComplete} />
        ) : (
          <>
            <div className="file-name-row">
              {parentPath && (
                <button
                  type="button"
                  className="file-parent"
                  title={t("OpenContainingFolder", file.relativePath)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    void useLumina.getState().openDirectory(parentPath);
                  }}
                >
                  {file.relativePath}
                </button>
              )}
              <span className="file-name" title={file.name}>
                {displayName}
              </span>
            </div>
            <span className="file-meta">
              {file.isDirectory ? t("Folder") : formatSize(file.size)}
              {file.modified !== null && ` · ${formatModified(file.modified)}`}
            </span>
          </>
        )}
      </div>
    </div>
  );
});

function FileTagChip({ file, name, index }: { file: FileItem; name: string; index: number }) {
  const t = useT();
  const tagStyles = useLumina((s) => s.tagStyles);
  const { openMenu } = useOverlay();
  const style = tagStyleFor(tagStyles, name);
  return (
    <span
      data-chip-index={index}
      className="tag-chip tag-chip-tinted file-tag-chip"
      style={{ "--tag-color": cssColorFor(style.color) } as CSSProperties}
      draggable
      title={name}
      onPointerDown={(e) => e.stopPropagation()}
      onDragStart={(e) => {
        e.stopPropagation();
        beginTagDrag(e.dataTransfer, { name, sourcePath: file.path });
      }}
      onDragEnd={endTagDrag}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e.clientX, e.clientY, [
          {
            key: "remove",
            label: t("RemoveTagFromFile"),
            icon: <CloseIcon />,
            danger: true,
            onSelect: () => void useLumina.getState().removeTagFromFile(file, name),
          },
        ]);
      }}
    >
      <span className="tag-chip-dot" aria-hidden="true" />
      <span className="tag-chip-label">{name}</span>
    </span>
  );
}

function RenameInput({ file, onComplete }: { file: FileItem; onComplete(): void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const committed = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    // Pre-select the display name without extension, keeping any leading
    // "[tags] " prefix and the extension out of the initial selection.
    const displayStart = file.name.length - file.displayName.length;
    const base = getDisplayNameWithoutExtension(file.name);
    input.setSelectionRange(displayStart, displayStart + base.length);
  }, [file.name, file.displayName]);

  const commit = (value: string) => {
    if (committed.current) return;
    committed.current = true;
    void useLumina.getState().commitRename(file.path, value).finally(onComplete);
  };

  return (
    <GlassInput
      ref={inputRef}
      size="sm"
      clearable={false}
      defaultValue={file.name}
      className="w-full file-rename"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit(e.currentTarget.value);
        else if (e.key === "Escape") {
          committed.current = true;
          useLumina.getState().cancelRename();
          onComplete();
        }
      }}
      onBlur={(e) => commit(e.currentTarget.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}
