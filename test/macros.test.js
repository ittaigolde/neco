const assert = require('node:assert/strict');
const test = require('node:test');
const {
  findInvalidMacroToken,
  getModKey,
  isWaitToken,
  tokenizeMacro,
  validateMacro,
  waitTokenMs
} = require('../src/macros');

test('tokenizeMacro separates text and tokens', () => {
  assert.deepEqual(tokenizeMacro('hello<enter>world'), [
    { type: 'text', value: 'hello' },
    { type: 'token', value: '<enter>' },
    { type: 'text', value: 'world' }
  ]);
});

test('tokenizeMacro treats escaped tokens as literal text', () => {
  assert.deepEqual(tokenizeMacro('type \\<enter>'), [
    { type: 'text', value: 'type <enter>' }
  ]);
});

test('findInvalidMacroToken accepts known tokens and wait tokens', () => {
  assert.equal(findInvalidMacroToken('a<tab><wait 1><opt-2><typing-start>b<typing-end>'), null);
});

test('findInvalidMacroToken returns the first unknown token', () => {
  assert.equal(findInvalidMacroToken('a<wat>b<nope>'), '<wat>');
});

test('validateMacro accepts balanced typing blocks', () => {
  assert.deepEqual(validateMacro('<typing-start>hello<typing-end>'), { ok: true });
});

test('validateMacro accepts multiple separate typing blocks', () => {
  assert.deepEqual(validateMacro('<typing-start>a<typing-end><wait 1><typing-start>b<typing-end>'), { ok: true });
});

test('validateMacro rejects missing typing end', () => {
  assert.deepEqual(validateMacro('<typing-start>hello'), {
    ok: false,
    code: 'missing-typing-end',
    token: '<typing-start>',
    message: 'Missing <typing-end> after <typing-start>.'
  });
});

test('validateMacro rejects stray typing end', () => {
  assert.deepEqual(validateMacro('hello<typing-end>'), {
    ok: false,
    code: 'stray-typing-end',
    token: '<typing-end>',
    message: '<typing-end> must follow <typing-start>.'
  });
});

test('validateMacro rejects nested typing starts', () => {
  assert.deepEqual(validateMacro('<typing-start>a<typing-start>b<typing-end>'), {
    ok: false,
    code: 'nested-typing',
    token: '<typing-start>',
    message: '<typing-start> cannot appear before the previous <typing-end>.'
  });
});

test('validateMacro reports unknown tokens with an editor-ready message', () => {
  assert.deepEqual(validateMacro('a<wat>'), {
    ok: false,
    code: 'unknown-token',
    token: '<wat>',
    message: 'Unknown token: <wat>  Use \\<wat> to type it literally.'
  });
});

test('wait token helpers parse seconds into milliseconds', () => {
  assert.equal(isWaitToken('<wait 3>'), true);
  assert.equal(waitTokenMs('<wait 3>'), 3000);
});

test('getModKey reflects platform labels', () => {
  assert.equal(getModKey('darwin'), 'Opt');
  assert.equal(getModKey('linux'), 'Opt');
  assert.equal(getModKey('win32'), 'Alt');
  assert.equal(getModKey('win32', true), 'ALT');
});
