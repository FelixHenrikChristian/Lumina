import { useEffect, useRef, useState } from "react";
import { useLumina, useT } from "../state/store";
import { addDemoLocation, addRealLocation, canAddRealFolder } from "./locationActions";
import { ConfirmDialog, useOverlay } from "./overlays";
import { FolderIcon, MoreIcon, PlusIcon, TrashIcon, EditIcon } from "./icons";
import { LiquidGlassButton } from "./LiquidGlassButton";
import { GlassButton } from "./liquid-glass";
import { GlassInput } from "./liquid-glass/glass-input";

export function LocationSidebar() {
  const t = useT();
  const locations = useLumina((s) => s.locations);
  const glass = useLumina((s) => s.settings.glass);
  const selectedId = useLumina((s) => s.selectedLocationId);
  const selectLocation = useLumina((s) => s.selectLocation);
  const renameLocation = useLumina((s) => s.renameLocation);
  const removeLocation = useLumina((s) => s.removeLocation);
  const clearLocations = useLumina((s) => s.clearLocations);
  const { openMenu } = useOverlay();

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const canAddFolder = canAddRealFolder();

  const menuFor = (id: string) => [
    {
      key: "rename",
      label: t("RenameLocation"),
      icon: <EditIcon />,
      onSelect: () => setRenamingId(id),
    },
    {
      key: "remove",
      label: t("RemoveLocation"),
      icon: <TrashIcon />,
      danger: true,
      onSelect: () => removeLocation(id),
    },
  ];

  return (
    <div className="sidebar-pane">
      <header className="sidebar-header">
        <div className="sidebar-header-title">
          <h2>{t("Locations")}</h2>
          {locations.length > 0 && (
            <span className="sidebar-count">{locations.length}</span>
          )}
        </div>
        <div className="sidebar-actions">
          <GlassButton
            size="sm"
            pull={glass.pull}
            tempo={glass.tempo}
            className="!w-8 !px-0"
            title={canAddFolder ? t("AddLocation") : t("FsaUnsupported")}
            aria-label={canAddFolder ? t("AddLocation") : t("FsaUnsupported")}
            disabled={!canAddFolder}
            onClick={() => void addRealLocation()}
          >
            <PlusIcon size={14} />
          </GlassButton>
        </div>
      </header>

      <div className="sidebar-scroll">
        {locations.length === 0 ? (
          <div className="sidebar-empty-card">
            <div className="sidebar-empty-icon">
              <FolderIcon size={18} />
            </div>
            <p className="sidebar-empty">{t("LocationsEmpty")}</p>
            <div className="sidebar-empty-actions">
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
          </div>
        ) : (
          <div
            role="listbox"
            aria-label={t("Locations")}
            className="location-list"
          >
            {locations.map((location) => {
              const selected = location.id === selectedId;
              return renamingId === location.id ? (
                <LocationRenameInput
                  key={location.id}
                  initialName={location.name}
                  onCommit={(value) => {
                    renameLocation(location.id, value);
                    setRenamingId(null);
                  }}
                  onCancel={() => setRenamingId(null)}
                />
              ) : (
                <GlassButton
                  key={location.id}
                  asChild
                  size="sm"
                  material={selected ? "tinted" : "clear"}
                  pull={glass.pull}
                  tempo={glass.tempo}
                  className={`location-row !h-9 !flex !w-full !justify-start !px-3.5${selected ? " bg-[#0091ff] text-white is-selected" : ""}`}
                >
                  <div
                    role="option"
                    aria-selected={selected}
                    tabIndex={0}
                    onClick={() => void selectLocation(location.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void selectLocation(location.id);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openMenu(e.clientX, e.clientY, menuFor(location.id));
                    }}
                  >
                    <span className="location-row-inner">
                      <FolderIcon size={15} className="location-icon" />
                      <span className="location-name" title={location.name}>
                        {location.name}
                      </span>
                      {location.kind === "demo" && (
                        <span className="location-demo-tag">DEMO</span>
                      )}
                      <button
                        type="button"
                        className="row-more"
                        title={t("MoreActions")}
                        aria-label={t("MoreActions")}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          openMenu(rect.left, rect.bottom + 4, menuFor(location.id));
                        }}
                      >
                        <MoreIcon size={14} />
                      </button>
                    </span>
                  </div>
                </GlassButton>
              );
            })}
          </div>
        )}
      </div>

      <footer className="sidebar-footer">
        <LiquidGlassButton
          size="compact"
          onClick={addDemoLocation}
        >
          <PlusIcon size={12} />
          {t("AddDemoLocation")}
        </LiquidGlassButton>
        {locations.length > 0 && (
          <LiquidGlassButton
            size="compact"
            className="sidebar-clear-btn ml-auto"
            onClick={() => setConfirmClear(true)}
          >
            <TrashIcon size={12} />
            {t("ClearLocations")}
          </LiquidGlassButton>
        )}
      </footer>

      {confirmClear && (
        <ConfirmDialog
          title={t("ClearLocations")}
          message={t("ClearLocationsConfirm")}
          confirmLabel={t("ClearLocations")}
          cancelLabel={t("Cancel")}
          danger
          onConfirm={() => {
            clearLocations();
            setConfirmClear(false);
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}

function LocationRenameInput({
  initialName,
  onCommit,
  onCancel,
}: {
  initialName: string;
  onCommit(value: string): void;
  onCancel(): void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  return (
    <GlassInput
      ref={inputRef}
      size="sm"
      clearable={false}
      defaultValue={initialName}
      className="w-full"
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          onCommit(e.currentTarget.value);
        } else if (e.key === "Escape") {
          onCancel();
        }
      }}
      onBlur={(e) => onCommit(e.currentTarget.value)}
    />
  );
}
