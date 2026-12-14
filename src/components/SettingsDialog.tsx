import { useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { useLumina, useT } from "../state/store";
import {
  LANGUAGE_CHINESE,
  LANGUAGE_ENGLISH,
  LANGUAGE_SYSTEM,
} from "../core/localization";
import type { ExternalDropDefault, GlassConfig, GlassTempo } from "../core/models";
import { DEFAULT_GLASS_CONFIG, EXTERNAL_DROP_DEFAULTS } from "../core/models";
import { isElectron, nativeApi, type AppUpdateState } from "../fs/electronApi";
import { GlassDialog } from "./overlays";
import {
  BackIcon,
  FolderIcon,
  ForwardIcon,
  InfoIcon,
  RefreshIcon,
  SettingsIcon,
  TagIcon,
} from "./icons";
import { LiquidGlassButton } from "./LiquidGlassButton";
import { GLASS_TAB_HIGHLIGHT, panelGlassOptics } from "./glassOptics";
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassCard,
  GlassTabs,
} from "@/components/liquid-glass";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";
import { sweepPage } from "@/components/liquid-glass/glass-sweep";

type SettingsCategory = "appearance" | "behavior" | "glass" | "about";

const CATEGORIES: { key: SettingsCategory; labelKey: string; Icon: typeof FolderIcon }[] = [
  { key: "appearance", labelKey: "SettingsAppearance", Icon: FolderIcon },
  { key: "behavior", labelKey: "SettingsBehavior", Icon: TagIcon },
  { key: "glass", labelKey: "SettingsGlass", Icon: SettingsIcon },
  { key: "about", labelKey: "SettingsAbout", Icon: InfoIcon },
];

export function SettingsDialog({
  onDismiss,
  updateState,
}: {
  onDismiss(): void;
  updateState: AppUpdateState | null;
}) {
  const t = useT();
  const [category, setCategory] = useState<SettingsCategory>("appearance");

  return (
    <GlassDialog title={t("Settings")} onDismiss={onDismiss} width={780}>
      <div className="settings-layout">
        <div className="settings-nav">
          <GlassTabs
            aria-label={t("Settings")}
            orientation="vertical"
            size="md"
            className="settings-glass-nav"
            highlightClassName={GLASS_TAB_HIGHLIGHT}
            value={category}
            onValueChange={setCategory}
            options={CATEGORIES.map(({ key, labelKey, Icon }) => ({
              value: key,
              label: t(labelKey),
              icon: <Icon size={14} />,
            }))}
          />
        </div>
        <div className="settings-pane">
          {category === "appearance" && <AppearancePane />}
          {category === "behavior" && <BehaviorPane />}
          {category === "glass" && <GlassPane />}
          {category === "about" && <AboutPane updateState={updateState} />}
        </div>
      </div>
      <div className="lg-dialog-actions">
        <LiquidGlassButton variant="primary" onClick={onDismiss}>
          {t("Close")}
        </LiquidGlassButton>
      </div>
    </GlassDialog>
  );
}

function AppearancePane() {
  const t = useT();
  const settings = useLumina((s) => s.settings);
  const updateSettings = useLumina((s) => s.updateSettings);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const canChooseWallpaper =
    isElectron() && typeof window.luminaNative?.chooseWallpaper === "function";

  const applyWallpaperWithSweep = (nextWallpaper: typeof settings.customWallpaper) => {
    const apply = () => flushSync(() => updateSettings({ customWallpaper: nextWallpaper }));
    const swept = sweepPage({
      at: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      from: "center",
      colors: ["#38bdf8", "#3b82f6", "#6366f1", "#a855f7"],
      work: Promise.resolve(),
      change: apply,
    });
    if (!swept) apply();
  };

  const chooseWallpaper = async () => {
    if (!canChooseWallpaper) return;
    setWallpaperError(null);
    try {
      const wallpaper = await nativeApi().chooseWallpaper();
      if (wallpaper) applyWallpaperWithSweep(wallpaper);
    } catch (error) {
      setWallpaperError(t("WallpaperChooseFailed", message(error)));
    }
  };

  return (
    <div className="settings-dialog-body">
      <section className="settings-section settings-card">
        <div className="settings-select-wrap">
          <GlassSelect
            label={t("Language")}
            value={settings.language}
            tempo={settings.glass.tempo}
            onValueChange={(next) => {
              if (next) updateSettings({ language: next });
            }}
            options={[
              { value: LANGUAGE_SYSTEM, label: t("LanguageSystem") },
              { value: LANGUAGE_ENGLISH, label: t("LanguageEnglish") },
              { value: LANGUAGE_CHINESE, label: t("LanguageChinese") },
            ]}
            className="!w-full max-w-[300px]"
          />
        </div>
      </section>

      <section className="settings-section settings-card">
        <h3>{t("Background")}</h3>
        <div className="settings-row wallpaper-row">
          <span>{t("BackgroundImage")}</span>
          <span className="settings-row-value">
            {settings.customWallpaper?.name ?? t("BackgroundDefault")}
          </span>
        </div>
        <div className="settings-action-row">
          <LiquidGlassButton
            disabled={!canChooseWallpaper}
            onClick={() => void chooseWallpaper()}
          >
            {t("ChooseBackgroundImage")}
          </LiquidGlassButton>
          <LiquidGlassButton
            disabled={!settings.customWallpaper}
            onClick={() => {
              setWallpaperError(null);
              applyWallpaperWithSweep(null);
            }}
          >
            {t("RestoreDefaultBackground")}
          </LiquidGlassButton>
        </div>
        {!canChooseWallpaper && (
          <p className="settings-note">{t("DesktopWallpaperOnly")}</p>
        )}
        {wallpaperError && <p className="settings-error">{wallpaperError}</p>}
      </section>
    </div>
  );
}

function AboutPane({ updateState }: { updateState: AppUpdateState | null }) {
  const t = useT();
  const [actionError, setActionError] = useState<string | null>(null);
  const busy = updateState !== null
    && ["checking", "downloading", "installing"].includes(updateState.status);
  const canCheck = updateState !== null && updateState.mode !== "development";
  const stateError = updateState?.status === "error" ? updateState.error : null;

  const run = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(t("UpdateActionFailed", message(error)));
    }
  };

  return (
    <div className="settings-dialog-body">
      <section className="settings-section settings-card">
        <h3>{t("AboutApplication")}</h3>
        <div className="settings-row is-static">
          <span>{t("CurrentVersion")}</span>
          <span className="settings-row-value">{updateState?.currentVersion ?? "—"}</span>
        </div>
        <div className="settings-row is-static">
          <span>{t("Distribution")}</span>
          <span className="settings-row-value">
            {updateState === null
              ? "—"
              : t(distributionLabel(updateState.mode))}
          </span>
        </div>
      </section>

      <section className="settings-section settings-card">
        <h3>{t("Updates")}</h3>
        <div className="update-status-card" role="status" aria-live="polite">
          {updateState === null ? t("UpdateDesktopOnly") : updateStatusText(updateState, t)}
        </div>
        {updateState?.status === "downloading" && (
          <progress
            className="update-progress"
            max={100}
            value={updateState.progressPercent ?? 0}
            aria-label={t("UpdateDownloadingStatus", updateState.availableVersion ?? "", Math.round(updateState.progressPercent ?? 0))}
          />
        )}
        <div className="settings-action-row update-actions">
          {canCheck && (
            <LiquidGlassButton
              disabled={busy || updateState.status === "downloaded"}
              onClick={() => void run(() => nativeApi().checkForUpdates())}
            >
              <RefreshIcon size={12} />
              {t("CheckForUpdates")}
            </LiquidGlassButton>
          )}
          {updateState?.status === "available" && updateState.mode === "installed" && (
            <LiquidGlassButton
              variant="primary"
              onClick={() => void run(() => nativeApi().downloadUpdate())}
            >
              {t("DownloadUpdate")}
            </LiquidGlassButton>
          )}
          {updateState?.status === "downloaded" && updateState.mode === "installed" && (
            <LiquidGlassButton
              variant="primary"
              onClick={() => void run(() => nativeApi().installUpdate())}
            >
              {t("RestartAndInstall")}
            </LiquidGlassButton>
          )}
          {(updateState === null
            || updateState.mode !== "installed"
            || updateState.status === "error") && isElectron() && (
            <LiquidGlassButton onClick={() => void run(() => nativeApi().openUpdatePage())}>
              {t("OpenReleasePage")}
            </LiquidGlassButton>
          )}
        </div>
        {updateState?.mode === "portable" && (
          <p className="settings-note">{t("UpdatePortableNote")}</p>
        )}
        {updateState?.mode === "development" && (
          <p className="settings-note">{t("UpdateDevelopmentStatus")}</p>
        )}
        {(stateError || actionError) && (
          <p className="settings-error">{actionError ?? stateError}</p>
        )}
      </section>
    </div>
  );
}

function distributionLabel(mode: AppUpdateState["mode"]): string {
  if (mode === "installed") return "DistributionInstalled";
  if (mode === "portable") return "DistributionPortable";
  return "DistributionDevelopment";
}

function updateStatusText(
  state: AppUpdateState,
  t: ReturnType<typeof useT>,
): string {
  switch (state.status) {
    case "disabled":
      return t("UpdateDevelopmentStatus");
    case "idle":
      return t("UpdateReadyStatus");
    case "checking":
      return t("UpdateCheckingStatus");
    case "available":
      return t("UpdateAvailableStatus", state.availableVersion ?? "");
    case "up-to-date":
      return t("UpdateUpToDateStatus");
    case "downloading":
      return t(
        "UpdateDownloadingStatus",
        state.availableVersion ?? "",
        Math.round(state.progressPercent ?? 0),
      );
    case "downloaded":
      return t("UpdateDownloadedStatus", state.availableVersion ?? "");
    case "installing":
      return t("UpdateInstallingStatus");
    case "error":
      return t("UpdateErrorStatus");
  }
}

function BehaviorPane() {
  const t = useT();
  const settings = useLumina((s) => s.settings);
  const updateSettings = useLumina((s) => s.updateSettings);
  return (
    <div className="settings-dialog-body">
      <section className="settings-section settings-card flex flex-col gap-1">
        <div className="settings-row is-static">
          <span>{t("HideFileExtension")}</span>
          <Switch
            label=""
            theme="dark"
            color="#0091ff"
            size="sm"
            checked={settings.hideFileExtension}
            onChange={(hideFileExtension) => updateSettings({ hideFileExtension })}
          />
        </div>
        <div className="settings-row is-static">
          <span>{t("ShowParentFolder")}</span>
          <Switch
            label=""
            theme="dark"
            color="#0091ff"
            size="sm"
            checked={settings.showParentFolderInRecursiveSearch}
            onChange={(showParentFolderInRecursiveSearch) =>
              updateSettings({ showParentFolderInRecursiveSearch })
            }
          />
        </div>
      </section>
      <section className="settings-section settings-card">
        <div className="settings-select-wrap">
          <GlassSelect
            label={t("ExternalDropDefault")}
            value={settings.externalDropDefault}
            tempo={settings.glass.tempo}
            onValueChange={(next) => {
              if (next) updateSettings({ externalDropDefault: next as ExternalDropDefault });
            }}
            options={EXTERNAL_DROP_DEFAULTS.map((value) => ({
              value,
              label: t(EXTERNAL_DROP_LABELS[value]),
            }))}
            className="!w-full max-w-[300px]"
          />
        </div>
        <p className="settings-note">{t("ExternalDropModifiersNote")}</p>
      </section>
    </div>
  );
}

const EXTERNAL_DROP_LABELS: Record<ExternalDropDefault, string> = {
  copy: "ExternalDropCopy",
  move: "ExternalDropMove",
  system: "ExternalDropSystem",
};

const GLASS_TEMPO_OPTIONS: { value: GlassTempo; labelKey: string }[] = [
  { value: "default", labelKey: "GlassTempoDefault" },
  { value: "quick", labelKey: "GlassTempoQuick" },
];

function GlassPane() {
  const t = useT();
  const glass = useLumina((s) => s.settings.glass);
  const customWallpaper = useLumina((s) => s.settings.customWallpaper);
  const updateSettings = useLumina((s) => s.updateSettings);
  const [demoTab, setDemoTab] = useState<"locations" | "tags">("locations");
  const [demoToggle, setDemoToggle] = useState(true);

  const update = (patch: Partial<GlassConfig>) =>
    updateSettings({ glass: { ...glass, ...patch } });

  const previewWallpaperStyle = customWallpaper
    ? ({
        "--lumina-wallpaper-image": `url(${JSON.stringify(customWallpaper.url)})`,
      } as CSSProperties)
    : undefined;

  return (
    <div className="glass-pane">
      <div
        className={`glass-preview${customWallpaper ? " has-custom-wallpaper" : ""}`}
        style={previewWallpaperStyle}
      >
        <div className="glass-preview-stage">
          <GlassCard
            className="glass-preview-card"
            tint={glass.tint}
            blur={glass.blur}
            optics={panelGlassOptics(glass)}
            style={{ borderRadius: `${glass.cornerRadius}px` }}
          >
            <div className="glass-preview-card-inner">
              <div className="glass-preview-card-head">
                <div className="glass-preview-title">
                  <span className="sidebar-brand-mark" />
                  <span>{t("AppTitle")}</span>
                </div>
                <Switch
                  label=""
                  theme="dark"
                  color="#0091ff"
                  size="sm"
                  checked={demoToggle}
                  onChange={setDemoToggle}
                />
              </div>
              <GlassTabs
                aria-label={t("GlassPreview")}
                size="sm"
                className="sidebar-glass-tabs !mb-0"
                highlightClassName={GLASS_TAB_HIGHLIGHT}
                value={demoTab}
                onValueChange={setDemoTab}
                options={[
                  { value: "locations", label: t("Locations"), icon: <FolderIcon size={13} /> },
                  { value: "tags", label: t("Tags"), icon: <TagIcon size={13} /> },
                ]}
              />
            </div>
          </GlassCard>

          <div className="glass-preview-actions">
            <GlassButtonGroup
              aria-label={t("GlassPreview")}
              size="sm"
              material="clear"
              tempo={glass.tempo}
            >
              <GlassButtonGroupItem className="toolbar-glass-item" aria-label={t("Back")}>
                <BackIcon size={14} />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem className="toolbar-glass-item" aria-label={t("Forward")}>
                <ForwardIcon size={14} />
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem className="toolbar-glass-item" aria-label={t("Refresh")}>
                <RefreshIcon size={13} />
              </GlassButtonGroupItem>
            </GlassButtonGroup>

            <GlassButton
              size="sm"
              pull={glass.pull}
              tempo={glass.tempo}
            >
              {t("GlassPreview")}
            </GlassButton>
            <GlassButton
              size="sm"
              material="tinted"
              pull={glass.pull}
              tempo={glass.tempo}
              className="bg-[#0091ff] text-white"
            >
              {t("Save")}
            </GlassButton>
          </div>
        </div>
      </div>
      <p className="settings-note">{t("GlassPreviewHint")}</p>

      <section className="settings-section settings-card glass-controls">
        <div className="glass-slider-row" title={t("GlassTintHint")}>
          <RangeSlider
            label={t("GlassTint")}
            theme="dark"
            color="#0091ff"
            size="sm"
            min={0}
            max={100}
            step={2}
            value={Math.round(glass.tint * 100)}
            onChange={(v) => update({ tint: Math.round(v) / 100 })}
          />
        </div>
        <div className="glass-slider-row" title={t("GlassBlurHint")}>
          <RangeSlider
            label={t("GlassBlur")}
            theme="dark"
            color="#0091ff"
            size="sm"
            min={0}
            max={24}
            step={1}
            value={Math.round(glass.blur)}
            onChange={(blur) => update({ blur })}
          />
        </div>
        <div className="glass-slider-row" title={t("GlassRefractionHint")}>
          <RangeSlider
            label={t("GlassRefraction")}
            theme="dark"
            color="#0091ff"
            size="sm"
            min={0}
            max={200}
            step={5}
            value={Math.round(glass.refraction * 100)}
            onChange={(v) => update({ refraction: Math.round(v) / 100 })}
          />
        </div>
        <div className="glass-slider-row" title={t("GlassSaturationHint")}>
          <RangeSlider
            label={t("GlassSaturation")}
            theme="dark"
            color="#0091ff"
            size="sm"
            min={80}
            max={220}
            step={5}
            value={Math.round(glass.saturation * 100)}
            onChange={(v) => update({ saturation: Math.round(v) / 100 })}
          />
        </div>
        <div className="glass-slider-row" title={t("GlassDispersionHint")}>
          <RangeSlider
            label={t("GlassDispersion")}
            theme="dark"
            color="#0091ff"
            size="sm"
            min={0}
            max={100}
            step={2}
            value={Math.round(glass.dispersion * 100)}
            onChange={(v) => update({ dispersion: Math.round(v) / 100 })}
          />
        </div>
        <div className="glass-slider-row" title={t("GlassCornerRadiusHint")}>
          <RangeSlider
            label={t("GlassCornerRadius")}
            theme="dark"
            color="#0091ff"
            size="sm"
            min={12}
            max={36}
            step={1}
            value={Math.round(glass.cornerRadius)}
            onChange={(cornerRadius) => update({ cornerRadius })}
          />
        </div>

        <div className="settings-row is-static" title={t("GlassTempoHint")}>
          <span>{t("GlassTempo")}</span>
          <GlassTabs
            aria-label={t("GlassTempo")}
            size="sm"
            highlightClassName={GLASS_TAB_HIGHLIGHT}
            value={glass.tempo}
            onValueChange={(tempo) => update({ tempo })}
            options={GLASS_TEMPO_OPTIONS.map(({ value, labelKey }) => ({
              value,
              label: t(labelKey),
            }))}
          />
        </div>

        <div className="settings-row is-static" title={t("GlassPullHint")}>
          <span>{t("GlassPull")}</span>
          <Switch
            label=""
            theme="dark"
            color="#0091ff"
            size="sm"
            checked={glass.pull}
            onChange={(pull) => update({ pull })}
          />
        </div>

        <div className="glass-reset-row">
          <LiquidGlassButton
            size="compact"
            onClick={() => update(DEFAULT_GLASS_CONFIG)}
          >
            <RefreshIcon size={12} />
            {t("ResetDefaults")}
          </LiquidGlassButton>
        </div>
      </section>
    </div>
  );
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
