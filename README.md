# NECO — Neural Commander

```
      ░█▄░█░█▀▀░█▀▀░█▀█
      ░█░▀█░█▀▀░█░░░█░█
      ░▀░░▀░▀▀▀░▀▀▀░▀▀▀

           (￣^￣)ゞ
      STANDING BY, SIR.
```

NECO wraps any CLI with a file explorer and hotkey macros. You run your tool inside it, and it stays out of your way until you need it.

---

## The problem it solves

Modern CLI tools — AI assistants, code generators, dev servers — often need file paths as input. You find yourself typing `/Users/you/projects/thing/src/components/SomeDeepFile.tsx` from memory, or switching to Finder, copying a path, switching back, pasting. Repeatedly.

NECO intercepts your terminal input, listens for a hotkey, and overlays a file browser on top of whatever is running. You pick a file, it inserts the path at your cursor, and the overlay disappears. The underlying tool never knew anything happened.

As a secondary trick, NECO lets you record macros — sequences of keystrokes including special keys, timing, and even calls to other macros — and replay them with a single key combination.

---

## Installation

```bash
git clone <repo>
cd neco
npm install
npm link        # makes `neco` available globally
```

Requires Node.js. Uses `node-pty` for PTY wrapping and `blessed` for the TUI overlay.

---

## Usage

```bash
neco <command> [args...]
```

```bash
neco claude               # wrap Claude CLI
neco claude --resume      # flags pass through normally
neco npm run dev          # works with anything
neco                      # wraps your default shell ($SHELL)
```

NECO spawns the command in a PTY, proxies all input and output, and listens for its hotkeys. From the perspective of the wrapped tool, it is running in a normal terminal. From your perspective, you have a file browser and macros.

---

## Hotkeys

| Key | Action |
|-----|--------|
| `Opt+1` | Open Commander (file explorer + macro editor) |
| `Opt+2..9` | Run macro |

> **Key naming:** Throughout this document, `Opt` refers to the Option key on macOS. On Linux, this is the `Alt` key. On Windows, it is `Ctrl`.

On macOS, NECO handles both Option-as-Meta terminals (`\x1b2`) and Option-as-character terminals (`™`, `£`, etc.) without requiring any terminal configuration changes.

---

## The Commander

Press `Opt+1` to open the overlay. Press `Esc` or `q` to close it.

```
┌─ Navigation ──────────┐ ┌─ Files ─────────────────────────────────┐
│ ┌─ Directories ──────┐│ │ Name               SIZE  CRE       UPD  │
│ │ ..                 ││ │ README.md           4K   Apr 12 26  ...  │
│ │ src                ││ │ package.json        1K   Mar 01 26  ...  │
│ │ node_modules       ││ │ dis-cli.js         12K   Mar 01 26  ...  │
│ └────────────────────┘│ │                                          │
│ ┌─ Favorites ────────┐│ │  N:Name  S:Size  C:CRE  U:UPD  O:Open  │
│ │ ~/Downloads        ││ └─────────────────────────────────────────┘
│ │ ~/projects         ││
│ └────────────────────┘│
└───────────────────────┘
┌─ Macros ──────────────────────────────────────────────────────────┐
│ Opt-2: (empty)   Opt-3: (empty)   Opt-4: @"~/projects/neco"  ... │
└───────────────────────────────────────────────────────────────────┘
```

### Navigation

- `D` / `F` / `M` — jump to Directories, Favorites, or Macros pane
- `Tab` — cycle through panes
- Arrow keys / `j` `k` — move selection
- `Enter` on a file — inserts `@"full/path/to/file"` into the wrapped CLI and closes the overlay
- `Enter` on a directory — navigates into it

### File pane

Files are shown with size (B/K/M/G) and dates. When the file pane is focused:

- `N` / `S` / `C` / `U` — sort by name, size, creation date, or updated date
- Press the same key again to toggle ascending/descending
- `O` — open the file in Finder (macOS), Explorer (Windows), or your file manager (Linux) without closing Commander

Sort preference persists between sessions.

### Favorites

`F2` toggles the current directory as a favorite. Useful for projects you navigate to often.

### 🫡 Indicator

Press `I` to toggle a 🫡 prefix in your terminal tab/window title while NECO is running. Helps when you have many terminal tabs open and forget which one has NECO in it. On by default. State persists.

---

## Macros

A macro is a sequence of text and special tokens assigned to `Opt+2` through `Opt+9`. Press the key combination to replay it.

### Setting a macro

Inside Commander, navigate to a file or directory and press `Opt+2..9` — this assigns `@"path"` to that slot. Or go to the Macros pane and press `Enter` to edit one directly.

### Macro syntax

Plain text is typed as-is. Special tokens:

| Token | Action |
|-------|--------|
| `<enter>` | Press Enter |
| `<tab>` | Press Tab |
| `<esc>` | Press Escape |
| `<up>` `<down>` `<left>` `<right>` | Arrow keys |
| `<opt-2>` .. `<opt-9>` | Run another macro (nestable, max depth 5) |
| `<wait 3>` | Wait 3 seconds |
| `<typing-start>` | Enable character-by-character typing at ~60ms/char |
| `<typing-end>` | Disable typing simulation |
| `\<enter>` | Type the literal text `<enter>` |

### Example macros

```
# Open a specific project in Claude and resume the last session
cd ~/projects/myapp<enter>claude --resume<enter>

# Type a common prompt slowly (looks more natural in some tools)
<typing-start>Please review the following file for issues:<typing-end><enter>

# Chain macros: macro 2 runs macro 3, then adds context
<opt-3>Here is the file I mentioned above.
```

---

## Use cases

**AI CLI assistants** (Claude, Copilot CLI, etc.) — The primary motivation. Instead of typing or pasting file paths into your AI conversation, you navigate to the file and press Enter. The path appears at your cursor. No terminal switching required.

**Long-running dev servers** — Wrap `npm run dev` or similar. Your terminal is occupied, but you can still drop into the file browser or fire a macro without interrupting the process.

**Repetitive workflows** — If you find yourself typing the same sequence of commands with minor variations, record it as a macro with a path placeholder. One key combination, done.

**Context switching** — The 🫡 title indicator makes it easy to spot the NECO terminal among a stack of tabs, which matters more than it sounds once you have ten of them open at 11pm.

---

## Platform notes

- **macOS** — Full support. Works with both "Option as Meta" and "Option as character" terminal configurations.
- **Linux** — Full support. "Open in explorer" uses `xdg-open`.
- **Windows** — Full support via Win32 extended input mode. "Open in explorer" uses `explorer /select,`.

---

## Technical notes

NECO uses `node-pty` to spawn the wrapped command in a pseudoterminal, which means the child process behaves exactly as it would in a real terminal — colors, cursor movement, raw mode, everything. The file browser overlay is rendered using `blessed` on the host terminal, switching to the alternate screen buffer and back.

Hotkeys are intercepted by watching raw stdin before it reaches the PTY. The wrapped process never sees `Opt+1` — it only sees what NECO decides to forward.

Settings (favorites, macros, sort preferences, indicator state) are stored in `~/.dis-cli-settings.json`.

---

*Neural Commander. Because your terminal deserved a co-pilot.*
