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

test('saveSettings persists normalized settings', () => {
  const file = tempFile('settings.json');
  saveSettings({ showIndicator: false, macros: { 2: 'echo' } }, file);
  assert.equal(getShowIndicator(file), false);
  assert.deepEqual(loadSettings(file).macros, { 2: 'echo' });
});
