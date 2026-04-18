# Changelog

## 0.2.1 (2026-04-18)

### Fixed
- Archive files now keep normal `Enter` behavior and insert the archive path. Use `F3` to browse supported archives.

## 0.2.0 (2026-04-18)

### Added
- **Archive browser** — F3 on a `.zip`, `.tar`, `.tar.gz`, or `.tgz` file opens an archive browsing mode with cyan-colored UI. Enter on the archive itself still inserts the archive path.
- **Extract confirmation** — First extract prompts with Yes/Always/No. "Always" persists across sessions.
- Extracted archive files persist under the system temp directory so inserted paths remain usable after Commander closes.

## 0.1.0 (2026-04-17)

### Added
- **F3 file viewer** — Full-screen text viewer for text files, hex viewer for binary files.
- **Reactive search** — Ctrl+F in viewer highlights matches as you type. n/b for next/prev with wrap-around.
- **Configurable path format** — P cycles between `@"$PATH"`, `"$PATH"`, `$PATH`. Persisted.
- **Shift+Tab** — Reverse pane cycling.
- **Macro pane toggle** — Shift+M shows/hides macro pane. Macros still fire when hidden. Persisted.
- **Session persistence** — Last navigated directory and focused pane restored on reopen.
- **Text extensions in settings** — Editable list of text file extensions in `~/.dis-cli-settings.json`.
- **Postinstall check** — Friendly error message if node-pty fails to build.
- MIT license.

### Fixed
- Invisible borders and footer text on dark terminals (gray to white).
- I and P hotkeys now require Shift (capital only).
- Cursor artifact after closing search bar.

### Changed
- Published as `@ittaigolde/neco` on npm.
- Removed unused `cowsay` dependency.

## 0.0.1 (2026-04-11)

- Initial prototype: PTY wrapper, Commander overlay, file browser, macros, favorites.
- macOS Option key compatibility (Meta and character modes).
- Terminal title indicator.
- Cross-platform support (macOS, Linux, Windows).
