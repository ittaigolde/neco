const blessed = require('blessed');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');
const tar = require('tar');

const SETTINGS_FILE = path.join(os.homedir(), '.dis-cli-settings.json');
const MOD_KEY = process.platform === 'win32' ? 'Alt' : 'Opt';
// macOS Option+2..9 in terminals with Option key set to Normal (not Meta/ESC)
const MAC_OPT_KEYS = { '™': 2, '£': 3, '¢': 4, '∞': 5, '§': 6, '¶': 7, '•': 8, 'ª': 9 };
const DEFAULT_TEXT_EXTENSIONS = [
  '.txt', '.md', '.mdx', '.js', '.ts', '.jsx', '.tsx', '.json', '.yml', '.yaml',
  '.xml', '.html', '.css', '.scss', '.sh', '.bash', '.zsh', '.py', '.rb', '.go',
  '.rs', '.c', '.cpp', '.h', '.java', '.toml', '.ini', '.cfg', '.conf', '.env',
  '.log', '.csv', '.sql', '.graphql', '.vue', '.svelte', '.astro', '.lock',
  '.mjs', '.cjs', '.bat', '.cmd', '.ps1', '.php', '.pl', '.swift', '.kt',
  '.gradle', '.makefile', '.dockerfile', '.gitignore', '.editorconfig'
];
const MAX_VIEW_SIZE = 1024 * 1024; // 1MB
const NECO_TEMP_DIR = path.join(os.tmpdir(), 'neco-extract');

const VALID_MACRO_TOKENS = new Set([
  '<enter>', '<tab>', '<esc>',
  '<up>', '<down>', '<left>', '<right>',
  '<typing-start>', '<typing-end>',
  '<alt-1>', '<alt-2>', '<alt-3>', '<alt-4>', '<alt-5>', '<alt-6>', '<alt-7>', '<alt-8>', '<alt-9>',
  '<opt-1>', '<opt-2>', '<opt-3>', '<opt-4>', '<opt-5>', '<opt-6>', '<opt-7>', '<opt-8>', '<opt-9>'
]);

function formatSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) return `${Math.ceil(bytes / (1024 * 1024 * 1024))}G`;
  if (bytes >= 1024 * 1024) return `${Math.ceil(bytes / (1024 * 1024))}M`;
  if (bytes >= 1024) return `${Math.ceil(bytes / 1024)}K`;
  return `${bytes}B`;
}

function formatDate(date) {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const m = months[date.getMonth()];
  const d = String(date.getDate()).padStart(2, ' ');
  const y = String(date.getFullYear()).slice(2);
  return `${m} ${d} ${y}`;
}

function openInExplorer(fullPath) {
  try {
    if (process.platform === 'darwin') {
      spawn('open', ['-R', fullPath], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'win32') {
      spawn('explorer', ['/select,', fullPath.replace(/\//g, '\\')], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [path.dirname(fullPath)], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) {}
}

function normalizeArchivePath(entryPath) {
  const normalized = entryPath.replace(/\\/g, '/').replace(/^[a-zA-Z]:/, '').replace(/^\/+/, '');
  const parts = [];
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return null;
    parts.push(part);
  }
  return parts.length ? parts.join('/') : null;
}

function archiveTempRoot(archivePath) {
  const stat = fs.statSync(archivePath);
  const key = `${path.resolve(archivePath)}:${stat.size}:${stat.mtimeMs}`;
  const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
  const name = path.basename(archivePath).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return path.join(NECO_TEMP_DIR, `${name}-${hash}`);
}

class CommanderUI {
  constructor(onSelect, onCancel, invocationCwd) {
    this.onSelect = onSelect;
    this.onCancel = onCancel;

    const settings = this.loadSettings();
    this.cwd = (settings.lastCwd && fs.existsSync(settings.lastCwd)) ? settings.lastCwd
      : (invocationCwd && fs.existsSync(invocationCwd)) ? invocationCwd
      : process.cwd();
    this.favorites = settings.favorites || this.getDefaultFavorites();
    this.lastActivePane = settings.lastActivePane || 'dir';
    this.macros = settings.macros || {};
    this.showIndicator = settings.showIndicator !== undefined ? settings.showIndicator : true;
    this.fileSort = settings.fileSort || { col: 'name', dir: 'asc' };
    this.pathFormat = settings.pathFormat || '@"$PATH"';
    this.showMacros = settings.showMacros !== undefined ? settings.showMacros : true;
    this.textExtensions = new Set(settings.textExtensions || DEFAULT_TEXT_EXTENSIONS);
    this.fileEntries = [];
    this.editingMacro = false;
    this._closingEditor = false;
    this.helpPopup = null;
    this.confirmPopup = null;
    this.viewerPopup = null;
    this.viewerScrollDelta = 0;
    this.viewerScrollScheduled = false;
    this.archiveMode = false;
    this.archiveFile = null;
    this.archiveCwd = '/';
    this.archiveTree = null;
    this.archiveListEntries = [];
    this.autoExtractArchive = settings.autoExtractArchive || false;

    this.screen = blessed.screen({
      smartCSR: true,
      title: 'NECO - Neural Commander',
      fullUnicode: true
    });
    this.keepNativeCursorHidden();

    this.createLayout();
    this.setupEvents();
    this.updateDirectoryList();
    this.updateFavoritesList();
    this.updateMacroDisplay();
    this.applyMacroVisibility();

    this.focusPane(this.lastActivePane);

    this.updatePaneLabels();
    this.updateFooter();
  }

  keepNativeCursorHidden() {
    const render = this.screen.render.bind(this.screen);
    this.screen.render = (...args) => {
      this.screen.program.hideCursor();
      const result = render(...args);
      this.screen.program.hideCursor();
      return result;
    };
    this.screen.program.hideCursor();
  }

  loadSettings() {
    if (fs.existsSync(SETTINGS_FILE)) {
      try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); } catch (e) { return {}; }
    }
    return {};
  }

  saveSettings() {
    const settings = {
      lastCwd: this.cwd,
      favorites: this.favorites,
      lastActivePane: this.getFocusedPaneName(),
      macros: this.macros,
      showIndicator: this.showIndicator,
      fileSort: this.fileSort,
      pathFormat: this.pathFormat,
      showMacros: this.showMacros,
      textExtensions: [...this.textExtensions],
      autoExtractArchive: this.autoExtractArchive
    };
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  }

  getFocusedPaneName() {
    const focused = this.screen.focused;
    if (focused === this.favList) return 'fav';
    if (focused === this.macroList) return 'macro';
    if (focused === this.fileList) return 'file';
    return 'dir';
  }

  focusPane(name) {
    if (name === 'fav') this.favList.focus();
    else if (name === 'macro') this.macroList.focus();
    else if (name === 'file') this.fileList.focus();
    else this.dirList.focus();
  }

  switchToPane(name) {
    this.focusPane(name);
    this.updatePaneLabels();
  }

  getPaneOrder() {
    return this.showMacros ? ['dir', 'file', 'macro', 'fav'] : ['dir', 'file', 'fav'];
  }

  applyMacroVisibility() {
    if (this.showMacros) {
      this.macroPane.show();
      this.mainContainer.height = '60%';
    } else {
      if (this.getFocusedPaneName() === 'macro') this.switchToPane('dir');
      this.macroPane.hide();
      this.mainContainer.height = '100%-1';
    }
    this.screen.render();
  }

  readArchiveEntries(fullPath, type) {
    const entries = [];
    if (type === 'zip') {
      const zip = new AdmZip(fullPath);
      for (const entry of zip.getEntries()) {
        const normalizedPath = normalizeArchivePath(entry.entryName);
        if (!normalizedPath) continue;
        entries.push({
          path: normalizedPath,
          isDirectory: entry.isDirectory,
          size: entry.header.size,
          time: entry.header.time
        });
      }
    } else if (type === 'tar') {
      tar.list({
        file: fullPath,
        sync: true,
        onReadEntry: (entry) => {
          const normalizedPath = normalizeArchivePath(entry.path);
          if (!normalizedPath) return;
          if (entry.type !== 'File' && entry.type !== 'Directory') return;
          entries.push({
            path: normalizedPath,
            isDirectory: entry.type === 'Directory',
            size: entry.size || 0,
            time: entry.mtime || new Date(0)
          });
        }
      });
    }
    return entries;
  }

  buildArchiveTree(entries) {
    const tree = { dirs: new Set(), files: [] };
    for (const entry of entries) {
      let p = entry.path;
      if (p.startsWith('/')) p = p.slice(1);
      if (p.endsWith('/')) p = p.slice(0, -1);
      if (entry.isDirectory) {
        tree.dirs.add(p);
        // Also add parent dirs
        const parts = p.split('/');
        for (let i = 1; i < parts.length; i++) {
          tree.dirs.add(parts.slice(0, i).join('/'));
        }
      } else {
        tree.files.push({ path: p, size: entry.size, time: entry.time });
        // Add parent dirs implied by file path
        const parts = p.split('/');
        for (let i = 1; i < parts.length; i++) {
          tree.dirs.add(parts.slice(0, i).join('/'));
        }
      }
    }
    return {
      dirs: [...tree.dirs].sort((a, b) => a.localeCompare(b)),
      files: tree.files.sort((a, b) => a.path.localeCompare(b.path))
    };
  }

  getArchiveContentsAt(archivePath) {
    let prefix = archivePath === '/' ? '' : archivePath.replace(/^\//, '');
    const dirs = new Set();
    const files = [];

    for (const d of this.archiveTree.dirs) {
      if (prefix && !d.startsWith(prefix + '/')) continue;
      if (!prefix && d.includes('/')) {
        dirs.add(d.split('/')[0]);
        continue;
      }
      const relative = prefix ? d.slice(prefix.length + 1) : d;
      if (!relative || relative.includes('/')) {
        if (relative && !prefix) continue;
        if (relative && relative.includes('/')) {
          dirs.add(relative.split('/')[0]);
        }
        continue;
      }
      dirs.add(relative);
    }

    for (const f of this.archiveTree.files) {
      if (prefix && !f.path.startsWith(prefix + '/')) continue;
      const relative = prefix ? f.path.slice(prefix.length + 1) : f.path;
      if (!relative) continue;
      if (relative.includes('/')) {
        dirs.add(relative.split('/')[0]);
        continue;
      }
      files.push({ name: relative, size: f.size, time: f.time, fullPath: f.path });
    }

    files.sort((a, b) => a.name.localeCompare(b.name));
    return { dirs: [...dirs].sort((a, b) => a.localeCompare(b)), files };
  }

  enterArchiveMode(fullPath) {
    const type = this.isArchiveFile(path.basename(fullPath));
    if (!type) return;

    let entries;
    try { entries = this.readArchiveEntries(fullPath, type); }
    catch (e) {
      this.showViewerMessage(`Failed to read archive: ${e.message}`);
      return;
    }

    this.archiveMode = true;
    this.archiveFile = fullPath;
    this.archiveType = type;
    this.archiveCwd = '/';
    this.archiveTree = this.buildArchiveTree(entries);

    // Hide left pane, expand file pane
    this.leftPane.hide();
    this.filePane.left = 0;
    this.filePane.width = '100%';
    if (this.showMacros) this.macroPane.hide();
    this.mainContainer.height = '100%-1';

    // Set archive visual style
    this.filePane.style.border.fg = 'cyan';
    this.filePane.style.bg = undefined;

    this.navigateArchive('/');
    this.fileList.focus();
    this.updateArchiveFooter();
    this.screen.render();
  }

  exitArchiveMode() {
    if (!this.archiveMode) return;

    this.archiveMode = false;
    this.archiveFile = null;
    this.archiveType = null;
    this.archiveCwd = '/';
    this.archiveTree = null;
    this.archiveListEntries = [];

    // Restore layout
    this.leftPane.show();
    this.filePane.left = '40%';
    this.filePane.width = '60%';
    this.applyMacroVisibility();

    // Restore normal style
    this.filePane.style.border.fg = 'white';

    this.updateDirectoryList();
    this.updatePaneLabels();
    this.updateFooter();
    this.dirList.focus();
    this.screen.render();
  }

  navigateArchive(archivePath) {
    this.archiveCwd = archivePath;
    const contents = this.getArchiveContentsAt(archivePath);

    const archiveName = path.basename(this.archiveFile);
    const displayPath = archivePath === '/' ? '/' : '/' + archivePath.replace(/^\//, '');
    this.filePane.setLabel(` Archive: ${archiveName} > ${displayPath} `);

    // Show dirs and files in the file list
    const items = [];
    const listEntries = [];
    if (archivePath !== '/') {
      items.push('[DIR]  ../');
      listEntries.push({ type: 'parent' });
    }
    for (const d of contents.dirs) {
      items.push(`[DIR]  ${d}/`);
      listEntries.push({ type: 'dir', name: d });
    }
    for (const f of contents.files) {
      items.push(`       ${f.name}  (${formatSize(f.size)})`);
      listEntries.push({ type: 'file', file: f });
    }

    this.fileList.setItems(items);
    this.fileHeader.setContent('{bold}Archive contents{/bold}');
    this.archiveListEntries = listEntries;
    this.screen.render();
  }

  updateArchiveFooter() {
    this.footer.setContent(
      ` {bold}Enter{/bold}: Open/Extract | {bold}F3{/bold}: View | {bold}Esc{/bold}: Exit archive | extracted files persist in temp`
    );
    this.screen.render();
  }

  extractArchiveFile(entryPath) {
    const safeEntryPath = normalizeArchivePath(entryPath);
    if (!safeEntryPath) return null;

    const root = archiveTempRoot(this.archiveFile);
    const destPath = path.join(root, ...safeEntryPath.split('/'));
    if (fs.existsSync(destPath)) return destPath;

    fs.mkdirSync(path.dirname(destPath), { recursive: true });

    if (this.archiveType === 'zip') {
      const zip = new AdmZip(this.archiveFile);
      const entry = zip.getEntries().find((candidate) => normalizeArchivePath(candidate.entryName) === safeEntryPath);
      if (!entry) return null;
      fs.writeFileSync(destPath, entry.getData());
    } else if (this.archiveType === 'tar') {
      fs.mkdirSync(root, { recursive: true });
      tar.extract({
        file: this.archiveFile,
        cwd: root,
        sync: true,
        filter: (entryName, entry) => {
          return entry.type === 'File' && normalizeArchivePath(entryName) === safeEntryPath;
        }
      });
      if (!fs.existsSync(destPath)) return null;
    }
    return destPath;
  }

  handleArchiveSelect(index) {
    const selected = this.archiveListEntries[index];
    if (!selected) return;

    if (selected.type === 'parent') {
      if (this.archiveCwd === '/') {
        this.exitArchiveMode();
      } else {
        const parts = this.archiveCwd.replace(/^\//, '').split('/');
        parts.pop();
        this.navigateArchive(parts.length ? parts.join('/') : '/');
      }
      return;
    }

    if (selected.type === 'dir') {
      const newPath = this.archiveCwd === '/'
        ? selected.name
        : this.archiveCwd.replace(/^\//, '') + '/' + selected.name;
      this.navigateArchive(newPath);
      return;
    }

    if (selected.type !== 'file') return;
    const file = selected.file;

    const doExtractAndInsert = () => {
      const tempPath = this.extractArchiveFile(file.fullPath);
      if (!tempPath) {
        this.showViewerMessage('Failed to extract file.');
        return;
      }
      const formatted = this.pathFormat.replace('$PATH', tempPath);
      this.saveSettings();
      this.archiveMode = false;
      this.screen.destroy();
      this.onSelect(formatted);
    };

    if (this.autoExtractArchive) {
      doExtractAndInsert();
    } else {
      this.showArchiveExtractConfirm(file.name, (answer) => {
        if (answer === 'always') {
          this.autoExtractArchive = true;
          this.saveSettings();
          doExtractAndInsert();
        } else if (answer === 'yes') {
          doExtractAndInsert();
        }
      });
    }
  }

  showArchiveExtractConfirm(filename, callback) {
    if (this.confirmPopup) return;
    const previousFocus = this.screen.focused;
    const msg = `Extract "${filename}" to temp and insert path?`;
    const popup = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '72%',
      height: 7,
      border: 'line',
      label: ' Extract ',
      tags: true,
      keyable: true,
      style: { border: { fg: 'cyan' } },
      content: `${msg}\n\n{bold}Y{/bold}: Yes   {bold}A{/bold}: Always (don't ask again)   {bold}N/Esc{/bold}: Cancel`
    });

    let closed = false;
    const cleanup = (answer) => {
      if (closed) return;
      closed = true;
      this.screen.program.input.removeListener('data', onRawData);
      popup.destroy();
      this.confirmPopup = null;
      if (answer) {
        callback(answer);
      } else {
        if (previousFocus && !previousFocus.detached) previousFocus.focus();
        this.screen.render();
      }
    };

    const onRawData = (data) => {
      const ch = data.toString('utf8').toLowerCase();
      if (ch === 'y' || ch === '\r' || ch === '\n') cleanup('yes');
      else if (ch === 'a') cleanup('always');
      else if (ch === 'n' || ch === '\x1b') cleanup(null);
    };

    this.confirmPopup = popup;
    this.confirmPopup._cleanup = cleanup;
    this.screen.program.input.on('data', onRawData);
    popup.focus();
    this.screen.render();
  }

  handleArchiveF3(index) {
    const selected = this.archiveListEntries[index];
    if (!selected || selected.type !== 'file') return;
    const file = selected.file;

    const tempPath = this.extractArchiveFile(file.fullPath);
    if (!tempPath) {
      this.showViewerMessage('Failed to extract file.');
      return;
    }
    this.showFileViewer(tempPath);
  }

  isArchiveFile(filename) {
    const name = filename.toLowerCase();
    if (name.endsWith('.tar.gz')) return 'tar';
    const ext = path.extname(name);
    if (ext === '.zip') return 'zip';
    if (ext === '.tar') return 'tar';
    if (ext === '.tgz') return 'tar';
    if (ext === '.gz' && name.endsWith('.tar.gz')) return 'tar';
    return null;
  }

  isTextFile(filename) {
    const ext = path.extname(filename).toLowerCase();
    if (this.textExtensions.has(ext)) return true;
    const base = path.basename(filename).toLowerCase();
    return ['makefile', 'dockerfile', '.gitignore', '.editorconfig', 'license', 'readme'].includes(base);
  }

  formatHex(buf) {
    const lines = [];
    const bytesPerLine = 16;
    for (let offset = 0; offset < buf.length; offset += bytesPerLine) {
      const slice = buf.slice(offset, offset + bytesPerLine);
      const addr = offset.toString(16).padStart(8, '0');
      const hexParts = [];
      for (let i = 0; i < bytesPerLine; i++) {
        if (i < slice.length) {
          hexParts.push(slice[i].toString(16).padStart(2, '0'));
        } else {
          hexParts.push('  ');
        }
      }
      const hex = hexParts.slice(0, 8).join(' ') + '  ' + hexParts.slice(8).join(' ');
      const ascii = Array.from(slice).map(b => (b >= 0x20 && b <= 0x7e) ? String.fromCharCode(b) : '.').join('');
      lines.push(`${addr}  ${hex}  ${ascii}`);
    }
    return lines.join('\n');
  }

  showFileViewer(fullPath) {
    if (this.viewerPopup) return;

    const filename = path.basename(fullPath);
    let stat;
    try { stat = fs.statSync(fullPath); } catch (e) { return; }

    if (stat.size > MAX_VIEW_SIZE) {
      this.showViewerMessage(`File too large to view (${formatSize(stat.size)}). Max: 1M`);
      return;
    }

    let content;
    if (!this.isTextFile(filename)) {
      let buf;
      try { buf = fs.readFileSync(fullPath); } catch (e) { return; }
      content = this.formatHex(buf);
      this.viewerIsHex = true;
    } else {
      try { content = fs.readFileSync(fullPath, 'utf8'); } catch (e) { return; }
      this.viewerIsHex = false;
    }

    const previousFocus = this.screen.focused;

    this.viewerPopup = blessed.box({
      parent: this.screen,
      top: 0,
      left: 0,
      width: '100%',
      height: '100%-1',
      border: 'line',
      label: ` File Viewer: ${filename} `,
      tags: true,
      style: { border: { fg: 'cyan' } }
    });

    this.viewerContent = blessed.box({
      parent: this.viewerPopup,
      top: 0,
      left: 0,
      width: '100%-2',
      height: '100%-4',
      scrollable: true,
      alwaysScroll: true,
      keys: true,
      ignoreKeys: true,
      vi: true,
      mouse: true,
      tags: true,
      scrollbar: { ch: ' ', style: { bg: 'cyan' } },
      content: ''
    });

    this.viewerFooter = blessed.box({
      parent: this.viewerPopup,
      bottom: 0,
      left: 0,
      width: '100%-2',
      height: 1,
      tags: true,
      style: { fg: 'white' },
      content: ' {bold}↑/↓/PgUp/PgDn{/bold}: scroll | {bold}Ctrl+F{/bold}: find | {bold}Esc/q{/bold}: close'
    });

    this.viewerPopup._previousFocus = previousFocus;
    this.viewerSearch = null;
    this.viewerSearchTerm = '';
    this.viewerMatches = [];
    this.viewerMatchIndex = -1;
    this.viewerScrollDelta = 0;
    this.viewerScrollScheduled = false;
    this.viewerRawContent = content;
    this.viewerEscapedContent = content.replace(/[{}]/g, (m) => m === '{' ? '{open}' : '{close}');
    this.viewerContent.setContent(this.viewerEscapedContent);

    this.viewerContent.focus();
    this.screen.render();
  }

  queueViewerScroll(delta) {
    if (!this.viewerContent || this.viewerSearch) return;
    this.viewerScrollDelta += delta;
    if (this.viewerScrollScheduled) return;
    this.viewerScrollScheduled = true;
    setTimeout(() => {
      this.viewerScrollScheduled = false;
      if (!this.viewerContent || !this.viewerScrollDelta) return;
      const nextDelta = this.viewerScrollDelta;
      this.viewerScrollDelta = 0;
      this.viewerContent.scroll(nextDelta);
      this.screen.render();
    }, 16);
  }

  getViewerPageSize() {
    if (!this.viewerContent) return 1;
    const coords = this.viewerContent._getCoords && this.viewerContent._getCoords();
    if (coords) return Math.max(1, coords.yl - coords.yi - 1);
    if (typeof this.viewerContent.height === 'number') return Math.max(1, this.viewerContent.height - 1);
    return Math.max(1, this.screen.height - 6);
  }

  scrollViewerTo(position) {
    if (!this.viewerContent || this.viewerSearch) return;
    this.viewerScrollDelta = 0;
    this.viewerContent.scrollTo(position);
    this.screen.render();
  }

  showViewerMessage(msg) {
    const popup = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: msg.length + 6,
      height: 5,
      border: 'line',
      tags: true,
      style: { border: { fg: 'red' } },
      content: `\n ${msg}`
    });
    this.screen.render();
    setTimeout(() => { popup.destroy(); this.screen.render(); }, 2000);
  }

  closeFileViewer() {
    if (!this.viewerPopup) return;
    const previousFocus = this.viewerPopup._previousFocus;
    this.viewerPopup.destroy();
    this.viewerPopup = null;
    this.viewerContent = null;
    this.viewerFooter = null;
    this.viewerSearch = null;
    this.viewerScrollDelta = 0;
    this.viewerScrollScheduled = false;
    this.viewerRawContent = null;
    this.viewerIsHex = false;
    this.viewerEscapedContent = null;
    if (previousFocus && !previousFocus.detached) previousFocus.focus();
    this.screen.render();
  }

  openViewerSearch() {
    if (!this.viewerPopup || this.viewerSearch) return;
    this.screen.program.hideCursor();

    this.viewerSearch = blessed.box({
      parent: this.viewerPopup,
      bottom: 1,
      left: 0,
      width: '100%-2',
      height: 1,
      tags: true
    });

    let value = this.viewerSearchTerm || '';
    let cursor = value.length;

    const escapeTags = (text) => text.replace(/[{}]/g, (m) => m === '{' ? '{open}' : '{close}');

    const renderInput = () => {
      const before = value.slice(0, cursor);
      const current = value[cursor] || ' ';
      const after = value.slice(cursor + 1);
      this.viewerSearch.setContent(` Find: ${escapeTags(before)}{inverse}${escapeTags(current)}{/inverse}${escapeTags(after)}`);
      this.screen.render();
    };

    const closeSearch = () => {
      if (this.viewerSearch) {
        this.screen.program.input.removeListener('data', onRawSearchData);
        this.viewerSearch.destroy();
        this.viewerSearch = null;
        if (this.viewerContent) this.viewerContent.focus();
        this.screen.program.hideCursor();
        this.screen.render();
        this.screen.program.hideCursor();
      }
    };

    const updateSearch = () => {
      this.viewerSearchTerm = value;
      this.viewerMatches = [];
      this.viewerMatchIndex = -1;
      if (!value || !this.viewerRawContent) {
        this.viewerContent.setContent(this.viewerEscapedContent || '');
        this.updateViewerSearchFooter();
        this.screen.render();
        return;
      }

      const lines = this.viewerRawContent.split('\n');
      const term = value.toLowerCase();
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(term)) {
          this.viewerMatches.push(i);
        }
      }

      if (this.viewerMatches.length > 0) {
        this.viewerMatchIndex = 0;
        this.scrollToMatch();
      }
      this.highlightMatches();
    };

    const onRawSearchData = (data) => {
      const text = data.toString('utf8');
      if (text === '\r' || text === '\n') { closeSearch(); return; }
      if (text === '\x1b') {
        this.viewerSearchTerm = '';
        this.viewerMatches = [];
        this.viewerMatchIndex = -1;
        this.viewerContent.setContent(this.viewerEscapedContent || '');
        this.updateViewerSearchFooter();
        closeSearch();
        return;
      }
      if (text === '\x7f' || text === '\b') {
        if (cursor > 0) { value = value.slice(0, cursor - 1) + value.slice(cursor); cursor--; }
      } else if (text >= ' ' && text.length === 1) {
        value = value.slice(0, cursor) + text + value.slice(cursor);
        cursor++;
      }
      renderInput();
      updateSearch();
    };

    this.screen.program.input.on('data', onRawSearchData);
    renderInput();
    this.screen.program.hideCursor();
  }

  scrollToMatch() {
    if (!this.viewerContent || this.viewerMatches.length === 0) return;
    const line = this.viewerMatches[this.viewerMatchIndex];
    this.viewerContent.scrollTo(line);
    this.updateViewerSearchFooter();
    this.screen.render();
  }

  updateViewerSearchFooter() {
    if (!this.viewerFooter) return;
    if (this.viewerMatches.length > 0) {
      this.viewerFooter.setContent(
        ` {bold}n{/bold}: next | {bold}b{/bold}: prev | Match ${this.viewerMatchIndex + 1}/${this.viewerMatches.length} for "${this.viewerSearchTerm}" | {bold}Ctrl+F{/bold}: new search | {bold}Esc/q{/bold}: close`
      );
    } else if (this.viewerSearchTerm) {
      this.viewerFooter.setContent(
        ` No matches for "${this.viewerSearchTerm}" | {bold}Ctrl+F{/bold}: new search | {bold}Esc/q{/bold}: close`
      );
    }
  }

  highlightMatches() {
    if (!this.viewerContent || !this.viewerRawContent) return;
    if (!this.viewerSearchTerm || this.viewerMatches.length === 0) {
      this.viewerContent.setContent(this.viewerEscapedContent);
      this.updateViewerSearchFooter();
      this.screen.render();
      return;
    }

    const term = this.viewerSearchTerm;
    const lines = this.viewerRawContent.split('\n');
    const escapeTags = (text) => text.replace(/[{}]/g, (m) => m === '{' ? '{open}' : '{close}');
    const highlighted = lines.map((line) => {
      const lowerLine = line.toLowerCase();
      const lowerTerm = term.toLowerCase();
      let result = '';
      let pos = 0;
      let idx;
      while ((idx = lowerLine.indexOf(lowerTerm, pos)) !== -1) {
        result += escapeTags(line.slice(pos, idx));
        result += `{inverse}${escapeTags(line.slice(idx, idx + term.length))}{/inverse}`;
        pos = idx + term.length;
      }
      result += escapeTags(line.slice(pos));
      return result;
    }).join('\n');

    this.viewerContent.tags = true;
    this.viewerContent.setContent(highlighted);
    this.updateViewerSearchFooter();
    this.screen.render();
  }

  viewerFindNext() {
    if (this.viewerMatches.length === 0) return;
    this.viewerMatchIndex = (this.viewerMatchIndex + 1) % this.viewerMatches.length;
    this.scrollToMatch();
  }

  viewerFindPrev() {
    if (this.viewerMatches.length === 0) return;
    this.viewerMatchIndex = (this.viewerMatchIndex - 1 + this.viewerMatches.length) % this.viewerMatches.length;
    this.scrollToMatch();
  }

  getDefaultFavorites() {
    return [path.join(os.homedir(), 'Downloads'), process.cwd()].filter(fs.existsSync);
  }

  findInvalidMacroToken(sequence) {
    for (let i = 0; i < sequence.length; i++) {
      if (sequence[i] === '\\' && sequence[i + 1] === '<') {
        const escapedEnd = sequence.indexOf('>', i + 2);
        if (escapedEnd !== -1) {
          i = escapedEnd;
          continue;
        }
      }

      if (sequence[i] !== '<') continue;

      const end = sequence.indexOf('>', i + 1);
      if (end === -1) continue;

      const token = sequence.slice(i, end + 1);
      if (!VALID_MACRO_TOKENS.has(token) && !/^<wait\s+\d+>$/.test(token)) {
        return token;
      }
      i = end;
    }

    return null;
  }

  createLayout() {
    this.mainContainer = blessed.box({
      parent: this.screen,
      top: 0,
      left: 0,
      width: '100%',
      height: '60%',
    });

    this.leftPane = blessed.box({
      parent: this.mainContainer,
      left: 0,
      width: '40%',
      height: '100%',
      border: { type: 'line' },
      label: ' Navigation '
    });

    this.dirList = blessed.list({
      parent: this.leftPane,
      top: 0,
      width: '100%-2',
      height: '50%-1',
      label: ' Directories (D) ',
      border: { type: 'line' },
      keys: true,
      vi: true,
      style: { selected: { bg: 'blue', fg: 'white' } }
    });

    this.favList = blessed.list({
      parent: this.leftPane,
      top: '50%',
      width: '100%-2',
      height: '50%-1',
      label: ' Favorites (F) ',
      border: { type: 'line' },
      keys: true,
      vi: true,
      style: { selected: { bg: 'green', fg: 'white' } }
    });

    this.filePane = blessed.box({
      parent: this.mainContainer,
      left: '40%',
      width: '60%',
      height: '100%',
      label: ' Files (Tab) ',
      border: { type: 'line' },
      style: { border: { fg: 'white' } }
    });

    this.fileHeader = blessed.box({
      parent: this.filePane,
      top: 0,
      left: 0,
      width: '100%-2',
      height: 1,
      tags: true,
      style: { fg: 'cyan' }
    });

    this.fileList = blessed.list({
      parent: this.filePane,
      top: 1,
      left: 0,
      width: '100%-2',
      height: '100%-4',
      keys: true,
      vi: true,
      style: { selected: { bg: 'magenta', fg: 'white' } }
    });

    this.fileFooter = blessed.box({
      parent: this.filePane,
      bottom: 0,
      left: 0,
      width: '100%-2',
      height: 1,
      tags: true,
      style: { fg: 'white' }
    });

    this.macroPane = blessed.box({
      parent: this.screen,
      top: '60%',
      left: 0,
      width: '100%',
      height: '40%-1',
      border: { type: 'line' },
      label: ' Macros (M) '
    });

    this.macroList = blessed.list({
      parent: this.macroPane,
      top: 0,
      left: 0,
      width: '100%-2',
      height: '100%-2',
      keys: true,
      vi: true,
      style: { selected: { bg: 'yellow', fg: 'black' } }
    });

    this.footer = blessed.box({
      parent: this.screen,
      bottom: 0,
      width: '100%',
      height: 1,
      tags: true,
      style: { bg: 'black', fg: 'white' }
    });
  }

  getFilePaneInnerWidth() {
    return Math.max(20, Math.floor(this.screen.width * 0.6) - 2);
  }

  renderFileHeader() {
    const w = this.getFilePaneInnerWidth();
    const SIZE_W = 5;
    const DATE_W = 9;
    const nameW = Math.max(4, w - SIZE_W - DATE_W - DATE_W - 3);

    const ind = (col) => {
      if (this.fileSort.col !== col) return '';
      return this.fileSort.dir === 'asc' ? '↑' : '↓';
    };

    const nameLbl = ('Name' + ind('name')).padEnd(nameW);
    const sizeLbl = ('SIZE' + ind('size')).padStart(SIZE_W);
    const creLbl = ('CRE' + ind('cre')).padEnd(DATE_W);
    const updLbl = ('UPD' + ind('upd')).padEnd(DATE_W);

    this.fileHeader.setContent(`{bold}${nameLbl} ${sizeLbl} ${creLbl} ${updLbl}{/bold}`);
    this.screen.render();
  }

  renderFileRow(entry) {
    const w = this.getFilePaneInnerWidth();
    const SIZE_W = 5;
    const DATE_W = 9;
    const nameW = Math.max(4, w - SIZE_W - DATE_W - DATE_W - 3);

    const name = entry.name.length > nameW
      ? entry.name.slice(0, nameW - 1) + '…'
      : entry.name.padEnd(nameW);
    const size = formatSize(entry.size).padStart(SIZE_W);
    const cre = formatDate(entry.birthtime).padEnd(DATE_W);
    const upd = formatDate(entry.mtime).padEnd(DATE_W);

    return `${name} ${size} ${cre} ${upd}`;
  }

  sortFileEntries(entries) {
    const { col, dir } = this.fileSort;
    const mult = dir === 'asc' ? 1 : -1;
    return [...entries].sort((a, b) => {
      let cmp = 0;
      if (col === 'name') cmp = a.name.localeCompare(b.name);
      else if (col === 'size') cmp = a.size - b.size;
      else if (col === 'cre') cmp = a.birthtime - b.birthtime;
      else if (col === 'upd') cmp = a.mtime - b.mtime;
      return cmp * mult;
    });
  }

  setFileSort(col) {
    if (this.fileSort.col === col) {
      this.fileSort.dir = this.fileSort.dir === 'asc' ? 'desc' : 'asc';
    } else {
      this.fileSort = { col, dir: 'asc' };
    }
    this.saveSettings();
    this.fileEntries = this.sortFileEntries(this.fileEntries);
    this.renderFileList();
    this.renderFileHeader();
  }

  renderFileList() {
    this.fileList.setItems(this.fileEntries.map(e => this.renderFileRow(e)));
    this.screen.render();
  }

  updateFooter() {
    const ind = this.showIndicator ? '{green-fg}on{/green-fg}' : '{red-fg}off{/red-fg}';
    const mac = this.showMacros ? '{green-fg}show{/green-fg}' : '{red-fg}hide{/red-fg}';
    this.footer.setContent(
      ` {bold}F1{/bold}: Help | {bold}F2{/bold}: Fav | {bold}F3{/bold}: View | {bold}P{/bold}: Format [${this.pathFormat}] | {bold}M{/bold}: Macros [${mac}] | {bold}I{/bold}: Indicator [${ind}] | {bold}Esc{/bold}: Cancel`
    );
    this.screen.render();
  }

  updateMacroDisplay() {
    const items = [];
    for (let i = 2; i <= 9; i++) {
      const val = this.macros[i] || '(empty)';
      items.push(`${MOD_KEY}-${i}: ${val}`);
    }
    this.macroList.setItems(items);
    this.screen.render();
  }

  setupEvents() {
    const isSubmitKey = (ch, key) => {
      return (key && (key.name === 'enter' || key.name === 'return'))
        || ch === '\r'
        || ch === '\n';
    };

    const openFocusedMacro = (ch, key) => {
      if (this.editingMacro) return false;
      if (this.screen.focused !== this.macroList) return false;
      if (!isSubmitKey(ch, key)) return false;
      this.editMacro(this.macroList.selected + 2);
      return true;
    };

    const onRawData = (data) => {
      if (this.screen.focused !== this.macroList || this.editingMacro) return;
      const text = data.toString('utf8');
      if (text === '\r' || text === '\n') {
        this.editMacro(this.macroList.selected + 2);
      }
    };

    this.screen.program.input.on('data', onRawData);

    this.screen.key(['escape', 'q', 'C-c'], () => {
      if (this.viewerSearch) return; // handled by search's own raw input handler
      if (this.viewerPopup) {
        this.closeFileViewer();
        return;
      }
      if (this.confirmPopup) {
        this.closeConfirm(false);
        return;
      }
      if (this.helpPopup) {
        this.closeHelp();
        return;
      }
      if (this.archiveMode) {
        this.exitArchiveMode();
        return;
      }
      this.saveSettings();
      this.screen.program.input.removeListener('data', onRawData);
      this.screen.destroy();
      this.onCancel();
    });

    this.screen.key(['f1'], () => this.showHelp());
    this.screen.key(['f3'], () => {
      if (this.editingMacro || this.helpPopup || this.confirmPopup || this.viewerPopup) return;
      if (this.screen.focused !== this.fileList) return;
      if (this.archiveMode) {
        this.handleArchiveF3(this.fileList.selected);
        return;
      }
      const entry = this.fileEntries[this.fileList.selected];
      if (!entry) return;
      this.showFileViewer(path.join(this.cwd, entry.name));
    });
    this.screen.key(['C-f'], () => {
      if (this.viewerPopup) this.openViewerSearch();
    });
    this.screen.key(['n'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.viewerFindNext();
    });
    this.screen.key(['b'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.viewerFindPrev();
    });
    this.screen.key(['up', 'k'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.queueViewerScroll(-1);
    });
    this.screen.key(['down', 'j'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.queueViewerScroll(1);
    });
    this.screen.key(['pageup'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.queueViewerScroll(-this.getViewerPageSize());
    });
    this.screen.key(['pagedown'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.queueViewerScroll(this.getViewerPageSize());
    });
    this.screen.key(['home', 'g'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.scrollViewerTo(0);
    });
    this.screen.key(['end', 'S-g'], () => {
      if (this.viewerPopup && !this.viewerSearch) this.scrollViewerTo(this.viewerContent.getScrollHeight());
    });
    this.screen.key(['S-i'], () => {
      if (this.editingMacro || this.helpPopup || this.confirmPopup) return;
      this.showIndicator = !this.showIndicator;
      this.saveSettings();
      this.updateFooter();
    });
    this.screen.key(['S-p'], () => {
      if (this.editingMacro || this.helpPopup || this.confirmPopup) return;
      const presets = ['@"$PATH"', '"$PATH"', '$PATH'];
      const idx = presets.indexOf(this.pathFormat);
      this.pathFormat = presets[(idx + 1) % presets.length];
      this.saveSettings();
      this.updateFooter();
    });
    this.screen.key(['d', 'D'], () => { if (!this.archiveMode) this.switchToPane('dir'); });
    this.screen.key(['f', 'F'], () => { if (!this.archiveMode) this.switchToPane('fav'); });
    this.screen.key(['S-m'], () => {
      if (this.archiveMode) return;
      if (this.editingMacro || this.helpPopup || this.confirmPopup) return;
      this.showMacros = !this.showMacros;
      this.saveSettings();
      this.applyMacroVisibility();
    });
    this.screen.key(['m'], () => {
      if (this.archiveMode) return;
      if (this.editingMacro || this.helpPopup || this.confirmPopup) return;
      if (this.showMacros) this.switchToPane('macro');
    });

    this.screen.key(['S-tab'], () => {
      if (this.archiveMode) return; // only one pane in archive mode
      const order = this.getPaneOrder();
      const current = this.getFocusedPaneName();
      const prev = order[(order.indexOf(current) - 1 + order.length) % order.length];
      this.switchToPane(prev);
    });

    this.screen.key(['tab'], () => {
      if (this.archiveMode) return; // only one pane in archive mode
      const order = this.getPaneOrder();
      const current = this.getFocusedPaneName();
      const next = order[(order.indexOf(current) + 1) % order.length];
      this.switchToPane(next);
    });

    this.screen.on('focus', () => {
      this.updatePaneLabels();
    });

    this.screen.on('resize', () => {
      this.renderFileHeader();
      this.renderFileList();
    });

    this.screen.on('keypress', (ch, key) => {
      if (this.confirmPopup || this.helpPopup) return;
      if (openFocusedMacro(ch, key)) {
        return;
      }
      const macOptId = ch && MAC_OPT_KEYS[ch];
      if ((key && key.meta && !isNaN(key.name) && key.name !== '1') || macOptId) {
        const id = macOptId || parseInt(key.name);
        if (id >= 2 && id <= 9) {
          let selection = '';
          if (this.screen.focused === this.fileList) {
            const entry = this.fileEntries[this.fileList.selected];
            if (entry) selection = this.pathFormat.replace('$PATH', path.join(this.cwd, entry.name));
          } else {
            selection = this.pathFormat.replace('$PATH', this.cwd);
          }
          if (selection) {
            this.assignMacro(id, selection);
          }
        }
      }
    });

    this.macroList.on('keypress', (ch, key) => {
      if (this.confirmPopup || this.helpPopup) return;
      openFocusedMacro(ch, key);
    });

    this.dirList.on('select', (item) => {
      if (!item) return;
      const newPath = path.resolve(this.cwd, item.getText().trim());
      if (fs.existsSync(newPath) && fs.statSync(newPath).isDirectory()) {
        this.cwd = newPath;
        this.updateDirectoryList();
        this.saveSettings();
      }
    });

    this.favList.on('select', (item) => {
      if (!item) return;
      const favPath = item.getText().trim();
      if (fs.existsSync(favPath)) {
        this.cwd = favPath;
        this.updateDirectoryList();
        this.switchToPane('file');
        this.saveSettings();
      }
    });

    this.fileList.on('select', (item, index) => {
      if (this.archiveMode) {
        this.handleArchiveSelect(index);
        return;
      }
      const entry = this.fileEntries[index];
      if (!entry) return;
      const fullPath = path.join(this.cwd, entry.name);
      // Check if it's an archive file
      if (this.isArchiveFile(entry.name)) {
        this.enterArchiveMode(fullPath);
        return;
      }
      this.saveSettings();
      this.screen.destroy();
      this.onSelect(this.pathFormat.replace('$PATH', fullPath));
    });

    this.screen.key(['o', 'O'], () => {
      if (this.screen.focused !== this.fileList) return;
      if (this.confirmPopup || this.helpPopup || this.editingMacro) return;
      const entry = this.fileEntries[this.fileList.selected];
      if (!entry) return;
      openInExplorer(path.join(this.cwd, entry.name));
    });

    this.screen.key(['n', 'N'], () => {
      if (this.screen.focused !== this.fileList) return;
      if (this.archiveMode || this.confirmPopup || this.helpPopup || this.editingMacro) return;
      this.setFileSort('name');
    });
    this.screen.key(['s', 'S'], () => {
      if (this.screen.focused !== this.fileList) return;
      if (this.archiveMode || this.confirmPopup || this.helpPopup || this.editingMacro) return;
      this.setFileSort('size');
    });
    this.screen.key(['c', 'C'], () => {
      if (this.screen.focused !== this.fileList) return;
      if (this.archiveMode || this.confirmPopup || this.helpPopup || this.editingMacro) return;
      this.setFileSort('cre');
    });
    this.screen.key(['u', 'U'], () => {
      if (this.screen.focused !== this.fileList) return;
      if (this.archiveMode || this.confirmPopup || this.helpPopup || this.editingMacro) return;
      this.setFileSort('upd');
    });

    this.screen.key(['f2'], () => {
      const current = this.cwd;
      const index = this.favorites.indexOf(current);
      if (index === -1) this.favorites.push(current);
      else this.favorites.splice(index, 1);
      this.saveSettings();
      this.updateFavoritesList();
    });

    this.macroList.on('select', (item, index) => {
      this.editMacro(index + 2);
    });
  }

  showHelp() {
    if (this.helpPopup || this.editingMacro) return;

    const previousFocus = this.screen.focused;
    this.helpPopup = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '90%',
      height: 22,
      border: 'line',
      label: ' Help ',
      tags: true,
      keyable: true,
      style: {
        border: { fg: 'cyan' }
      },
      content: [
        '{bold}Navigation{/bold}',
        '  D: directories   F: favorites   M: macros   Tab: next pane',
        '  Up/Down: move selection   Enter: open/select/edit   Esc/q: close',
        '',
        '{bold}Files and Favorites{/bold}',
        '  Enter on a file inserts @"path" into the wrapped CLI.',
        '  O: open file in Finder/Explorer without closing the Commander.',
        '  F2 toggles the current directory as a favorite.',
        '  I toggles the 🫡 indicator in the terminal title bar.',
        '',
        '{bold}File Sorting (when file pane is focused){/bold}',
        '  N: sort by name   S: sort by size   C: sort by creation   U: sort by updated',
        '  Press the same key again to toggle ascending/descending order.',
        '',
        '{bold}Macros{/bold}',
        `  ${MOD_KEY}+2..9 runs macros. In commander, ${MOD_KEY}+2..9 stores the selected path or directory.`,
        `  Tokens: <enter> <tab> <esc> <up> <down> <left> <right> <${MOD_KEY.toLowerCase()}-2>..<${MOD_KEY.toLowerCase()}-9>`,
        '  Timing: <wait 1> <typing-start> <typing-end>',
        '  Escape a token with \\ to type it literally, for example \\<enter>.',
        '',
        'Press Esc or q to close this help.'
      ].join('\n')
    });

    blessed.box({
      parent: this.helpPopup,
      bottom: 1,
      right: 2,
      height: 1,
      width: 'shrink',
      content: '(￣^￣)ゞ Neural Commander (NECO) by Ittai Golde, 2026.',
      style: { fg: 'cyan' }
    });

    this.helpPopup._previousFocus = previousFocus;
    this.helpPopup.focus();
    this.screen.render();
  }

  closeHelp() {
    if (!this.helpPopup) return;

    const previousFocus = this.helpPopup._previousFocus;
    this.helpPopup.destroy();
    this.helpPopup = null;

    if (previousFocus && !previousFocus.detached) previousFocus.focus();
    this.screen.render();
  }

  assignMacro(id, value) {
    if (this.macros[id] && this.macros[id] !== value) {
      this.showConfirm(
        `Override ${MOD_KEY}-${id} with ${this.truncateValue(value, 54)}?`,
        () => {
          this.macros[id] = value;
          this.saveSettings();
          this.updateMacroDisplay();
        }
      );
      return;
    }

    this.macros[id] = value;
    this.saveSettings();
    this.updateMacroDisplay();
  }

  truncateValue(value, maxLength) {
    if (value.length <= maxLength) return value;
    return `${value.slice(0, maxLength - 3)}...`;
  }

  showConfirm(message, onConfirm) {
    if (this.confirmPopup || this.editingMacro) return;

    const previousFocus = this.screen.focused;
    const popup = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '72%',
      height: 7,
      border: 'line',
      label: ' Confirm ',
      tags: true,
      keyable: true,
      style: {
        border: { fg: 'yellow' }
      },
      content: `${message}\n\nEnter/Y: override   Esc/N: cancel`
    });

    const confirmKeypressTarget = process.platform === 'win32' ? this.screen.program : popup;

    let closed = false;
    const cleanup = (confirmed) => {
      if (closed) return;
      closed = true;
      this.screen.program.input.removeListener('data', onRawConfirmData);
      confirmKeypressTarget.removeListener('keypress', onConfirmKeypress);
      popup.destroy();
      this.confirmPopup = null;
      if (previousFocus && !previousFocus.detached) previousFocus.focus();
      this.updatePaneLabels();
      if (confirmed) onConfirm();
      this.screen.render();
    };

    const onRawConfirmData = (data) => {
      const text = data.toString('utf8');
      if (text === '\r' || text === '\n') cleanup(true);
    };

    const onConfirmKeypress = (ch, key) => {
      const name = key && key.name;
      if (name === 'escape' || ch === 'n' || ch === 'N') {
        cleanup(false);
      } else if (name === 'enter' || name === 'return' || ch === 'y' || ch === 'Y') {
        cleanup(true);
      }
    };

    this.confirmPopup = popup;
    this.confirmPopup._cleanup = cleanup;
    this.screen.program.input.on('data', onRawConfirmData);
    confirmKeypressTarget.on('keypress', onConfirmKeypress);
    popup.focus();
    this.screen.render();
  }

  closeConfirm(confirmed) {
    if (!this.confirmPopup) return;

    this.confirmPopup._cleanup(confirmed);
  }

  editMacro(id) {
    if (this.editingMacro) return;
    if (this._closingEditor) return;
    this.editingMacro = true;

    let value = this.macros[id] || '';
    let cursor = value.length;
    let scroll = 0;

    const prompt = blessed.box({
      parent: this.screen,
      top: 'center',
      left: 'center',
      width: '80%',
      height: 7,
      border: 'line',
      label: ` Edit ${MOD_KEY}-${id} Macro `,
      keys: true,
      keyable: true,
      tags: true,
      style: {
        border: { fg: 'yellow' }
      }
    });

    const editKeypressTarget = process.platform === 'win32' ? this.screen.program : prompt;

    const help = blessed.box({
      parent: prompt,
      bottom: 0,
      left: 1,
      height: 1,
      width: '100%-4',
      content: 'Enter: save | Esc: cancel | Arrows/Home/End/Delete: edit',
      style: { fg: 'white' }
    });

    const tokens = blessed.box({
      parent: prompt,
      bottom: 1,
      left: 1,
      height: 1,
      width: '100%-4',
      content: `Tokens: <enter> <tab> <esc> <arrows> <${MOD_KEY.toLowerCase()}-2..9> <wait 1> <typing-start/end> | \\<token> literal`,
      style: { fg: 'cyan' }
    });

    const input = blessed.box({
      parent: prompt,
      top: 1,
      left: 1,
      height: 1,
      width: '100%-4',
      tags: true
    });

    const error = blessed.box({
      parent: prompt,
      top: 2,
      left: 1,
      height: 1,
      width: '100%-4',
      style: { fg: 'red' }
    });

    const escapeTags = (text) => text.replace(/[{}]/g, (match) => match === '{' ? '{open}' : '{close}');
    const getVisibleWidth = () => {
      const coords = input._getCoords && input._getCoords();
      if (coords) return Math.max(1, coords.xl - coords.xi - 2);
      if (typeof input.width === 'number') return Math.max(1, input.width - 2);
      return Math.max(1, Math.floor(this.screen.width * 0.8) - 6);
    };

    const renderValue = () => {
      const visibleWidth = getVisibleWidth();
      if (cursor < scroll) scroll = cursor;
      if (cursor > scroll + visibleWidth) scroll = cursor - visibleWidth;

      const visible = value.slice(scroll, scroll + visibleWidth);
      const cursorOffset = cursor - scroll;
      const before = visible.slice(0, cursorOffset);
      const current = visible[cursorOffset] || ' ';
      const after = visible.slice(cursorOffset + 1);

      input.setContent(`${escapeTags(before)}{inverse}${escapeTags(current)}{/inverse}${escapeTags(after)}`);
      this.screen.render();
    };

    const setError = (message) => {
      error.setContent(message);
      this.screen.render();
    };

    const cleanup = () => {
      this.editingMacro = false;
      this.screen.grabKeys = false;
      this.screen.program.input.removeListener('data', onRawEditData);
      editKeypressTarget.removeListener('keypress', onKeypress);
      prompt.destroy();
      this.macroList.focus();
      this.screen.render();
      if (process.platform !== 'win32') {
        this._closingEditor = true;
        setImmediate(() => { this._closingEditor = false; });
      }
    };

    const save = () => {
      if (!this.editingMacro) return;
      const invalidToken = this.findInvalidMacroToken(value);
      if (invalidToken) {
        setError(`Unknown token: ${invalidToken}  Use \\${invalidToken} to type it literally.`);
        return;
      }
      this.macros[id] = value;
      this.saveSettings();
      cleanup();
      this.updateMacroDisplay();
    };

    const onRawEditData = (data) => {
      if (!this.editingMacro) return;
      const text = data.toString('utf8');
      if (text === '\r' || text === '\n') {
        save();
      }
    };

    const onKeypress = (ch, key) => {
      const name = key && key.name;
      let changed = false;

      if (name === 'escape') {
        cleanup();
        return;
      }

      if (name === 'enter' || name === 'return') {
        save();
        return;
      }

      if (name === 'left') cursor = Math.max(0, cursor - 1);
      else if (name === 'right') cursor = Math.min(value.length, cursor + 1);
      else if (name === 'home' || (key.ctrl && name === 'a')) cursor = 0;
      else if (name === 'end' || (key.ctrl && name === 'e')) cursor = value.length;
      else if (name === 'backspace') {
        if (cursor > 0) {
          value = value.slice(0, cursor - 1) + value.slice(cursor);
          cursor--;
          changed = true;
        }
      } else if (name === 'delete') {
        if (cursor < value.length) {
          value = value.slice(0, cursor) + value.slice(cursor + 1);
          changed = true;
        }
      } else if (ch && !/^[\x00-\x08\x0b-\x1f\x7f]$/.test(ch)) {
        value = value.slice(0, cursor) + ch + value.slice(cursor);
        cursor += ch.length;
        changed = true;
      }

      if (changed) setError('');
      renderValue();
    };

    this.screen.program.input.on('data', onRawEditData);
    if (process.platform === 'win32') {
      editKeypressTarget.on('keypress', onKeypress);
    } else {
      setImmediate(() => {
        if (this.editingMacro) editKeypressTarget.on('keypress', onKeypress);
      });
    }
    this.screen.grabKeys = true;
    prompt.focus();
    this.screen.render();
    renderValue();
  }

  updatePaneLabels() {
    const focused = this.screen.focused;
    const active = 'yellow';
    const inactive = 'white';
    this.dirList.style.border.fg = (focused === this.dirList) ? active : inactive;
    this.favList.style.border.fg = (focused === this.favList) ? active : inactive;
    this.filePane.style.border.fg = (focused === this.fileList) ? active : inactive;
    this.macroPane.style.border.fg = (focused === this.macroList) ? active : inactive;

    this.dirList.setLabel(focused === this.dirList ? ' >>> Directories (D) <<< ' : ' Directories (D) ');
    this.favList.setLabel(focused === this.favList ? ' >>> Favorites (F) <<< ' : ' Favorites (F) ');
    this.filePane.setLabel(focused === this.fileList ? ' >>> Files (Tab) <<< ' : ' Files (Tab) ');
    this.macroPane.setLabel(focused === this.macroList ? ' >>> Macros (M) - Enter to Edit <<< ' : ' Macros (M) ');
    this.fileFooter.setContent(focused === this.fileList
      ? ` {bold}N{/bold}:Name  {bold}S{/bold}:Size  {bold}C{/bold}:CRE  {bold}U{/bold}:UPD  {bold}O{/bold}:Open`
      : '');
    this.screen.render();
  }

  updateDirectoryList() {
    try {
      const entries = fs.readdirSync(this.cwd, { withFileTypes: true });
      this.dirList.setItems(['..', ...entries.filter(e => e.isDirectory()).map(e => e.name)]);

      const fileEntries = entries
        .filter(e => e.isFile())
        .map(e => {
          try {
            const stat = fs.statSync(path.join(this.cwd, e.name));
            return { name: e.name, size: stat.size, birthtime: stat.birthtime, mtime: stat.mtime };
          } catch (err) {
            return { name: e.name, size: 0, birthtime: new Date(0), mtime: new Date(0) };
          }
        });

      this.fileEntries = this.sortFileEntries(fileEntries);
      this.renderFileList();
      this.renderFileHeader();
      this.updatePaneLabels();
    } catch (e) {
      this.dirList.setItems(['.. (Error)']);
      this.fileEntries = [];
      this.screen.render();
    }
  }

  updateFavoritesList() {
    this.favList.setItems(this.favorites);
    this.screen.render();
  }
}

module.exports = CommanderUI;
