import { useRef, useState, type CSSProperties } from "react";
import { tagStyleFor, useLumina, useT } from "../state/store";
import type { Tag, TagGroup } from "../core/models";
import {
  DEFAULT_TAG_COLOR,
  contrastColorFor,
  cssColorFor,
  isValidHexColor,
  newId,
} from "../core/models";
import { exportTagLibrary, importTagLibrary } from "../core/tagTransfer";
import { beginTagDrag, endTagDrag } from "./tagDrag";
import {
  ConfirmDialog,
  GlassDialog,
  GlassDialogFooter,
  useOverlay,
} from "./overlays";
import { LiquidGlassButton } from "./LiquidGlassButton";
import { GlassTagChip } from "./GlassTagChip";
import { GlassButton } from "./liquid-glass";
import { GlassInput } from "./liquid-glass/glass-input";
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuItem,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from "./liquid-glass/glass-menu";
import { toast } from "./liquid-glass/glass-toast";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EditIcon,
  ExportIcon,
  ImportIcon,
  MoreIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
} from "./icons";

const TAG_COLOR_PRESETS = [
  "#38bdf8",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#10b981",
  "#14b8a6",
] as const;

/** Coerces stored colors (6- or 9-digit hex) into the #rrggbb form <input type=color> needs. */
function colorInputValue(hex: string | null | undefined): string {
  if (!isValidHexColor(hex)) return DEFAULT_TAG_COLOR;
  return hex.length === 9 ? `#${hex.slice(3)}` : hex;
}

interface TagDraft {
  groupId: string;
  tag: Tag | null; // null => creating
  defaultColor: string;
}

export function TagSidebar() {
  const t = useT();
  const tagGroups = useLumina((s) => s.tagGroups);
  const glass = useLumina((s) => s.settings.glass);
  const tagStyles = useLumina((s) => s.tagStyles);
  const saveTagLibrary = useLumina((s) => s.saveTagLibrary);
  const upsertGroup = useLumina((s) => s.upsertGroup);
  const deleteGroup = useLumina((s) => s.deleteGroup);
  const upsertTag = useLumina((s) => s.upsertTag);
  const deleteTag = useLumina((s) => s.deleteTag);
  const clearTagLibrary = useLumina((s) => s.clearTagLibrary);
  const { openMenu } = useOverlay();

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [groupDraft, setGroupDraft] = useState<TagGroup | "new" | null>(null);
  const [tagDraft, setTagDraft] = useState<TagDraft | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const toggleCollapsed = (groupId: string) => {
    const next = new Set(collapsed);
    if (next.has(groupId)) next.delete(groupId);
    else next.add(groupId);
    setCollapsed(next);
  };

  const groupMenu = (group: TagGroup) => [
    {
      key: "edit",
      label: t("EditGroup"),
      icon: <EditIcon />,
      onSelect: () => setGroupDraft(group),
    },
    {
      key: "delete",
      label: t("DeleteGroup"),
      icon: <TrashIcon />,
      danger: true,
      separatorAbove: true,
      onSelect: () => deleteGroup(group.id),
    },
  ];

  const tagMenu = (group: TagGroup, tag: Tag) => [
    {
      key: "edit",
      label: t("EditTag"),
      icon: <EditIcon />,
      onSelect: () =>
        setTagDraft({ groupId: group.id, tag, defaultColor: group.defaultColor }),
    },
    {
      key: "delete",
      label: t("DeleteTag"),
      icon: <TrashIcon />,
      danger: true,
      separatorAbove: true,
      onSelect: () => deleteTag(group.id, tag.id),
    },
  ];

  const exportLibrary = () => {
    const blob = new Blob([exportTagLibrary(tagGroups)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "lumina-tags.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importLibrary = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    try {
      const result = importTagLibrary(await file.text());
      saveTagLibrary(result.groups);
      toast.success(
        t("ImportResult", result.tagGroupCount, result.tagCount, result.sourceFormat),
      );
    } catch (error) {
      toast.error(
        t("ImportFailed", error instanceof Error ? error.message : String(error)),
      );
    }
  };

  return (
    <div className="sidebar-pane">
      <header className="sidebar-header">
        <div className="sidebar-header-title">
          <h2>{t("Tags")}</h2>
          {tagGroups.length > 0 && (
            <span className="sidebar-count">{tagGroups.length}</span>
          )}
        </div>
        <div className="sidebar-actions">
          <GlassButton
            size="sm"
            pull={glass.pull}
            tempo={glass.tempo}
            className="!w-8 !px-0"
            title={t("AddTagGroup")}
            aria-label={t("AddTagGroup")}
            onClick={() => setGroupDraft("new")}
          >
            <PlusIcon size={14} />
          </GlassButton>
        </div>
      </header>

      <div className="sidebar-scroll">
        {tagGroups.length === 0 && (
          <div className="sidebar-empty-card">
            <div className="sidebar-empty-icon">
              <TagIcon size={18} />
            </div>
            <p className="sidebar-empty">{t("TagsEmpty")}</p>
            <p className="sidebar-empty-hint">{t("TagsEmptyHint")}</p>
            <div className="sidebar-empty-actions">
              <LiquidGlassButton
                size="compact"
                variant="primary"
                onClick={() => setGroupDraft("new")}
              >
                <PlusIcon size={12} />
                {t("AddTagGroup")}
              </LiquidGlassButton>
            </div>
          </div>
        )}
        {tagGroups.map((group) => {
          const isCollapsed = collapsed.has(group.id);
          return (
            <section key={group.id} className="tag-group">
              <div
                className="tag-group-header"
                role="button"
                tabIndex={0}
                onClick={() => toggleCollapsed(group.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") toggleCollapsed(group.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMenu(e.clientX, e.clientY, groupMenu(group));
                }}
              >
                {isCollapsed ? <ChevronRightIcon size={14} /> : <ChevronDownIcon size={14} />}
                <span
                  className="tag-group-swatch"
                  style={{ background: cssColorFor(group.defaultColor) }}
                />
                <span className="tag-group-name" title={group.description ?? group.name}>
                  {group.name}
                </span>
                <span className="tag-group-count">{group.tags.length}</span>
                <GlassMenu tempo={glass.tempo}>
                  <GlassMenuTrigger
                    title={t("MoreActions")}
                    aria-label={t("MoreActions")}
                    className="row-more-trigger !h-6 !w-6 !px-0"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <MoreIcon size={14} />
                  </GlassMenuTrigger>
                  <GlassMenuContent
                    align="end"
                    sideOffset={6}
                    finalFocus="none"
                    className="text-[13px]"
                  >
                    <GlassMenuItem
                      className="!h-9 !text-[13px]"
                      onSelect={() => setGroupDraft(group)}
                    >
                      <EditIcon />
                      <span>{t("EditGroup")}</span>
                    </GlassMenuItem>
                    <GlassMenuSeparator />
                    <GlassMenuItem
                      destructive
                      className="!h-9 !text-[13px]"
                      onSelect={() => deleteGroup(group.id)}
                    >
                      <TrashIcon />
                      <span>{t("DeleteGroup")}</span>
                    </GlassMenuItem>
                  </GlassMenuContent>
                </GlassMenu>
              </div>
              {!isCollapsed && (
                <div className="tag-chips">
                  {group.tags.map((tag) => {
                    const style = tagStyleFor(tagStyles, tag.name);
                    return (
                      <GlassTagChip
                        key={tag.id}
                        color={cssColorFor(style.color)}
                        label={tag.name}
                        draggable
                        title={tag.name}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          openMenu(e.clientX, e.clientY, tagMenu(group, tag));
                        }}
                        onDragStart={(e) => beginTagDrag(e.dataTransfer, { name: tag.name })}
                        onDragEnd={endTagDrag}
                      />
                    );
                  })}
                  <GlassButton
                    size="sm"
                    pull={false}
                    tempo={glass.tempo}
                    className="tag-chip-add-glass !h-[24px] !min-w-[28px] !px-2"
                    title={t("AddTag")}
                    aria-label={t("AddTag")}
                    onClick={() =>
                      setTagDraft({ groupId: group.id, tag: null, defaultColor: group.defaultColor })
                    }
                  >
                    <PlusIcon size={11} />
                  </GlassButton>
                </div>
              )}
            </section>
          );
        })}
      </div>

      <footer className="sidebar-footer">
        <div className="sidebar-footer-group">
          <LiquidGlassButton
            size="compact"
            onClick={exportLibrary}
            disabled={tagGroups.length === 0}
          >
            <ExportIcon size={12} />
            {t("ExportTags")}
          </LiquidGlassButton>
          <LiquidGlassButton
            size="compact"
            onClick={() => importInputRef.current?.click()}
          >
            <ImportIcon size={12} />
            {t("ImportTags")}
          </LiquidGlassButton>
        </div>
        {tagGroups.length > 0 && (
          <LiquidGlassButton
            size="compact"
            className="sidebar-clear-btn ml-auto"
            onClick={() => setConfirmClear(true)}
          >
            <TrashIcon size={12} />
            {t("ClearTags")}
          </LiquidGlassButton>
        )}
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void importLibrary(e.currentTarget.files);
            e.currentTarget.value = "";
          }}
        />
      </footer>

      {groupDraft && (
        <GroupEditDialog
          group={groupDraft === "new" ? null : groupDraft}
          onSave={(group) => {
            upsertGroup(group);
            setGroupDraft(null);
          }}
          onCancel={() => setGroupDraft(null)}
        />
      )}
      {tagDraft && (
        <TagEditDialog
          draft={tagDraft}
          onSave={(tag) => {
            upsertTag(tagDraft.groupId, tag);
            setTagDraft(null);
          }}
          onCancel={() => setTagDraft(null)}
        />
      )}
      {confirmClear && (
        <ConfirmDialog
          title={t("ClearTags")}
          message={t("ClearTagsConfirm")}
          confirmLabel={t("ClearTags")}
          cancelLabel={t("Cancel")}
          danger
          onConfirm={() => {
            clearTagLibrary();
            setConfirmClear(false);
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </div>
  );
}

function ColorPickerField({
  color,
  onChange,
}: {
  color: string;
  onChange(color: string): void;
}) {
  const t = useT();
  const normalized = color.toLowerCase();

  return (
    <div className="lg-field">
      <span>{t("Color")}</span>
      <div className="color-picker-wrap">
        <div className="color-swatch-row" role="radiogroup" aria-label={t("ColorPresets")}>
          {TAG_COLOR_PRESETS.map((preset) => {
            const active = normalized === preset.toLowerCase();
            return (
              <button
                key={preset}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={preset}
                className={`color-swatch${active ? " is-selected" : ""}`}
                style={{ "--swatch-color": preset } as CSSProperties}
                onClick={() => onChange(preset)}
              />
            );
          })}
        </div>
        <label className="color-custom-trigger" title={t("CustomColor")}>
          <input
            className="lg-color"
            type="color"
            value={color}
            onChange={(e) => onChange(e.currentTarget.value)}
          />
          <span className="color-hex-code">{color.toUpperCase()}</span>
        </label>
      </div>
    </div>
  );
}

function GroupEditDialog({
  group,
  onSave,
  onCancel,
}: {
  group: TagGroup | null;
  onSave(group: TagGroup): void;
  onCancel(): void;
}) {
  const t = useT();
  const [name, setName] = useState(group?.name ?? "");
  const [color, setColor] = useState(colorInputValue(group?.defaultColor));
  const [description, setDescription] = useState(group?.description ?? "");

  const commit = () => {
    onSave({
      id: group?.id ?? newId(),
      name: name.trim() || t("UntitledGroup"),
      defaultColor: color,
      defaultTextColor: contrastColorFor(color),
      description: description.trim() || null,
      tags: group?.tags ?? [],
    });
  };

  return (
    <GlassDialog
      title={group ? t("EditGroup") : t("AddTagGroup")}
      onDismiss={onCancel}
      footer={
        <GlassDialogFooter>
          <LiquidGlassButton onClick={onCancel}>
            {t("Cancel")}
          </LiquidGlassButton>
          <LiquidGlassButton variant="primary" onClick={commit}>
            {t("Save")}
          </LiquidGlassButton>
        </GlassDialogFooter>
      }
    >
      <div className="lg-form" onKeyDown={(e) => e.key === "Enter" && commit()}>
        <div className="tag-dialog-preview">
          <span className="tag-dialog-preview-label">{t("TagPreview")}</span>
          <GlassTagChip
            as="span"
            color={color}
            label={name.trim() || t("UntitledGroup")}
            interactive={false}
          />
        </div>
        <label className="lg-field">
          <span>{t("Name")}</span>
          <GlassInput
            size="sm"
            clearable={false}
            className="w-full"
            value={name}
            autoFocus
            onValueChange={setName}
          />
        </label>
        <ColorPickerField color={color} onChange={setColor} />
        <label className="lg-field">
          <span>{t("Description")}</span>
          <GlassInput
            size="sm"
            clearable={false}
            className="w-full"
            value={description}
            onValueChange={setDescription}
          />
        </label>
      </div>
    </GlassDialog>
  );
}

function TagEditDialog({
  draft,
  onSave,
  onCancel,
}: {
  draft: TagDraft;
  onSave(tag: Tag): void;
  onCancel(): void;
}) {
  const t = useT();
  const [name, setName] = useState(draft.tag?.name ?? "");
  const [color, setColor] = useState(colorInputValue(draft.tag?.color ?? draft.defaultColor));

  const cleanedPreview = name.trim().replace(/[\s\]]+/g, "-") || t("UntitledTag");

  const commit = () => {
    // Tag names live inside the filename bracket group: spaces separate
    // tags and "]" closes the group, so both are stripped.
    const cleaned = name.trim().replace(/[\s\]]+/g, "-");
    onSave({
      id: draft.tag?.id ?? newId(),
      name: cleaned || t("UntitledTag"),
      color,
      textColor: contrastColorFor(color),
      groupId: draft.groupId,
    });
  };

  return (
    <GlassDialog
      title={draft.tag ? t("EditTag") : t("AddTag")}
      onDismiss={onCancel}
      width={380}
      footer={
        <GlassDialogFooter>
          <LiquidGlassButton onClick={onCancel}>
            {t("Cancel")}
          </LiquidGlassButton>
          <LiquidGlassButton variant="primary" onClick={commit}>
            {t("Save")}
          </LiquidGlassButton>
        </GlassDialogFooter>
      }
    >
      <div className="lg-form" onKeyDown={(e) => e.key === "Enter" && commit()}>
        <div className="tag-dialog-preview">
          <span className="tag-dialog-preview-label">{t("TagPreview")}</span>
          <GlassTagChip
            as="span"
            color={color}
            label={cleanedPreview}
            interactive={false}
          />
        </div>
        <label className="lg-field">
          <span>{t("Name")}</span>
          <GlassInput
            size="sm"
            clearable={false}
            className="w-full"
            value={name}
            autoFocus
            onValueChange={setName}
          />
        </label>
        <ColorPickerField color={color} onChange={setColor} />
      </div>
    </GlassDialog>
  );
}
