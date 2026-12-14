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
import {
  Dialog as UiDialog,
  DialogBackdrop as UiDialogBackdrop,
  DialogContent as UiDialogContent,
  DialogTitle as UiDialogTitle,
} from "@ui-sdk/react/dialog";
import { GlassButton, GlassCard } from "./liquid-glass";
import {
  GlassDialog as KitGlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from "./liquid-glass/glass-dialog";
import { CloseIcon } from "./icons";
import { LiquidGlassButton } from "./LiquidGlassButton";
import { SURFACE_CARD } from "./liquid-glass/glass-popup";
import { dialogGlassOptics } from "./glassOptics";
import { useLumina, useT } from "../state/store";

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

export { GlassDialogFooter };

export function GlassDialog({
  title,
  onDismiss,
  children,
  footer,
  width = 420,
  scrollable = true,
  showCloseButton = false,
  surface = "glass",
}: {
  title: string;
  onDismiss(): void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  scrollable?: boolean;
  showCloseButton?: boolean;
  surface?: "glass" | "sheet";
}) {
  const t = useT();
  const glass = useLumina((s) => s.settings.glass);

  const closeButton = showCloseButton ? (
    <GlassButton
      size="sm"
      pull={glass.pull}
      tempo={glass.tempo}
      className="lg-dialog-close !h-8 !w-8 !px-0"
      aria-label={t("Close")}
      title={t("Close")}
      onClick={onDismiss}
    >
      <CloseIcon size={14} />
    </GlassButton>
  ) : null;

  if (surface === "sheet") {
    const sheetRadius = `${Math.min(28, Math.max(16, glass.cornerRadius))}px`;
    return (
      <UiDialog
        open
        modal
        onOpenChange={(next) => {
          if (!next) onDismiss();
        }}
      >
        <UiDialogBackdrop
          data-glass-skip=""
          className="fixed inset-0 m-0 size-auto border-0 bg-black/50 p-0 transition-opacity duration-200 ease-out data-[ending-style]:opacity-0 data-[ending-style]:duration-150 data-[starting-style]:opacity-0"
        />
        <UiDialogContent
          onKeyDown={(event) => {
            if (event.metaKey && event.key === ".") {
              event.preventDefault();
              onDismiss();
            }
          }}
          className="lg-sheet-pane fixed inset-0 m-auto flex h-fit max-h-[calc(100dvh-2rem)] flex-col outline-none [transition:opacity_.2s_ease-out,scale_.5s_linear(0,0.094,0.303,0.54,0.752,0.914,1.02,1.076,1.094,1.089,1.07,1.048,1.027,1.011,1,0.993,0.991,0.991,0.993,0.995,1)] data-[starting-style]:scale-[0.94] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[ending-style]:[transition:opacity_.15s_cubic-bezier(0.23,1,0.32,1),scale_.15s_cubic-bezier(0.23,1,0.32,1)] motion-reduce:scale-100!"
          style={{
            width: `min(${width}px, calc(100vw - 2rem))`,
            borderRadius: sheetRadius,
          }}
        >
          <div className="lg-dialog-header">
            <UiDialogTitle className="lg-dialog-title">{title}</UiDialogTitle>
            {closeButton}
          </div>
          <div className={scrollable ? "lg-dialog-body" : "lg-dialog-body is-static"}>
            {children}
          </div>
          {footer}
        </UiDialogContent>
      </UiDialog>
    );
  }

  const dialogRadius = `${Math.min(38, Math.max(18, glass.cornerRadius + 6))}px`;

  return (
    <KitGlassDialog
      open
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
    >
      <GlassDialogContent
        tint={Math.max(0.48, glass.tint)}
        blur={Math.max(6, glass.blur)}
        optics={dialogGlassOptics(glass)}
        className="lg-dialog-pane"
        style={{
          width: `min(${width}px, calc(100vw - 2rem))`,
          borderRadius: dialogRadius,
        }}
      >
        <div className="lg-dialog-header">
          <GlassDialogTitle className="lg-dialog-title">{title}</GlassDialogTitle>
          {closeButton}
        </div>
        <div className={scrollable ? "lg-dialog-body" : "lg-dialog-body is-static"}>
          {children}
        </div>
        {footer}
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
  const dialogRadius = `${Math.min(38, Math.max(18, glass.cornerRadius + 6))}px`;

  return (
    <KitGlassDialog
      alert
      open
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <GlassDialogContent
        tint={Math.max(0.48, glass.tint)}
        blur={Math.max(6, glass.blur)}
        optics={dialogGlassOptics(glass)}
        className="lg-dialog-pane lg-alert-pane"
        style={{ borderRadius: dialogRadius }}
      >
        <GlassDialogTitle className="lg-dialog-title">{title}</GlassDialogTitle>
        <GlassDialogDescription className="lg-alert-description">{message}</GlassDialogDescription>
        <GlassDialogFooter>
          <LiquidGlassButton onClick={onCancel}>
            {cancelLabel}
          </LiquidGlassButton>
          <LiquidGlassButton
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </LiquidGlassButton>
        </GlassDialogFooter>
      </GlassDialogContent>
    </KitGlassDialog>
  );
}
