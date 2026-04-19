const MAC_OPT_KEYS = { '™': 2, '£': 3, '¢': 4, '∞': 5, '§': 6, '¶': 7, '•': 8, 'ª': 9 };

const HOTKEYS = ['\x1b1', '\x1b[49;2;49;1;2;1_', '¡'];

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

const VALID_MACRO_TOKENS = new Set([
  ...Object.keys(TOKEN_MAP),
  '<typing-start>',
  '<typing-end>'
]);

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

function isWaitToken(token) {
  return /^<wait\s+\d+>$/.test(token);
}

function waitTokenMs(token) {
  const match = token.match(/\d+/);
  return parseInt(match ? match[0] : '1', 10) * 1000;
}

function findInvalidMacroToken(sequence) {
  const result = validateMacro(sequence);
  return result.code === 'unknown-token' ? result.token : null;
}

function validateMacro(sequence) {
  let typingOpen = false;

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
    if (!VALID_MACRO_TOKENS.has(token) && !isWaitToken(token)) {
      return {
        ok: false,
        code: 'unknown-token',
        token,
        message: `Unknown token: ${token}  Use \\${token} to type it literally.`
      };
    }

    if (token === '<typing-start>') {
      if (typingOpen) {
        return {
          ok: false,
          code: 'nested-typing',
          token,
          message: '<typing-start> cannot appear before the previous <typing-end>.'
        };
      }
      typingOpen = true;
    } else if (token === '<typing-end>') {
      if (!typingOpen) {
        return {
          ok: false,
          code: 'stray-typing-end',
          token,
          message: '<typing-end> must follow <typing-start>.'
        };
      }
      typingOpen = false;
    }
    i = end;
  }

  if (typingOpen) {
    return {
      ok: false,
      code: 'missing-typing-end',
      token: '<typing-start>',
      message: 'Missing <typing-end> after <typing-start>.'
    };
  }

  return { ok: true };
}

function getModKey(platform = process.platform, upper = false) {
  const key = platform === 'win32' ? 'Alt' : 'Opt';
  return upper ? key.toUpperCase() : key;
}

module.exports = {
  HOTKEYS,
  MACRO_KEYS,
  MAC_OPT_KEYS,
  TOKEN_MAP,
  VALID_MACRO_TOKENS,
  findInvalidMacroToken,
  getModKey,
  isWaitToken,
  tokenizeMacro,
  validateMacro,
  waitTokenMs
};
