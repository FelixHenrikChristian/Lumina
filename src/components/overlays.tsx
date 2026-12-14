import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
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
import { Menu as UiMenu } from "@ui-sdk/react/menu";
import { GlassButton } from "./liquid-glass";
import {
  GlassDialog as KitGlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from "./liquid-glass/glass-dialog";
import {
  GlassMenuContent,
  GlassMenuItem,
  GlassMenuSeparator,
} from "./liquid-glass/glass-menu";
import { CloseIcon } from "./icons";
import { LiquidGlassButton } from "./LiquidGlassButton";
import {
  GlassPopupAnchor,
  GlassPopupContext,
  useGlassPopup,
} from "./liquid-glass/glass-popup";
import { dialogGlassOptics } from "./glassOptics";
import { useLumina, useT } from "../state/store";

// ---------------------------------------------------------------------------
// Context menu: one open surface at a time, powered by @ui-sdk/react/menu +
// official GlassMenu WebGL2 `opening: 'grow'` motion anchored at the cursor.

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
  id: number;
  x: number;
  y: number;
  entries: MenuEntry[];
  open: boolean;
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

const CONTEXT_ANCHOR_SIZE = 10;

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const nextIdRef = useRef(0);

  const closeMenu = useCallback(() => {
    setMenu((current) => (current ? { ...current, open: false } : null));
  }, []);
  const openMenu = useCallback((x: number, y: number, entries: MenuEntry[]) => {
    setMenu({ id: ++nextIdRef.current, x, y, entries, open: true });
  }, []);

  // Stable context value: every FileCard consumes it, and a fresh object per
  // render would re-render all mounted cards whenever a menu opens or closes.
  const api = useMemo(() => ({ openMenu, closeMenu }), [openMenu, closeMenu]);

  return (
    <OverlayContext.Provider value={api}>
      {children}
      {menu && (
        <ContextMenuSession
          key={menu.id}
          menu={menu}
          onRequestClose={closeMenu}
          onExited={() => {
            setMenu((current) => (current?.id === menu.id ? null : current));
          }}
        />
      )}
    </OverlayContext.Provider>
  );
}

function ContextMenuSession({
  menu,
  onRequestClose,
  onExited,
}: {
  menu: OpenMenu;
  onRequestClose(): void;
  onExited(): void;
}) {
  const tempo = useLumina((s) => s.settings.glass.tempo);
  const popup = useGlassPopup({ opening: "grow", tempo });
  const anchorPoint = useMemo(() => ({ x: menu.x, y: menu.y }), [menu.x, menu.y]);

  const anchorLeft = Math.max(
    2,
    Math.min(menu.x - CONTEXT_ANCHOR_SIZE / 2, window.innerWidth - CONTEXT_ANCHOR_SIZE - 2),
  );
  const anchorTop = Math.max(
    2,
    Math.min(menu.y - CONTEXT_ANCHOR_SIZE / 2, window.innerHeight - CONTEXT_ANCHOR_SIZE - 2),
  );

  useEffect(() => {
    if (!menu.open) return;
    window.addEventListener("resize", onRequestClose);
    window.addEventListener("wheel", onRequestClose, true);
    return () => {
      window.removeEventListener("resize", onRequestClose);
      window.removeEventListener("wheel", onRequestClose, true);
    };
  }, [menu.open, onRequestClose]);

  useEffect(() => {
    if (menu.open) return;
    // Safety fallback in case exit animation completion is skipped (e.g. hidden tab).
    const timer = window.setTimeout(onExited, 900);
    return () => window.clearTimeout(timer);
  }, [menu.open, onExited]);

  return createPortal(
    <UiMenu
      open={menu.open}
      modal={false}
      onOpenChange={(next) => {
        if (!next) onRequestClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onExited();
      }}
    >
      <GlassPopupContext.Provider value={popup}>
        <div
          data-glass-host=""
          aria-hidden="true"
          className="lg-context-anchor"
          style={{ left: anchorLeft, top: anchorTop }}
        >
          <GlassPopupAnchor popup={popup} />
        </div>
        <GlassMenuContent
          anchor={anchorPoint}
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          finalFocus="none"
          className="text-[13px]"
        >
          {menu.entries.map((entry) => (
            <Fragment key={entry.key}>
              {entry.separatorAbove && <GlassMenuSeparator />}
              <GlassMenuItem
                disabled={entry.disabled}
                destructive={entry.danger}
                className="!h-9 !text-[13px]"
                onSelect={() => {
                  entry.onSelect();
                }}
              >
                {entry.icon}
                <span>{entry.label}</span>
              </GlassMenuItem>
            </Fragment>
          ))}
        </GlassMenuContent>
      </GlassPopupContext.Provider>
    </UiMenu>,
    document.body,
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
