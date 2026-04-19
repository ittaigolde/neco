#!/usr/bin/env node
const path = require('path');
const { execFileSync } = require('child_process');
const {
  HOTKEYS,
  MACRO_KEYS,
  TOKEN_MAP,
  getModKey,
  isWaitToken,
  tokenizeMacro,
  waitTokenMs
} = require('./src/macros');
const { getShowIndicator, loadSettings } = require('./src/settings');

const INVOCATION_CWD = process.cwd();
const MOD_KEY = getModKey(process.platform, true);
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

const INDICATOR_PREFIX = '🫡 ';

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

let showIndicator = getShowIndicator();
showSplash();
if (showIndicator) process.stdout.write(`\x1b]0;${INDICATOR_PREFIX}neco\x07`);

setTimeout(async () => {
  process.stdout.write(ALT_SCREEN_EXIT);
  let pty;
  try {
    pty = require('node-pty');
  } catch (e) {
    console.error(`neco: node-pty failed to load: ${e.message}`);
    process.exit(1);
  }
  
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
  let onInput;

  const restoreTerminal = () => {
    process.stdin.removeListener('data', onInput);
    if (process.stdin.isTTY) {
      try { process.stdin.setRawMode(false); } catch (e) {}
    }
    process.stdout.write(ENABLE_WIN32_INPUT);
    process.stdout.write(ALT_SCREEN_EXIT);
  };

  const onResize = () => ptyProcess.resize(process.stdout.columns, process.stdout.rows);
  process.once('SIGINT', () => {
    restoreTerminal();
    ptyProcess.kill();
  });
  process.once('SIGTERM', () => {
    restoreTerminal();
    ptyProcess.kill();
  });

  ptyProcess.onData(data => {
    if (!isMenuOpen) {
      process.stdout.write(showIndicator ? injectTitlePrefix(data, INDICATOR_PREFIX) : data);
    }
  });
  process.stdout.on('resize', onResize);

  onInput = (key) => {
    if (isTyping && currentTypingSpeed > 0) return;
    if (HOTKEYS.includes(key)) { openMenu(); return; }
    if (MACRO_KEYS[key]) { runMacro(MACRO_KEYS[key]); return; }
    if (!isMenuOpen) ptyProcess.write(key);
  };

  const setupTerminal = () => {
    process.stdin.removeListener('data', onInput);
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', onInput);
  };

  setupTerminal();

  async function runMacro(id) {
    if (macroDepth > 5) return;
    try {
      const settings = loadSettings();
      const sequence = settings.macros && settings.macros[id];
      if (sequence) {
        macroDepth++;
        await executeMacro(sequence);
        macroDepth--;
      }
    } catch (e) {
      process.stderr.write(`neco: failed to run macro ${id}: ${e.message}\n`);
    }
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
      } else if (part.type === 'token' && isWaitToken(token)) {
        await new Promise(r => setTimeout(r, waitTokenMs(token)));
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
    const CommanderUI = require('./src/commander-ui');

    new CommanderUI(
      (selectedPath) => closeMenu(() => ptyProcess.write(selectedPath)),
      () => closeMenu(),
      INVOCATION_CWD
    );
  }

  function closeMenu(callback) {
    process.stdout.write(ALT_SCREEN_EXIT);
    process.stdout.write(ENABLE_WIN32_INPUT);
    setTimeout(() => {
      isMenuOpen = false;
      showIndicator = getShowIndicator();
      if (showIndicator) process.stdout.write(`\x1b]0;${INDICATOR_PREFIX}neco\x07`);
      setupTerminal();
      ptyProcess.resize(process.stdout.columns, process.stdout.rows);
      if (callback) callback();
    }, 100);
  }

  ptyProcess.onExit(({ exitCode }) => {
    process.stdout.removeListener('resize', onResize);
    restoreTerminal();
    if (showIndicator) process.stdout.write('\x1b]0;\x07');
    process.exit(exitCode);
  });
}, shellMode ? 3500 : 2000);
