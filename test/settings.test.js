const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const {
  getShowIndicator,
  loadSettings,
  normalizeSettings,
  saveSettings
} = require('../src/settings');

function tempFile(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-settings-test-'));
  return path.join(dir, name);
}

test('loadSettings returns defaults for missing files', () => {
  const settings = loadSettings(tempFile('missing.json'));
  assert.equal(settings.showIndicator, true);
  assert.equal(settings.pathFormat, '@"$PATH"');
  assert.deepEqual(settings.macros, {});
});

test('loadSettings recovers from corrupted JSON', () => {
  const file = tempFile('settings.json');
  fs.writeFileSync(file, '{bad json');
  const settings = loadSettings(file);
  assert.equal(settings.showIndicator, true);
});

test('normalizeSettings fills missing nested settings', () => {
  const settings = normalizeSettings({ fileSort: { col: 'size' }, textExtensions: 'bad' });
  assert.deepEqual(settings.fileSort, { col: 'size', dir: 'asc' });
  assert.equal(Array.isArray(settings.textExtensions), true);
});

test('normalizeSettings rejects invalid pane, path format, and sort values', () => {
  const settings = normalizeSettings({
    lastActivePane: 'bad',
    pathFormat: 'bad $PATH',
    fileSort: { col: 'bad', dir: 'sideways' }
  });

  assert.equal(settings.lastActivePane, 'dir');
  assert.equal(settings.pathFormat, '@"$PATH"');
  assert.deepEqual(settings.fileSort, { col: 'name', dir: 'asc' });
});

test('normalizeSettings keeps valid pane, path format, and sort values', () => {
  const settings = normalizeSettings({
    lastActivePane: 'macro',
    pathFormat: '$PATH',
    fileSort: { col: 'upd', dir: 'desc' }
  });

  assert.equal(settings.lastActivePane, 'macro');
  assert.equal(settings.pathFormat, '$PATH');
  assert.deepEqual(settings.fileSort, { col: 'upd', dir: 'desc' });
});

test('normalizeSettings coerces booleans to defaults when invalid', () => {
  const settings = normalizeSettings({
    showIndicator: 'false',
    showMacros: 0,
    autoExtractArchive: 'yes'
  });

  assert.equal(settings.showIndicator, true);
  assert.equal(settings.showMacros, true);
  assert.equal(settings.autoExtractArchive, false);
});

test('normalizeSettings filters favorites and text extensions to strings', () => {
  const settings = normalizeSettings({
    favorites: ['/tmp', 42, null, '~/Downloads'],
    textExtensions: ['.txt', false, '.md']
  });

  assert.deepEqual(settings.favorites, ['/tmp', '~/Downloads']);
  assert.deepEqual(settings.textExtensions, ['.txt', '.md']);
});

test('normalizeSettings preserves null favorites default', () => {
  assert.equal(normalizeSettings({ favorites: null }).favorites, null);
});

test('normalizeSettings filters macros to valid slots, string values, and valid syntax', () => {
  const settings = normalizeSettings({
    macros: {
      1: 'nope',
      2: 'echo',
      9: '<enter>',
      10: 'nope',
      x: 'nope',
      3: 123,
      4: '<typing-start>missing end',
      5: '<unknown>',
      6: 'before<typing-start>typed<typing-end>after'
    }
  });

  assert.deepEqual(settings.macros, {
    2: 'echo',
    6: 'before<typing-start>typed<typing-end>after',
    9: '<enter>'
  });
});

test('loadSettings drops invalid hand-edited macro syntax', () => {
  const file = tempFile('settings.json');
  fs.writeFileSync(file, JSON.stringify({
    macros: {
      2: '<typing-start>well hello<typing-end>',
      6: 'This should be a test <typing-start>this is typing'
    }
  }));

  assert.deepEqual(loadSettings(file).macros, {
    2: '<typing-start>well hello<typing-end>'
  });
});

test('saveSettings persists normalized settings', () => {
  const file = tempFile('settings.json');
  saveSettings({ showIndicator: false, macros: { 2: 'echo', 1: 'drop' } }, file);
  assert.equal(getShowIndicator(file), false);
  assert.deepEqual(loadSettings(file).macros, { 2: 'echo' });
});

test('saveSettings creates parent directories and leaves no temp file behind', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-settings-test-'));
  const file = path.join(dir, 'nested', 'settings.json');
  saveSettings({ pathFormat: '$PATH' }, file);

  assert.equal(loadSettings(file).pathFormat, '$PATH');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['settings.json']);
});
