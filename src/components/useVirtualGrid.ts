import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

// Must match .file-grid in index.css.
export const GRID_GAP = 14;
export const GRID_PADDING_TOP = 6;
export const GRID_PADDING_X = 32; // 16px each side
/** Rows rendered beyond the viewport on each side so scrolling never shows a gap. */
export const OVERSCAN_ROWS = 2;

export interface GridWindow {
  /** First mounted item index. */
  readonly start: number;
  /** One past the last mounted item index. */
  readonly end: number;
  readonly columns: number;
  /** Whole rows above/below the mounted slice, rendered as spacer cells. */
  readonly rowsAbove: number;
  readonly rowsBelow: number;
}

/**
 * Track count Chromium produces for
 * `repeat(auto-fill, minmax(min(cardWidth, 100%), 1fr))` with `gap`.
 */
export function gridColumnsFor(contentWidth: number, cardWidth: number, gap = GRID_GAP): number {
  const track = Math.min(cardWidth, Math.max(contentWidth, 1));
  return Math.max(1, Math.floor((contentWidth + gap) / (track + gap)));
}

/** Pure window computation, exported for tests. */
export function computeGridWindow(
  { itemCount, columns, rowHeight, scrollTop, viewportHeight }: {
    itemCount: number;
    columns: number;
    rowHeight: number;
    scrollTop: number;
    viewportHeight: number;
  },
  overscan = OVERSCAN_ROWS,
): GridWindow {
  const rows = Math.ceil(itemCount / columns);
  if (rows === 0) return { start: 0, end: 0, columns, rowsAbove: 0, rowsBelow: 0 };
  const top = Math.max(0, scrollTop - GRID_PADDING_TOP);
  const firstVisible = Math.min(rows - 1, Math.floor(top / rowHeight));
  const lastVisible = Math.min(rows - 1, Math.max(firstVisible, Math.ceil((top + viewportHeight) / rowHeight) - 1));
  const startRow = Math.max(0, firstVisible - overscan);
  const endRow = Math.min(rows, lastVisible + 1 + overscan);
  return {
    start: startRow * columns,
    end: Math.min(itemCount, endRow * columns),
    columns,
    rowsAbove: startRow,
    rowsBelow: rows - endRow,
  };
}

function sameWindow(a: GridWindow, b: GridWindow): boolean {
  return (
    a.start === b.start &&
    a.end === b.end &&
    a.columns === b.columns &&
    a.rowsAbove === b.rowsAbove &&
    a.rowsBelow === b.rowsBelow
  );
}

/**
 * Windowed rendering for the file grid: only the rows near the viewport
 * are mounted, with spacer cells spanning the rest so scroll height and
 * position behave exactly as if every card were present. Card and row
 * sizes are fixed per zoom level (`cardHeight` excludes the row gap), so no
 * measurement of cards is needed.
 */
export function useVirtualGrid(
  gridRef: RefObject<HTMLDivElement | null>,
  itemCount: number,
  cardWidth: number,
  cardHeight: number,
): GridWindow & { ensureIndexVisible(index: number): void } {
  const [window, setWindow] = useState<GridWindow>({ start: 0, end: 0, columns: 1, rowsAbove: 0, rowsBelow: 0 });
  const windowRef = useRef(window);
  const metrics = useRef({ columns: 1, rowHeight: 1 });

  const recompute = useCallback(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const columns = gridColumnsFor(grid.clientWidth - GRID_PADDING_X, cardWidth);
    const rowHeight = cardHeight + GRID_GAP;
    metrics.current = { columns, rowHeight };
    const next = computeGridWindow({
      itemCount,
      columns,
      rowHeight,
      scrollTop: grid.scrollTop,
      viewportHeight: grid.clientHeight,
    });
    if (sameWindow(windowRef.current, next)) return;
    windowRef.current = next;
    setWindow(next);
  }, [gridRef, itemCount, cardWidth, cardHeight]);

  // Layout effect: the first paint after a listing or zoom change must
  // already be windowed, or a 10k-card folder mounts everything once.
  useLayoutEffect(recompute, [recompute]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    grid.addEventListener("scroll", recompute, { passive: true });
    const observer = new ResizeObserver(recompute);
    observer.observe(grid);
    return () => {
      grid.removeEventListener("scroll", recompute);
      observer.disconnect();
    };
  }, [gridRef, recompute]);

  // Equivalent of scrollIntoView({ block: "nearest" }) for a card that may
  // not be mounted yet: scroll the grid so the item's row is in view, then
  // recompute synchronously so the card exists by the time React commits.
  const ensureIndexVisible = useCallback(
    (index: number) => {
      const grid = gridRef.current;
      if (!grid || index < 0) return;
      const { columns, rowHeight } = metrics.current;
      const rowTop = GRID_PADDING_TOP + Math.floor(index / columns) * rowHeight;
      const rowBottom = rowTop + rowHeight - GRID_GAP;
      if (rowTop < grid.scrollTop) grid.scrollTop = rowTop - GRID_PADDING_TOP;
      else if (rowBottom > grid.scrollTop + grid.clientHeight) grid.scrollTop = rowBottom - grid.clientHeight + GRID_PADDING_TOP;
      recompute();
    },
    [gridRef, recompute],
  );

  return { ...window, ensureIndexVisible };
}
