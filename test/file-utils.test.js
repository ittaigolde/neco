const assert = require('node:assert/strict');
const test = require('node:test');
const {
  escapeBlessedTags,
  formatDate,
  formatHex,
  formatSize,
  isTextFile
} = require('../src/file-utils');

test('formatSize uses compact units', () => {
  assert.equal(formatSize(12), '12B');
  assert.equal(formatSize(1024), '1K');
  assert.equal(formatSize(1024 * 1024 + 1), '2M');
});

test('formatDate keeps existing compact date format', () => {
  assert.equal(formatDate(new Date('2026-04-09T12:00:00Z')), 'Apr  9 26');
});

test('isTextFile detects extensions and known extensionless files', () => {
  assert.equal(isTextFile('README'), true);
  assert.equal(isTextFile('app.js'), true);
  assert.equal(isTextFile('image.png'), false);
});

test('formatHex renders offsets, hex bytes, and ascii', () => {
  assert.equal(formatHex(Buffer.from('AB')), '00000000  41 42                                             AB');
});

test('escapeBlessedTags escapes braces', () => {
  assert.equal(escapeBlessedTags('{x}'), '{open}x{close}');
});
