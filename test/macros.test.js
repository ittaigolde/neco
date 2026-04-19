const assert = require('node:assert/strict');
const test = require('node:test');
const {
  findInvalidMacroToken,
  getModKey,
  isWaitToken,
  tokenizeMacro,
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
