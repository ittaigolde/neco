const blessed = require('blessed');
const fs = require('fs');
const path = require('path');
const os = require('os');

const SETTINGS_FILE = path.join(os.homedir(), '.dis-cli-settings.json');
const MOD_KEY = process.platform === 'win32' ? 'Alt' : 'Opt';
const VALID_MACRO_TOKENS = new Set([
  '<enter>', '<tab>', '<esc>',
  '<up>', '<down>', '<left>', '<right>',
  '<typing-start>', '<typing-end>',
  '<alt-1>', '<alt-2>', '<alt-3>', '<alt-4>', '<alt-5>', '<alt-6>', '<alt-7>', '<alt-8>', '<alt-9>',
  '<opt-1>', '<opt-2>', '<opt-3>', '<opt-4>', '<opt-5>', '<opt-6>', '<opt-7>', '<opt-8>', '<opt-9>'
]);

class CommanderUI {
  constructor(onSelect, onCancel, invocationCwd) {
    this.onSelect = onSelect;
    this.onCancel = onCancel;

    const settings = this.loadSettings();
    this.cwd = (invocationCwd && fs.existsSync(invocationCwd)) ? invocationCwd : process.cwd();
    this.favorites = settings.favorites || this.getDefaultFavorites();
    this.lastActivePane = settings.lastActivePane || 'dir';
    this.macros = settings.macros || {};
    this.showIndicator = settings.showIndicator !== undefined ? settings.showIndicator : true;
    this.editingMacro = false;
    this._closingEditor = false;
    this.helpPopup = null;
    this.confirmPopup = null;

    this.screen = blessed.screen({
      smartCSR: true,
      title: 'NECO - Neural Commander',
      fullUnicode: true,
      // Allow native terminal cursor
      cursor: {
        artificial: false,
        shape: 'line',
        blink: true,
        color: 'white'
      }
    });

    this.createLayout();
    this.setupEvents();
    this.updateDirectoryList();
    this.updateFavoritesList();
    this.updateMacroDisplay();
    
    if (this.lastActivePane === 'fav') this.favList.focus();
    else if (this.lastActivePane === 'macro') this.macroList.focus();
    else this.dirList.focus();
    
    this.updatePaneLabels();
    this.updateFooter();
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
      lastActivePane: (this.screen.focused === this.favList) ? 'fav' : (this.screen.focused === this.macroList ? 'macro' : 'dir'),
      macros: this.macros,
      showIndicator: this.showIndicator
    };
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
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

    this.fileList = blessed.list({
      parent: this.mainContainer,
      left: '40%',
      width: '60%',
      height: '100%',
      label: ' Files (Tab) ',
      border: { type: 'line' },
      keys: true,
      vi: true,
      style: { selected: { bg: 'magenta', fg: 'white' } }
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

  updateFooter() {
    const ind = this.showIndicator ? '{green-fg}on{/green-fg}' : '{red-fg}off{/red-fg}';
    this.footer.setContent(
      ` {bold}F1{/bold}: Help | {bold}F2{/bold}: Fav | {bold}${MOD_KEY}+2-9{/bold}: Set Path | {bold}Enter{/bold}: Edit | {bold}I{/bold}: Indicator [${ind}] | {bold}Esc{/bold}: Cancel`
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
      if (this.confirmPopup) {
        this.closeConfirm(false);
        return;
      }
      if (this.helpPopup) {
        this.closeHelp();
        return;
      }
      this.saveSettings();
      this.screen.program.input.removeListener('data', onRawData);
      this.screen.destroy();
      this.onCancel();
    });

    this.screen.key(['f1'], () => this.showHelp());
    this.screen.key(['i', 'I'], () => {
      if (this.editingMacro || this.helpPopup || this.confirmPopup) return;
      this.showIndicator = !this.showIndicator;
      this.saveSettings();
      this.updateFooter();
    });
    this.screen.key(['d', 'D'], () => {
      this.dirList.focus();
      this.updatePaneLabels();
    });
    this.screen.key(['f', 'F'], () => {
      this.favList.focus();
      this.updatePaneLabels();
    });
    this.screen.key(['m', 'M'], () => {
      this.macroList.focus();
      this.updatePaneLabels();
    });
    
    this.screen.key(['tab'], () => {
      const focused = this.screen.focused;
      if (focused === this.dirList) this.fileList.focus();
      else if (focused === this.fileList) this.macroList.focus();
      else if (focused === this.macroList) this.favList.focus();
      else this.dirList.focus();
      this.updatePaneLabels();
    });

    this.screen.on('focus', () => {
      this.updatePaneLabels();
    });

    this.screen.on('keypress', (ch, key) => {
      if (this.confirmPopup || this.helpPopup) return;
      if (openFocusedMacro(ch, key)) {
        return;
      }
      if (key && key.meta && !isNaN(key.name) && key.name !== '1') {
        const id = parseInt(key.name);
        if (id >= 2 && id <= 9) {
          let selection = '';
          if (this.screen.focused === this.fileList) {
            const item = this.fileList.getItem(this.fileList.selected);
            if (item) selection = `@"${path.join(this.cwd, item.getText().trim())}"`;
          } else {
            selection = `@"${this.cwd}"`;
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
        this.fileList.focus();
        this.updatePaneLabels();
        this.saveSettings();
      }
    });

    this.fileList.on('select', (item) => {
      if (!item) return;
      const fullPath = path.join(this.cwd, item.getText().trim());
      this.saveSettings();
      this.screen.destroy();
      this.onSelect(fullPath);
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
      height: 19,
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
        '  F2 toggles the current directory as a favorite.',
        '  I toggles the 🫡 indicator in the terminal title bar.',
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
    const inactive = 'gray';
    this.dirList.style.border.fg = (focused === this.dirList) ? active : inactive;
    this.favList.style.border.fg = (focused === this.favList) ? active : inactive;
    this.fileList.style.border.fg = (focused === this.fileList) ? active : inactive;
    this.macroPane.style.border.fg = (focused === this.macroList) ? active : inactive;

    this.dirList.setLabel(focused === this.dirList ? ' >>> Directories (D) <<< ' : ' Directories (D) ');
    this.favList.setLabel(focused === this.favList ? ' >>> Favorites (F) <<< ' : ' Favorites (F) ');
    this.fileList.setLabel(focused === this.fileList ? ' >>> Files (Tab) <<< ' : ' Files (Tab) ');
    this.macroPane.setLabel(focused === this.macroList ? ' >>> Macros (M) - Enter to Edit <<< ' : ' Macros (M) ');
    this.screen.render();
  }

  updateDirectoryList() {
    try {
      const entries = fs.readdirSync(this.cwd, { withFileTypes: true });
      this.dirList.setItems(['..', ...entries.filter(e => e.isDirectory()).map(e => e.name)]);
      this.fileList.setItems(entries.filter(e => e.isFile()).map(e => e.name));
      this.updatePaneLabels();
    } catch (e) {
      this.dirList.setItems(['.. (Error)']);
      this.screen.render();
    }
  }

  updateFavoritesList() {
    this.favList.setItems(this.favorites);
    this.screen.render();
  }
}

module.exports = CommanderUI;
