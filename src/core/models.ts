// Port of Lumina.Core models. C# records become readonly interfaces;
// numeric enums become string unions.
export type FilePreviewKind = "none" | "image" | "video";
export type FileSortField = "name" | "modified" | "type" | "size" | "created";
export type FileSortDirection = "ascending" | "descending";

export interface FileSortOptions {
  readonly field: FileSortField;
  readonly direction: FileSortDirection;
}

export const DEFAULT_FILE_SORT_OPTIONS: FileSortOptions = {
  field: "name",
  direction: "ascending",
};

export function newId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export interface Location {
  readonly id: string;
  readonly name: string;
  /** Virtual root path, `loc:{id}` — real directory handles live in the FS adapter. */
  readonly path: string;
  readonly kind: "demo" | "fsa" | "native";
  /** Absolute OS path for kind "native" (Electron). */
  readonly nativePath?: string;
}

export interface Tag {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly textColor: string | null;
  readonly groupId: string | null;
}

export interface TagGroup {
  readonly id: string;
  readonly name: string;
  readonly defaultColor: string;
  readonly defaultTextColor: string | null;
  readonly description: string | null;
  readonly tags: readonly Tag[];
}

export const DEFAULT_TAG_COLOR = "#2196f3";

export interface AppState {
  readonly selectedLocationId: string | null;
}

export type SidebarView = "locations" | "tags";

export type GlassTempo = "default" | "quick";

/** WebGL2 liquid-glass tuning, user-editable in Settings. */
export interface GlassConfig {
  readonly tint: number;
  readonly blur: number;
  readonly refraction: number;
  readonly saturation: number;
  readonly dispersion: number;
  readonly cornerRadius: number;
  readonly pull: boolean;
  readonly tempo: GlassTempo;
}

export interface CustomWallpaper {
  readonly url: string;
  readonly name: string;
}

/** Official bilalgursen/liquid-glass GlassCard dark-mode defaults. */
export const DEFAULT_GLASS_CONFIG: GlassConfig = {
  tint: 0.62,
  blur: 3,
  refraction: 1,
  saturation: 1.5,
  dispersion: 0,
  cornerRadius: 28,
  pull: true,
  tempo: "default",
};

export const GLASS_TEMPOS: readonly GlassTempo[] = ["default", "quick"];

/** Clamp persisted WebGL2 liquid-glass settings to valid ranges. */
export function normalizeGlassConfig(value: Partial<GlassConfig> | undefined): GlassConfig {
  const d = DEFAULT_GLASS_CONFIG;
  const raw = value ?? {};
  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.min(Math.max(v, min), max)
      : fallback;
  return {
    tint: num(raw.tint, 0, 1, d.tint),
    blur: num(raw.blur, 0, 24, d.blur),
    refraction: num(raw.refraction, 0, 2, d.refraction),
    saturation: num(raw.saturation, 0.8, 2.2, d.saturation),
    dispersion: num(raw.dispersion, 0, 1, d.dispersion),
    cornerRadius: num(raw.cornerRadius, 12, 36, d.cornerRadius),
    pull: typeof raw.pull === "boolean" ? raw.pull : d.pull,
    tempo: GLASS_TEMPOS.includes(raw.tempo as GlassTempo) ? (raw.tempo as GlassTempo) : d.tempo,
  };
}

export function normalizeCustomWallpaper(value: unknown): CustomWallpaper | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<CustomWallpaper>;
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!url || !name) return null;
  return { url, name };
}

/**
 * What an unmodified drag from File Explorer does when dropped into Lumina.
 * "copy" and "move" are fixed; "system" follows Explorer's own rule (move
 * within one volume, copy across volumes). Ctrl/Shift always override.
 */
export type ExternalDropDefault = "copy" | "move" | "system";

export const EXTERNAL_DROP_DEFAULTS: readonly ExternalDropDefault[] = ["copy", "move", "system"];

export function normalizeExternalDropDefault(value: unknown): ExternalDropDefault {
  return EXTERNAL_DROP_DEFAULTS.includes(value as ExternalDropDefault)
    ? (value as ExternalDropDefault)
    : "copy";
}

/**
 * Decides whether an Explorer drop moves. `sameVolume` is null while the
 * source is unknown (dragover, or when the main process could not tell).
 */
export function externalDropMoves(
  preference: ExternalDropDefault,
  modifiers: { ctrlKey: boolean; shiftKey: boolean },
  sameVolume: boolean | null,
): boolean {
  if (modifiers.shiftKey && !modifiers.ctrlKey) return true;
  if (modifiers.ctrlKey && !modifiers.shiftKey) return false;
  if (preference === "system") return sameVolume === true;
  return preference === "move";
}

export interface DisplaySettings {
  readonly language: string; // 'system' | 'en-US' | 'zh-Hans'
  readonly hideFileExtension: boolean;
  readonly showParentFolderInRecursiveSearch: boolean;
  readonly externalDropDefault: ExternalDropDefault;
  readonly gridSize: number; // zoom level index 0..5
  readonly sidebarView: SidebarView;
  readonly sidebarCollapsed: boolean;
  readonly glass: GlassConfig;
  readonly customWallpaper: CustomWallpaper | null;
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  language: "system",
  hideFileExtension: false,
  showParentFolderInRecursiveSearch: true,
  externalDropDefault: "copy",
  gridSize: 2,
  sidebarView: "locations",
  sidebarCollapsed: false,
  glass: DEFAULT_GLASS_CONFIG,
  customWallpaper: null,
};

export interface FileItem {
  readonly name: string; // raw name incl. tag block
  readonly displayName: string; // tags stripped, falls back to name
  readonly path: string; // virtual absolute path
  readonly relativePath: string; // parent dir relative to search root ('' for plain loads)
  readonly isDirectory: boolean;
  readonly previewKind: FilePreviewKind;
  readonly size: number;
  readonly modified: number | null; // epoch ms
  readonly tags: readonly string[];
}

export interface LocationPathSegment {
  readonly name: string;
  readonly path: string;
}

export const CARD_WIDTH_ZOOM_LEVELS = [176, 208, 240, 280, 320, 368] as const;
export const INFO_PANEL_HEIGHT = 56;

export function cardHeightForWidth(width: number): number {
  return Math.round((width * 9) / 16 + INFO_PANEL_HEIGHT);
}

const IMAGE_EXTENSIONS = new Set([
  ".avif", ".bmp", ".dib", ".gif", ".heic", ".heif", ".ico", ".jfif",
  ".jpe", ".jpeg", ".jpg", ".png", ".svg", ".tif", ".tiff", ".webp",
]);

const VIDEO_EXTENSIONS = new Set([
  ".3g2", ".3gp", ".avi", ".m2ts", ".m4v", ".mkv", ".mov", ".mp4",
  ".mpeg", ".mpg", ".mts", ".webm", ".wmv",
]);

const AUDIO_EXTENSIONS = new Set([".flac", ".m4a", ".mp3", ".wav", ".wma"]);
const DOCUMENT_EXTENSIONS = new Set([".doc", ".docx", ".md", ".pdf", ".rtf", ".txt"]);
const ARCHIVE_EXTENSIONS = new Set([".7z", ".rar", ".zip"]);

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 || dot === name.length - 1 ? "" : name.slice(dot).toLowerCase();
}

export function previewKindFor(name: string, isDirectory: boolean): FilePreviewKind {
  if (isDirectory) return "none";
  const ext = extensionOf(name);
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  return "none";
}

export type FileGlyphKind =
  | "folder" | "image" | "video" | "audio" | "document" | "archive" | "generic";

export function glyphKindFor(item: FileItem): FileGlyphKind {
  if (item.isDirectory) return "folder";
  if (item.previewKind === "image") return "image";
  if (item.previewKind === "video") return "video";
  const ext = extensionOf(item.name);
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  if (DOCUMENT_EXTENSIONS.has(ext)) return "document";
  if (ARCHIVE_EXTENSIONS.has(ext)) return "archive";
  return "generic";
}

export function isValidHexColor(value: string | null | undefined): value is string {
  if (!value || !value.startsWith("#")) return false;
  if (value.length !== 7 && value.length !== 9) return false;
  return /^[0-9a-fA-F]+$/.test(value.slice(1));
}

/**
 * Stored colors follow the WinUI #AARRGGBB convention when 9 chars long;
 * CSS expects #RRGGBBAA, so alpha moves to the tail.
 */
export function cssColorFor(hex: string): string {
  if (!isValidHexColor(hex)) return hex;
  if (hex.length === 9) return `#${hex.slice(3)}${hex.slice(1, 3)}`;
  return hex;
}

/** Contrast color per the original brightness formula. Invalid input => white. */
export function contrastColorFor(hex: string): string {
  if (!isValidHexColor(hex)) return "#ffffff";
  const offset = hex.length === 9 ? 3 : 1;
  const r = parseInt(hex.slice(offset, offset + 2), 16);
  const g = parseInt(hex.slice(offset + 2, offset + 4), 16);
  const b = parseInt(hex.slice(offset + 4, offset + 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128 ? "#000000" : "#ffffff";
}
