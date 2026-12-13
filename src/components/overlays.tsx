import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { GlassCard } from "./liquid-glass";
import {
  GlassDialog as KitGlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from "./liquid-glass/glass-dialog";
import { SURFACE_CARD } from "./liquid-glass/glass-popup";
import { cardGlassOptics } from "./glassOptics";
import { useLumina } from "../state/store";

// ---------------------------------------------------------------------------
// Context menu: one open surface at a time, closed on outside pointer-down,
// Escape, scroll, or resize. Rendered on official SURFACE_CARD WebGL2 glass
// with Apple spring entrance motion and per-item press lighting.

export interface MenuEntry {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  separatorAbove?: boolean;
  onSelect(): void;
}

interface OpenMenu {
  x: number;
  y: number;
  entries: MenuEntry[];
}

interface OverlayApi {
  openMenu(x: number, y: number, entries: MenuEntry[]): void;
  closeMenu(): void;
}

const OverlayContext = createContext<OverlayApi | null>(null);

export function useOverlay(): OverlayApi {
  const api = useContext(OverlayContext);
  if (!api) throw new Error("useOverlay must be used inside <OverlayProvider>");
  return api;
}

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = useCallback((x: number, y: number, entries: MenuEntry[]) => {
    setMenu({ x, y, entries });
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("wheel", closeMenu, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("wheel", closeMenu, true);
    };
  }, [menu, closeMenu]);

  // Stable context value: every FileCard consumes it, and a fresh object per
  // render would re-render all mounted cards whenever a menu opens or closes.
  const api = useMemo(() => ({ openMenu, closeMenu }), [openMenu, closeMenu]);

  return (
    <OverlayContext.Provider value={api}>
      {children}
      {menu &&
        createPortal(
          <ContextMenuSurface ref={menuRef} menu={menu} onClose={closeMenu} />,
          document.body,
        )}
    </OverlayContext.Provider>
  );
}

function ContextMenuSurface({
  ref,
  menu,
  onClose,
}: {
  ref: React.RefObject<HTMLDivElement | null>;
  menu: OpenMenu;
  onClose(): void;
}) {
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { innerWidth, innerHeight } = window;
    const rect = el.getBoundingClientRect();
    setPos({
      x: Math.max(8, Math.min(menu.x, innerWidth - rect.width - 8)),
      y: Math.max(8, Math.min(menu.y, innerHeight - rect.height - 8)),
    });
  }, [menu, ref]);

  return (
    <div
      ref={ref}
      className="lg-menu-shell"
      role="menu"
      style={{ left: pos.x, top: pos.y }}
    >
      <GlassCard
        {...SURFACE_CARD}
        className="lg-menu-card"
      >
        <div className="lg-menu-body">
          {menu.entries.map((entry) => (
            <div key={entry.key} className="lg-menu-item-wrap">
              {entry.separatorAbove && <div className="lg-menu-separator" />}
              <button
                type="button"
                role="menuitem"
                data-glass-pick=""
                className={`lg-menu-item${entry.danger ? " is-danger" : ""}`}
                disabled={entry.disabled}
                onClick={() => {
                  onClose();
                  entry.onSelect();
                }}
              >
                {entry.icon && <span className="lg-menu-icon">{entry.icon}</span>}
                <span>{entry.label}</span>
              </button>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modal dialog powered by official bilalgursen/liquid-glass GlassDialog
// (Apple spring entrance/exit motion, dim backdrop, Escape / Cmd+. handling).

export function GlassDialog({
  title,
  onDismiss,
  children,
  width = 420,
}: {
  title: string;
  onDismiss(): void;
  children: ReactNode;
  width?: number;
}) {
  const glass = useLumina((s) => s.settings.glass);

  return (
    <KitGlassDialog
      open
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
    >
      <GlassDialogContent
        dim={0.28}
        tint={glass.tint}
        blur={glass.blur}
        optics={cardGlassOptics(glass)}
        className="lg-dialog-pane"
        style={{
          width: `min(${width}px, calc(100vw - 2rem))`,
          borderRadius: `${Math.max(glass.cornerRadius, 24)}px`,
        }}
      >
        <GlassDialogTitle className="lg-dialog-title">{title}</GlassDialogTitle>
        <div className="lg-dialog-body">{children}</div>
      </GlassDialogContent>
    </KitGlassDialog>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm(): void;
  onCancel(): void;
}) {
  const glass = useLumina((s) => s.settings.glass);

  return (
    <KitGlassDialog
      alert
      open
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <GlassDialogContent
        dim={0.32}
        tint={glass.tint}
        blur={glass.blur}
        optics={cardGlassOptics(glass)}
        style={{ borderRadius: `${Math.max(glass.cornerRadius, 28)}px` }}
      >
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription>{message}</GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose variant="quiet" onClick={onCancel}>
            {cancelLabel}
          </GlassDialogClose>
          <GlassDialogClose
            variant={danger ? "destructive" : "solid"}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </KitGlassDialog>
  );
}
