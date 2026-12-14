import { useEffect, useState, type CSSProperties } from "react";
import { useLumina, useT } from "./state/store";
import { OverlayProvider } from "./components/overlays";
import { LocationSidebar } from "./components/LocationSidebar";
import { TagSidebar } from "./components/TagSidebar";
import { SettingsDialog } from "./components/SettingsDialog";
import { FileExplorer } from "./components/FileExplorer";
import { GlassButton, GlassTabs, setGlassTempo } from "./components/liquid-glass";
import { GlassToaster } from "./components/liquid-glass/glass-toast";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderIcon,
  SettingsIcon,
  TagIcon,
} from "./components/icons";
import type { SidebarView } from "./core/models";
import { isElectron, nativeApi, type AppUpdateState } from "./fs/electronApi";

const SIDEBAR_TABS: { view: SidebarView; labelKey: string; Icon: typeof FolderIcon }[] = [
  { view: "locations", labelKey: "Locations", Icon: FolderIcon },
  { view: "tags", labelKey: "Tags", Icon: TagIcon },
];

export default function App() {
  const t = useT();
  const sidebarView = useLumina((s) => s.settings.sidebarView);
  const sidebarCollapsed = useLumina((s) => s.settings.sidebarCollapsed);
  const glass = useLumina((s) => s.settings.glass);
  const customWallpaper = useLumina((s) => s.settings.customWallpaper);

  useEffect(() => {
    setGlassTempo(glass.tempo);
  }, [glass.tempo]);

  // Trigger the WebGL2 glass engine to re-snapshot the backdrop whenever the
  // custom wallpaper changes (and after the new image finishes loading).
  useEffect(() => {
    window.dispatchEvent(new Event("resize"));
    if (!customWallpaper?.url) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => window.dispatchEvent(new Event("resize"));
    img.src = customWallpaper.url;
  }, [customWallpaper?.url]);
  const setSidebarView = useLumina((s) => s.setSidebarView);
  const toggleSidebar = useLumina((s) => s.toggleSidebar);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [appUpdate, setAppUpdate] = useState<AppUpdateState | null>(null);
  const wallpaperStyle = customWallpaper
    ? ({
        "--lumina-wallpaper-image": `url(${JSON.stringify(customWallpaper.url)})`,
      } as CSSProperties)
    : undefined;

  // Restore the last session's location. FSA locations may still need a
  // permission grant; the explorer surfaces that as an error until the
  // location is clicked (a user gesture).
  useEffect(() => {
    const { selectedLocationId, selectLocation } = useLumina.getState();
    if (selectedLocationId) void selectLocation(selectedLocationId);
  }, []);

  useEffect(() => {
    if (!isElectron()) return;
    const api = nativeApi();
    let active = true;
    const unsubscribe = api.onUpdateState((state) => {
      if (active) setAppUpdate(state);
    });
    void api.getUpdateState().then((state) => {
      if (active) setAppUpdate(state);
    }).catch(() => undefined);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Chromium navigates to any file dropped where the app didn't claim the
  // drag. The explorer grid marks its drop zones with preventDefault; every
  // other surface must refuse OS drags outright.
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
    };
    const onDrop = (event: DragEvent) => {
      if (!event.defaultPrevented) event.preventDefault();
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // Ctrl+B mirrors the seam handle button.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "b"
      ) {
        event.preventDefault();
        useLumina.getState().toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const sidebarToggleLabel = t(sidebarCollapsed ? "ShowSidebar" : "HideSidebar");
  const updateNeedsAttention = appUpdate !== null
    && ["available", "downloading", "downloaded"].includes(appUpdate.status);
  const settingsLabel = appUpdate?.status === "downloaded"
    ? t("UpdateReadyToInstallTitle", appUpdate.availableVersion ?? "")
    : updateNeedsAttention
      ? t("UpdateAvailableTitle", appUpdate?.availableVersion ?? "")
      : t("Settings");
  const shellStyle = {
    "--lumina-panel-radius": `${glass.cornerRadius}px`,
    "--lumina-panel-tint": (0.14 + glass.tint * 0.46).toFixed(3),
    "--lumina-panel-blur": `${glass.blur}px`,
    "--lumina-panel-saturation": `${Math.round(glass.saturation * 100)}%`,
  } as CSSProperties;

  return (
    <OverlayProvider>
      <div
        className={`lg-wallpaper${customWallpaper ? " has-custom-wallpaper" : ""}`}
        style={wallpaperStyle}
        aria-hidden="true"
      />
      <div
        className={`app-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}`}
        style={shellStyle}
      >
        <div className="app-sidebar-frame">
          <div className="app-panel-shell">
            <aside id="app-sidebar" className="app-sidebar" inert={sidebarCollapsed}>
              <div className="sidebar-brand">
                <img
                  src={`${import.meta.env.BASE_URL}favicon.png`}
                  alt=""
                  className="sidebar-brand-icon"
                />
                <span className="sidebar-brand-title">{t("AppTitle")}</span>
                <GlassButton
                  size="sm"
                  pull={glass.pull}
                  tempo={glass.tempo}
                  className={`settings-button !w-8 !px-0${updateNeedsAttention ? " has-update" : ""}`}
                  title={settingsLabel}
                  aria-label={settingsLabel}
                  aria-haspopup="dialog"
                  onClick={() => setSettingsOpen(true)}
                >
                  <SettingsIcon size={15} />
                </GlassButton>
              </div>
              <GlassTabs
                aria-label={t("AppTitle")}
                size="md"
                className="sidebar-glass-tabs"
                value={sidebarView}
                onValueChange={setSidebarView}
                options={SIDEBAR_TABS.map(({ view, labelKey, Icon }) => ({
                  value: view,
                  label: t(labelKey),
                  icon: <Icon size={14} />,
                }))}
              />
              {sidebarView === "locations" && <LocationSidebar />}
              {sidebarView === "tags" && <TagSidebar />}
            </aside>
          </div>
        </div>
        <button
          type="button"
          className="shell-handle"
          title={`${sidebarToggleLabel} (Ctrl+B)`}
          aria-label={sidebarToggleLabel}
          aria-expanded={!sidebarCollapsed}
          aria-controls="app-sidebar"
          onClick={toggleSidebar}
        >
          <span className="shell-handle-grip">
            {sidebarCollapsed ? <ChevronRightIcon size={13} /> : <ChevronLeftIcon size={13} />}
          </span>
        </button>
        <div className="app-main-frame">
          <div className="app-panel-shell">
            <main className="app-main">
              <FileExplorer />
            </main>
          </div>
        </div>
      </div>
      {settingsOpen && (
        <SettingsDialog
          updateState={appUpdate}
          initialCategory={updateNeedsAttention ? "about" : "appearance"}
          onDismiss={() => setSettingsOpen(false)}
        />
      )}
      <GlassToaster side="bottom" align="end" />
    </OverlayProvider>
  );
}
