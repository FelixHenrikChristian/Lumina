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
import { LiquidGlassButton } from "./LiquidGlassButton";
import {
  AlertCircleIcon,
  BackIcon,
  CheckCircleIcon,
  DownloadIcon,
  FolderIcon,
  ForwardIcon,
  InfoIcon,
  OpenIcon,
  PaletteIcon,
  RefreshIcon,
  SlidersIcon,
  SparklesIcon,
  TagIcon,
} from "./icons";
import { panelGlassOptics } from "./glassOptics";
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

export type SettingsCategory = "appearance" | "general" | "about";

const CATEGORIES: {
  key: SettingsCategory;
  labelKey: string;
  Icon: typeof PaletteIcon;
}[] = [
  { key: "appearance", labelKey: "SettingsAppearance", Icon: PaletteIcon },
  { key: "general", labelKey: "SettingsGeneral", Icon: SlidersIcon },
  { key: "about", labelKey: "SettingsAbout", Icon: InfoIcon },
];

const REPOSITORY_URL = "https://github.com/FelixHenrikChristian/Lumina";
const ISSUES_URL = "https://github.com/FelixHenrikChristian/Lumina/issues";

export function SettingsDialog({
  onDismiss,
  updateState,
  initialCategory = "appearance",
}: {
  onDismiss(): void;
  updateState: AppUpdateState | null;
  initialCategory?: SettingsCategory;
}) {
  const t = useT();
  const [category, setCategory] = useState<SettingsCategory>(initialCategory);
  const updateAttention =
    updateState !== null &&
    ["available", "downloading", "downloaded"].includes(updateState.status);

  return (
    <GlassDialog
      title={t("Settings")}
      onDismiss={onDismiss}
      width={820}
      scrollable={false}
      showCloseButton
      surface="sheet"
    >
      <div className="settings-layout">
        <div className="settings-nav">
          <GlassTabs
            aria-label={t("Settings")}
            orientation="vertical"
            size="md"
            className="settings-glass-nav"
            value={category}
            onValueChange={setCategory}
            options={CATEGORIES.map(({ key, labelKey, Icon }) => ({
              value: key,
              label:
                key === "about" && updateAttention ? (
                  <span className="settings-nav-label">
                    <span>{t(labelKey)}</span>
                    <span className="settings-nav-dot" aria-hidden="true" />
                  </span>
                ) : (
                  t(labelKey)
                ),
              icon: <Icon size={14} />,
            }))}
          />
        </div>
        <div className="settings-pane">
          {category === "appearance" && <AppearancePane />}
          {category === "general" && <GeneralPane />}
          {category === "about" && <AboutPane updateState={updateState} />}
        </div>
      </div>
    </GlassDialog>
  );
}

function isDefaultGlass(glass: GlassConfig): boolean {
  return (
    glass.tint === DEFAULT_GLASS_CONFIG.tint &&
    glass.blur === DEFAULT_GLASS_CONFIG.blur &&
    glass.refraction === DEFAULT_GLASS_CONFIG.refraction &&
    glass.saturation === DEFAULT_GLASS_CONFIG.saturation &&
    glass.dispersion === DEFAULT_GLASS_CONFIG.dispersion &&
    glass.cornerRadius === DEFAULT_GLASS_CONFIG.cornerRadius &&
    glass.pull === DEFAULT_GLASS_CONFIG.pull &&
    glass.tempo === DEFAULT_GLASS_CONFIG.tempo
  );
}

function AppearancePane() {
  const t = useT();
  const settings = useLumina((s) => s.settings);
  const updateSettings = useLumina((s) => s.updateSettings);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const [demoTab, setDemoTab] = useState<"locations" | "tags">("locations");
  const canChooseWallpaper =
    isElectron() && typeof window.luminaNative?.chooseWallpaper === "function";
  const glass = settings.glass;

  const updateGlass = (patch: Partial<GlassConfig>) =>
    updateSettings({ glass: { ...glass, ...patch } });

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

  const previewWallpaperStyle = settings.customWallpaper
    ? ({
        "--lumina-wallpaper-image": `url(${JSON.stringify(settings.customWallpaper.url)})`,
      } as CSSProperties)
    : undefined;

  return (
    <div className="settings-dialog-body">
      <section className="settings-section settings-card">
        <h3>{t("Background")}</h3>
        <div className="wallpaper-card">
          <div
            className={`wallpaper-thumb${settings.customWallpaper ? " has-custom-wallpaper" : ""}`}
            style={previewWallpaperStyle}
            aria-hidden="true"
          />
          <div className="wallpaper-meta">
            <span className="wallpaper-label">{t("BackgroundImage")}</span>
            <span className="wallpaper-name" title={settings.customWallpaper?.name ?? t("BackgroundDefault")}>
              {settings.customWallpaper?.name ?? t("BackgroundDefault")}
            </span>
          </div>
          <div className="wallpaper-actions">
            <LiquidGlassButton
              size="compact"
              disabled={!canChooseWallpaper}
              onClick={() => void chooseWallpaper()}
            >
              {t("ChooseBackgroundImage")}
            </LiquidGlassButton>
            <LiquidGlassButton
              size="compact"
              disabled={!settings.customWallpaper}
              onClick={() => {
                setWallpaperError(null);
                applyWallpaperWithSweep(null);
              }}
            >
              {t("RestoreDefaultBackground")}
            </LiquidGlassButton>
          </div>
        </div>
        {!canChooseWallpaper && (
          <p className="settings-note">{t("DesktopWallpaperOnly")}</p>
        )}
        {wallpaperError && <p className="settings-error">{wallpaperError}</p>}
      </section>

      <section className="settings-section settings-card glass-section">
        <div className="settings-card-header">
          <div className="settings-card-title">
            <SparklesIcon size={14} className="settings-card-icon" />
            <h3>{t("SettingsGlass")}</h3>
          </div>
          <LiquidGlassButton
            size="compact"
            disabled={isDefaultGlass(glass)}
            onClick={() => updateGlass(DEFAULT_GLASS_CONFIG)}
          >
            <RefreshIcon size={12} />
            {t("ResetDefaults")}
          </LiquidGlassButton>
        </div>

        <div
          className={`glass-preview${settings.customWallpaper ? " has-custom-wallpaper" : ""}`}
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
                <div className="glass-preview-title">
                  <img
                    src={`${import.meta.env.BASE_URL}favicon.png`}
                    alt=""
                    className="sidebar-brand-icon"
                  />
                  <span>{t("AppTitle")}</span>
                </div>
                <p className="glass-preview-subtitle">{t("SettingsGlass")}</p>
              </div>
            </GlassCard>

            <GlassTabs
              aria-label={t("GlassPreview")}
              size="sm"
              value={demoTab}
              onValueChange={setDemoTab}
              options={[
                { value: "locations", label: t("Locations"), icon: <FolderIcon size={13} /> },
                { value: "tags", label: t("Tags"), icon: <TagIcon size={13} /> },
              ]}
            />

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

        <div className="glass-slider-grid">
          <div className="glass-slider-row" title={t("GlassTintHint")}>
            <RangeSlider
              label={`${t("GlassTint")} (%)`}
              theme="dark"
              color="#0091ff"
              size="sm"
              min={0}
              max={100}
              step={2}
              value={Math.round(glass.tint * 100)}
              onChange={(v) => updateGlass({ tint: Math.round(v) / 100 })}
            />
          </div>
          <div className="glass-slider-row" title={t("GlassBlurHint")}>
            <RangeSlider
              label={`${t("GlassBlur")} (px)`}
              theme="dark"
              color="#0091ff"
              size="sm"
              min={0}
              max={24}
              step={1}
              value={Math.round(glass.blur)}
              onChange={(blur) => updateGlass({ blur })}
            />
          </div>
          <div className="glass-slider-row" title={t("GlassRefractionHint")}>
            <RangeSlider
              label={`${t("GlassRefraction")} (%)`}
              theme="dark"
              color="#0091ff"
              size="sm"
              min={0}
              max={200}
              step={5}
              value={Math.round(glass.refraction * 100)}
              onChange={(v) => updateGlass({ refraction: Math.round(v) / 100 })}
            />
          </div>
          <div className="glass-slider-row" title={t("GlassSaturationHint")}>
            <RangeSlider
              label={`${t("GlassSaturation")} (%)`}
              theme="dark"
              color="#0091ff"
              size="sm"
              min={80}
              max={220}
              step={5}
              value={Math.round(glass.saturation * 100)}
              onChange={(v) => updateGlass({ saturation: Math.round(v) / 100 })}
            />
          </div>
          <div className="glass-slider-row" title={t("GlassDispersionHint")}>
            <RangeSlider
              label={`${t("GlassDispersion")} (%)`}
              theme="dark"
              color="#0091ff"
              size="sm"
              min={0}
              max={100}
              step={2}
              value={Math.round(glass.dispersion * 100)}
              onChange={(v) => updateGlass({ dispersion: Math.round(v) / 100 })}
            />
          </div>
          <div className="glass-slider-row" title={t("GlassCornerRadiusHint")}>
            <RangeSlider
              label={`${t("GlassCornerRadius")} (px)`}
              theme="dark"
              color="#0091ff"
              size="sm"
              min={12}
              max={36}
              step={1}
              value={Math.round(glass.cornerRadius)}
              onChange={(cornerRadius) => updateGlass({ cornerRadius })}
            />
          </div>
        </div>

        <div className="settings-divider" />

        <div className="settings-row is-static" title={t("GlassTempoHint")}>
          <div className="settings-row-copy">
            <span>{t("GlassTempo")}</span>
            <span className="settings-row-desc">{t("GlassTempoHint")}</span>
          </div>
          <GlassTabs
            aria-label={t("GlassTempo")}
            size="sm"
            value={glass.tempo}
            onValueChange={(tempo) => updateGlass({ tempo })}
            options={GLASS_TEMPO_OPTIONS.map(({ value, labelKey }) => ({
              value,
              label: t(labelKey),
            }))}
          />
        </div>

        <div className="settings-row is-static" title={t("GlassPullHint")}>
          <div className="settings-row-copy">
            <span>{t("GlassPull")}</span>
            <span className="settings-row-desc">{t("GlassPullHint")}</span>
          </div>
          <Switch
            label=""
            theme="dark"
            color="#0091ff"
            size="sm"
            checked={glass.pull}
            onChange={(pull) => updateGlass({ pull })}
          />
        </div>
      </section>
    </div>
  );
}

function GeneralPane() {
  const t = useT();
  const settings = useLumina((s) => s.settings);
  const updateSettings = useLumina((s) => s.updateSettings);

  return (
    <div className="settings-dialog-body">
      <section className="settings-section settings-card">
        <h3>{t("SettingsLanguageSection")}</h3>
        <div className="settings-row is-static">
          <span>{t("Language")}</span>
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
            className="settings-glass-select"
          />
        </div>
      </section>

      <section className="settings-section settings-card">
        <h3>{t("SettingsBrowsingSection")}</h3>
        <div className="settings-row is-static">
          <div className="settings-row-copy">
            <span>{t("HideFileExtension")}</span>
            <span className="settings-row-desc">{t("HideFileExtensionDesc")}</span>
          </div>
          <Switch
            label=""
            theme="dark"
            color="#0091ff"
            size="sm"
            checked={settings.hideFileExtension}
            onChange={(hideFileExtension) => updateSettings({ hideFileExtension })}
          />
        </div>
        <div className="settings-divider" />
        <div className="settings-row is-static">
          <div className="settings-row-copy">
            <span>{t("ShowParentFolder")}</span>
            <span className="settings-row-desc">{t("ShowParentFolderDesc")}</span>
          </div>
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
        <h3>{t("SettingsDragDropSection")}</h3>
        <div className="settings-row is-static">
          <span>{t("ExternalDropDefault")}</span>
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
            className="settings-glass-select"
          />
        </div>
        <p className="settings-note">{t("ExternalDropModifiersNote")}</p>
      </section>
    </div>
  );
}

function AboutPane({ updateState }: { updateState: AppUpdateState | null }) {
  const t = useT();
  const glass = useLumina((s) => s.settings.glass);
  const [actionError, setActionError] = useState<string | null>(null);
  const busy = updateState !== null
    && ["checking", "downloading", "installing"].includes(updateState.status);
  const canCheck = updateState !== null && updateState.mode !== "development";
  const stateError = updateState?.status === "error" ? updateState.error : null;
  const versionText = updateState?.currentVersion ?? __APP_VERSION__;
  const distributionText = updateState === null
    ? t("DistributionWeb")
    : t(distributionLabel(updateState.mode));
  const statusTone = updateState?.status ?? "disabled";
  const secondaryNote = updateState?.mode === "development"
    ? t("UpdateDevelopmentNote")
    : updateState?.mode === "portable"
      ? t("UpdatePortableNote")
      : null;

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
      <section className="about-hero">
        <div className="about-app-icon-wrap">
          <img
            src={`${import.meta.env.BASE_URL}favicon.png`}
            alt={t("AppTitle")}
            className="about-app-icon"
          />
        </div>
        <div className="about-hero-copy">
          <h3 className="about-hero-title">{t("AppTitle")}</h3>
          <p className="about-hero-tagline">{t("AppTagline")}</p>
          <div className="about-badges">
            <span className="about-pill">v{versionText}</span>
            <span className={`about-pill is-mode-${updateState?.mode ?? "web"}`}>
              <span className="about-pill-dot" aria-hidden="true" />
              {distributionText}
            </span>
          </div>
        </div>
      </section>

      <section className="settings-section settings-card">
        <h3>{t("Updates")}</h3>
        <div
          className={`about-update-banner is-${statusTone}`}
          role="status"
          aria-live="polite"
        >
          <span className="about-update-icon" aria-hidden="true">
            <UpdateStatusIcon status={updateState?.status} />
          </span>
          <div className="about-update-copy">
            <div className="about-update-title">
              {updateState === null ? t("UpdateDesktopOnly") : updateStatusText(updateState, t)}
            </div>
            {secondaryNote && <p className="about-update-sub">{secondaryNote}</p>}
          </div>
        </div>
        {updateState?.status === "downloading" && (
          <div className="about-progress-wrap">
            <progress
              className="update-progress"
              max={100}
              value={updateState.progressPercent ?? 0}
              aria-label={t("UpdateDownloadingStatus", updateState.availableVersion ?? "", Math.round(updateState.progressPercent ?? 0))}
            />
            <span className="about-progress-pct">
              {Math.round(updateState.progressPercent ?? 0)}%
            </span>
          </div>
        )}
        {(canCheck
          || (updateState?.status === "available" && updateState.mode === "installed")
          || (updateState?.status === "downloaded" && updateState.mode === "installed")
          || ((updateState === null || updateState.mode !== "installed" || updateState.status === "error") && isElectron())) && (
          <div className="settings-action-row update-actions">
            {canCheck && (
              <LiquidGlassButton
                size="compact"
                disabled={busy || updateState.status === "downloaded"}
                onClick={() => void run(() => nativeApi().checkForUpdates())}
              >
                <RefreshIcon size={12} />
                {t("CheckForUpdates")}
              </LiquidGlassButton>
            )}
            {updateState?.status === "available" && updateState.mode === "installed" && (
              <LiquidGlassButton
                size="compact"
                variant="primary"
                onClick={() => void run(() => nativeApi().downloadUpdate())}
              >
                <DownloadIcon size={12} />
                {t("DownloadUpdate")}
              </LiquidGlassButton>
            )}
            {updateState?.status === "downloaded" && updateState.mode === "installed" && (
              <LiquidGlassButton
                size="compact"
                variant="primary"
                onClick={() => void run(() => nativeApi().installUpdate())}
              >
                {t("RestartAndInstall")}
              </LiquidGlassButton>
            )}
            {(updateState === null
              || updateState.mode !== "installed"
              || updateState.status === "error") && isElectron() && (
              <LiquidGlassButton
                size="compact"
                onClick={() => void run(() => nativeApi().openUpdatePage())}
              >
                <OpenIcon size={12} />
                {t("OpenReleasePage")}
              </LiquidGlassButton>
            )}
          </div>
        )}
        {(stateError || actionError) && (
          <p className="settings-error">{actionError ?? stateError}</p>
        )}
      </section>

      <section className="settings-section settings-card about-meta-card">
        <h3>{t("ProjectInfo")}</h3>
        <div className="about-meta-grid">
          <div className="about-meta-item">
            <span className="about-meta-label">{t("License")}</span>
            <span className="about-meta-value">MIT</span>
          </div>
          <div className="about-meta-item">
            <span className="about-meta-label">{t("Author")}</span>
            <span className="about-meta-value">FelixHenrikChristian</span>
          </div>
        </div>
        <div className="about-links">
          <GlassButton
            asChild
            size="sm"
            pull={glass.pull}
            tempo={glass.tempo}
            className="about-link-btn !px-3.5 !text-xs !font-medium"
          >
            <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
              <OpenIcon size={12} />
              {t("SourceCode")}
            </a>
          </GlassButton>
          <GlassButton
            asChild
            size="sm"
            pull={glass.pull}
            tempo={glass.tempo}
            className="about-link-btn !px-3.5 !text-xs !font-medium"
          >
            <a href={ISSUES_URL} target="_blank" rel="noreferrer">
              <OpenIcon size={12} />
              {t("ReportIssue")}
            </a>
          </GlassButton>
        </div>
        <p className="about-copyright">Copyright © 2026 FelixHenrikChristian</p>
      </section>
    </div>
  );
}

function UpdateStatusIcon({ status }: { status?: AppUpdateState["status"] }) {
  if (status === "checking" || status === "installing") {
    return <span className="lg-spinner about-spinner" />;
  }
  if (status === "up-to-date" || status === "downloaded") {
    return <CheckCircleIcon size={16} />;
  }
  if (status === "available" || status === "downloading") {
    return <DownloadIcon size={16} />;
  }
  if (status === "error") {
    return <AlertCircleIcon size={16} />;
  }
  return <InfoIcon size={16} />;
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

const EXTERNAL_DROP_LABELS: Record<ExternalDropDefault, string> = {
  copy: "ExternalDropCopy",
  move: "ExternalDropMove",
  system: "ExternalDropSystem",
};

const GLASS_TEMPO_OPTIONS: { value: GlassTempo; labelKey: string }[] = [
  { value: "default", labelKey: "GlassTempoDefault" },
  { value: "quick", labelKey: "GlassTempoQuick" },
];

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
