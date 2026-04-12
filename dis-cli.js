#!/usr/bin/env node
const pty = require('node-pty');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const CommanderUI = require('./src/commander-ui');

const SETTINGS_FILE = path.join(os.homedir(), '.dis-cli-settings.json');
const INVOCATION_CWD = process.cwd();
const MOD_KEY = process.platform === 'win32' ? 'ALT' : 'OPT';
const HOTKEYS = ['\x1b1', '\x1b[49;2;49;1;2;1_', '¡'];
const ALT_SCREEN_ENTER = '\x1b[?1049h';
const ALT_SCREEN_EXIT = '\x1b[?1049l';
const DISABLE_WIN32_INPUT = '\x1b[?9001l';
const ENABLE_WIN32_INPUT = '\x1b[?9001h';

if (process.env.NECO_RUNNING) {
  console.error('neco: already running inside neco');
  process.exit(1);
}

const rawCommand = process.argv[2];
const args = process.argv.slice(3);

const DEFAULT_SHELL = process.platform === 'win32'
  ? (process.env.ComSpec || 'cmd.exe')
  : (process.env.SHELL || '/bin/sh');
const shellMode = !rawCommand;

if (rawCommand === '--help' || rawCommand === '-h') {
  console.log([
    `Usage: neco [command] [args...]`,
    ``,
    `Wraps any CLI with a file explorer and hotkey macros.`,
    `With no command, wraps a terminal (${DEFAULT_SHELL}).`,
    ``,
    `  neco claude`,
    `  neco claude --resume`,
    `  neco npm run dev`,
    ``,
    `Hotkeys:`,
    `  ${MOD_KEY}+1    Open Commander (file explorer + macro editor)`,
    `  ${MOD_KEY}+2-9  Run macro`,
    ``,
    `Press F1 inside neco for full help.`,
  ].join('\n'));
  process.exit(0);
}

const MACRO_KEYS = {
  '\x1b2': 2, '\x1b[50;3;50;1;2;1_': 2, '™': 2,
  '\x1b3': 3, '\x1b[51;4;51;1;2;1_': 3, '£': 3,
  '\x1b4': 4, '\x1b[52;5;52;1;2;1_': 4, '¢': 4,
  '\x1b5': 5, '\x1b[53;6;53;1;2;1_': 5, '∞': 5,
  '\x1b6': 6, '\x1b[54;7;54;1;2;1_': 6, '§': 6,
  '\x1b7': 7, '\x1b[55;8;55;1;2;1_': 7, '¶': 7,
  '\x1b8': 8, '\x1b[56;9;56;1;2;1_': 8, '•': 8,
  '\x1b9': 9, '\x1b[57;10;57;1;2;1_': 9, 'ª': 9
};

const TOKEN_MAP = {
  '<enter>': '\r', '<tab>': '\t', '<esc>': '\x1b',
  '<up>': '\x1b[A', '<down>': '\x1b[B', '<left>': '\x1b[D', '<right>': '\x1b[C',
  '<alt-1>': '\x1b1', '<alt-2>': '\x1b2', '<alt-3>': '\x1b3', '<alt-4>': '\x1b4',
  '<alt-5>': '\x1b5', '<alt-6>': '\x1b6', '<alt-7>': '\x1b7', '<alt-8>': '\x1b8', '<alt-9>': '\x1b9',
  '<opt-1>': '\x1b1', '<opt-2>': '\x1b2', '<opt-3>': '\x1b3', '<opt-4>': '\x1b4',
  '<opt-5>': '\x1b5', '<opt-6>': '\x1b6', '<opt-7>': '\x1b7', '<opt-8>': '\x1b8', '<opt-9>': '\x1b9'
};

function tokenizeMacro(sequence) {
  const parts = [];
  let buffer = '';

  for (let i = 0; i < sequence.length; i++) {
    if (sequence[i] === '\\' && sequence[i + 1] === '<') {
      const end = sequence.indexOf('>', i + 2);
      if (end !== -1) {
        buffer += sequence.slice(i + 1, end + 1);
        i = end;
        continue;
      }
    }

    if (sequence[i] === '<') {
      const end = sequence.indexOf('>', i + 1);
      if (end !== -1) {
        if (buffer) {
          parts.push({ type: 'text', value: buffer });
          buffer = '';
        }
        parts.push({ type: 'token', value: sequence.slice(i, end + 1) });
        i = end;
        continue;
      }
    }

    buffer += sequence[i];
  }

  if (buffer) parts.push({ type: 'text', value: buffer });
  return parts;
}

const INDICATOR_PREFIX = '🫡 ';

function loadIndicator() {
  try {
    const s = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return s.showIndicator !== undefined ? s.showIndicator : true;
  } catch (e) { return true; }
}

function injectTitlePrefix(data, prefix) {
  return data.replace(/(\x1b\][012];)(.*?)(\x07|\x1b\\)/gs, (_, osc, title, term) => {
    return title.startsWith(prefix) ? _ : `${osc}${prefix}${title}${term}`;
  });
}

function showSplash() {
  process.stdout.write(ALT_SCREEN_ENTER);
  const shellLine = shellMode ? ` \x1b[33m[NO COMMAND] Wrapping terminal (${DEFAULT_SHELL})\x1b[0m\n` : '';
  console.log(`\x1b[2J\x1b[H\n      \x1b[1m\x1b[36mNEURAL COMMANDER\x1b[0m\n\n      \x1b[36m░█▄░█░█▀▀░█▀▀░█▀█\x1b[0m\n      \x1b[36m░█░▀█░█▀▀░█░░░█░█\x1b[0m\n      \x1b[36m░▀░░▀░▀▀▀░▀▀▀░▀▀▀\x1b[0m\n\n           \x1b[33m(￣^￣)ゞ\x1b[0m\n      \x1b[33mSTANDING BY, SIR.\x1b[0m\n\n \x1b[32m[SYSTEM READY]\x1b[0m\n \x1b[33m[HOTKEYS]: \x1b[1m${MOD_KEY}+1\x1b[0m (Explorer) | \x1b[1m${MOD_KEY}+2..9\x1b[0m (Macros)\n${shellLine}`);
}

let command = rawCommand || DEFAULT_SHELL;
let spawnArgs = args;
if (process.platform === 'win32') {
  if (shellMode) {
    command = DEFAULT_SHELL;
    spawnArgs = [];
  } else {
    command = 'cmd.exe';
    spawnArgs = ['/c', rawCommand, ...args];
  }
} else if (!shellMode && !path.isAbsolute(rawCommand)) {
  try { command = execFileSync('which', [rawCommand], { encoding: 'utf8' }).trim(); } catch (e) {}
}

let showIndicator = loadIndicator();
showSplash();
if (showIndicator) process.stdout.write(`\x1b]0;${INDICATOR_PREFIX}neco\x07`);

setTimeout(async () => {
  process.stdout.write(ALT_SCREEN_EXIT);
  
  const ptyProcess = pty.spawn(command, spawnArgs, {
    name: 'xterm-256color',
    cols: process.stdout.columns,
    rows: process.stdout.rows,
    cwd: INVOCATION_CWD,
    env: { ...process.env, NECO_RUNNING: '1' }
  });

  let isMenuOpen = false;
  let isTyping = false;
  let currentTypingSpeed = 0;
  let macroDepth = 0;

  ptyProcess.onData(data => {
    if (!isMenuOpen) {
      process.stdout.write(showIndicator ? injectTitlePrefix(data, INDICATOR_PREFIX) : data);
    }
  });
  process.stdout.on('resize', () => ptyProcess.resize(process.stdout.columns, process.stdout.rows));

  const onInput = (key) => {
    if (isTyping && currentTypingSpeed > 0) return;
    if (HOTKEYS.includes(key)) { openMenu(); return; }
    if (MACRO_KEYS[key]) { runMacro(MACRO_KEYS[key]); return; }
    if (!isMenuOpen) ptyProcess.write(key);
  };

  const setupTerminal = () => {
    process.stdin.removeListener('data', onInput);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', onInput);
  };

  setupTerminal();

  async function runMacro(id) {
    if (macroDepth > 5) return;
    if (!fs.existsSync(SETTINGS_FILE)) return;
    try {
      const settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      const sequence = settings.macros && settings.macros[id];
      if (sequence) {
        macroDepth++;
        await executeMacro(sequence);
        macroDepth--;
      }
    } catch (e) {}
  }

  async function executeMacro(sequence) {
    const wasTyping = isTyping;
    isTyping = true;
    const parts = tokenizeMacro(sequence);
    
    for (const part of parts) {
      const token = part.value;
      if (!token) continue;
      
      if (part.type === 'token' && TOKEN_MAP[token]) {
        if (token === '<alt-1>' || token === '<opt-1>') openMenu();
        else if (token.startsWith('<alt-') || token.startsWith('<opt-')) {
          const id = parseInt(token.match(/\d+/)[0]);
          if (id !== 1) await runMacro(id);
        }
        else ptyProcess.write(TOKEN_MAP[token]);
      } else if (part.type === 'token' && token === '<typing-start>') {
        currentTypingSpeed = 60;
      } else if (part.type === 'token' && token === '<typing-end>') {
        currentTypingSpeed = 0;
      } else if (part.type === 'token' && /^<wait\s+\d+>$/.test(token)) {
        const ms = parseInt(token.match(/\d+/) || 1) * 1000;
        await new Promise(r => setTimeout(r, ms));
      } else {
        if (currentTypingSpeed > 0) {
          for (const char of token) {
            ptyProcess.write(char);
            await new Promise(r => setTimeout(r, currentTypingSpeed));
          }
        } else {
          ptyProcess.write(token);
        }
      }
    }
    isTyping = wasTyping;
  }

  function openMenu() {
    if (isMenuOpen) return;
    isMenuOpen = true;
    process.stdin.removeListener('data', onInput);
    process.stdin.setRawMode(false);
    process.stdin.pause();
    process.stdout.write(DISABLE_WIN32_INPUT);
    process.stdout.write(ALT_SCREEN_ENTER);

    new CommanderUI(
      (selectedPath) => closeMenu(() => ptyProcess.write(`@"${selectedPath}"`)),
      () => closeMenu(),
      INVOCATION_CWD
    );
  }

  function closeMenu(callback) {
    process.stdout.write(ALT_SCREEN_EXIT);
    process.stdout.write(ENABLE_WIN32_INPUT);
    setTimeout(() => {
      isMenuOpen = false;
      showIndicator = loadIndicator();
      if (showIndicator) process.stdout.write(`\x1b]0;${INDICATOR_PREFIX}neco\x07`);
      setupTerminal();
      ptyProcess.resize(process.stdout.columns, process.stdout.rows);
      if (callback) callback();
    }, 100);
  }

  ptyProcess.onExit(({ exitCode }) => {
    if (showIndicator) process.stdout.write('\x1b]0;\x07');
    process.exit(exitCode);
  });
}, shellMode ? 3500 : 2000);
