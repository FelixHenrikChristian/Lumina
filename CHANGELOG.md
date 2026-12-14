# Changelog

All notable changes to Lumina are documented in this file. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.2] - 2026-12-15

### Changed

- Rebuilt all right-click context menus on `@ui-sdk/react/menu` and the
  WebGL2 liquid-glass `GlassMenu` (`opening: "grow"`) engine so menus bloom
  directly from the cursor with spring open/close animations, viewport edge
  flipping, keyboard navigation, and `glass.tempo` support.
- Upgraded sidebar location and tag-group overflow (`···`) menus to native
  liquid-glass `GlassMenu` triggers, and added localized group headings
  (`Sort by` / `Order`) to the explorer sort menu.

### Fixed

- Read cached thumbnails into buffers instead of piping Node `ReadStream`
  instances into `Response`, preventing uncaught `ERR_INVALID_STATE` errors
  when Chromium cancels in-flight thumbnail requests on window close or rapid
  scrolling, and hardened background worker stdin/shutdown handling.

## [2.0.1] - 2026-12-15

### Fixed

- Removed the browser default outset button border and padding on liquid-glass
  `Switch` and `Checkbox` controls inside sheet dialogs (such as Settings),
  which previously appeared as a white top-left rim around toggle switches.

## [2.0.0] - 2026-12-14

### Added

- WebGL2 liquid-glass UI architecture built with Tailwind CSS v4 and `@ui-sdk`:
  main workspace chrome, explorer toolbar, filter popovers, context menus,
  dialogs, sidebar tags, and active filter chips now render as native liquid
  glass surfaces with unified desktop control sizing and optics defaults.
- Virtualized file grid and incremental directory listing updates so large
  folders render and refresh smoothly without resetting scroll state.

### Changed

- Reorganized the Settings dialog, redesigned the About page, and refined
  explorer layout, gutters, menus, tabs, and sidebar actions across light and
  dark themes.
- Card previews are now real thumbnails. Images and videos are rendered by
  the Windows Shell in background worker processes into bounded JPEGs, cached
  under the app's user-data folder, and served to the grid through a local
  `lumina-thumb://` protocol. Previously every visible image card transferred
  the original file into the renderer and decoded it at full resolution
  (about 3 GB of IPC for one scroll through a 1200-photo album), and video
  thumbnails were generated on the main process, blocking it. Scrolling a
  300-photo folder no longer produces any long task; renderer memory after a
  full scroll dropped from roughly 430 MB to 270 MB and the main process from
  800 MB to 125 MB. The cache is pruned to 512 MB shortly after launch.

### Fixed

- Wallpaper image serving now includes CORS headers so custom wallpapers sample
  cleanly in the WebGL2 liquid-glass renderer, and canvas clipping on native
  liquid-glass controls has been resolved.

## [1.2.2] - 2026-09-17

### Added

- "Dragging files in from File Explorer" setting under Behavior: always copy
  (default, unchanged), always move, or follow Windows (move within the same
  drive, copy across drives). Ctrl and Shift still force copy and move.

## [1.2.1] - 2026-07-22

### Added

- Drag-and-drop import from File Explorer into Lumina: drop on the grid
  background to import into the current folder, or onto a folder card to import
  into that folder. Copy is the default; hold Shift to move. Conflicts use the
  themed dialog, and clean imports can be undone with Ctrl+Z.
- After paste and drag-and-drop import, newly created items are selected and
  scrolled into view, matching File Explorer behavior (including auto-renamed
  "- Copy" names).

### Fixed

- Same-directory reloads (tag drag-and-drop, rename, delete, undo/redo, and
  directory-watcher refresh) no longer clear the file list, so the grid keeps
  its scroll position; the focused card is revealed with minimal scrolling if it
  left the viewport.
- Packaged builds restore frosted glass on context menus, sort menus, and tag
  filter panels. CSS minification was dropping the standard `backdrop-filter`
  property when a hand-written `-webkit-` prefix was present, leaving only a
  prefix Chromium ignores.

## [1.2.0] - 2026-07-19

### Added

- Themed in-app progress dialog for native copy, move, and delete operations,
  driven by live Windows Shell progress and supporting mid-operation
  cancellation.
- Themed conflict resolution for pastes and transfers: replace, skip, or keep
  both, decided per item before the operation runs.

### Changed

- Native file operations no longer show Windows-owned dialogs. Shell progress
  windows, delete confirmations, conflict prompts, and error popups are
  replaced by Lumina's dialogs and in-app error messages, while Recycle Bin
  deletes and File Explorer's undo history keep working.
- Deleting always asks for confirmation inside Lumina, including on managed
  native folders.
- File-operation payloads stream over stdin, so large multi-file selections no
  longer risk the Windows command-line length limit.
- The transfer-conflict dialog is fully localized in English and Simplified
  Chinese instead of using fixed Chinese strings.

### Known limitations

- Because Windows confirmation prompts are suppressed, items too large for the
  Recycle Bin are deleted permanently without an extra size warning.

## [1.1.0] - 2026-07-11

### Added

- Automatic GitHub Releases update checks for packaged builds, including an
  in-app version status, user-approved NSIS downloads, progress, and restart.
- Portable-build update notifications that open the official manual download.
- Simplified Chinese README with matching download, development, and release
  guidance.

### Changed

- Draft releases now include `latest.yml` and the NSIS differential blockmap so
  updates become visible only after the draft is manually published.
- Public READMEs now use a product-focused bilingual layout, while version-neutral
  maintainer release steps live in `docs/releasing.md`.

## [1.0.0] - 2026-07-10

### Added

- Native Windows folder selection and filesystem operations through a sandboxed
  Electron bridge.
- Tag-oriented file organization using leading filename groups, with import and
  export compatible with TagSpaces-style data.
- Image and Windows Shell video thumbnails, recursive search, sorting, multi-select,
  keyboard navigation, and file history.
- English and Simplified Chinese interfaces, appearance controls, custom wallpapers,
  and configurable liquid-glass effects.
- NSIS installer and portable Windows x64 distributions.

### Security

- Renderer context isolation with Node.js integration disabled.
- Explicit IPC handlers that validate operations against user-selected folder roots.

### Known limitations

- Windows binaries are not digitally signed and may trigger SmartScreen warnings.
- Updates are downloaded manually from GitHub Releases; automatic updates are not
  included.

[Unreleased]: https://github.com/FelixHenrikChristian/Lumina/compare/v2.0.2...HEAD
[2.0.2]: https://github.com/FelixHenrikChristian/Lumina/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/FelixHenrikChristian/Lumina/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/FelixHenrikChristian/Lumina/compare/v1.2.2...v2.0.0
[1.2.2]: https://github.com/FelixHenrikChristian/Lumina/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/FelixHenrikChristian/Lumina/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/FelixHenrikChristian/Lumina/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/FelixHenrikChristian/Lumina/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/FelixHenrikChristian/Lumina/releases/tag/v1.0.0
