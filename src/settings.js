const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULT_TEXT_EXTENSIONS } = require('./file-utils');

const SETTINGS_FILE = path.join(os.homedir(), '.dis-cli-settings.json');

const DEFAULT_SETTINGS = {
  lastCwd: null,
  favorites: null,
  lastActivePane: 'dir',
  macros: {},
  showIndicator: true,
  fileSort: { col: 'name', dir: 'asc' },
  pathFormat: '@"$PATH"',
  showMacros: true,
  textExtensions: DEFAULT_TEXT_EXTENSIONS,
  autoExtractArchive: false
};

function normalizeSettings(settings = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    macros: settings.macros && typeof settings.macros === 'object' ? settings.macros : {},
    fileSort: settings.fileSort && typeof settings.fileSort === 'object'
      ? { ...DEFAULT_SETTINGS.fileSort, ...settings.fileSort }
      : DEFAULT_SETTINGS.fileSort,
    textExtensions: Array.isArray(settings.textExtensions)
      ? settings.textExtensions
      : DEFAULT_SETTINGS.textExtensions
  };
}

function loadSettings(file = SETTINGS_FILE) {
  if (!fs.existsSync(file)) return { ...DEFAULT_SETTINGS };
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings, file = SETTINGS_FILE) {
  fs.writeFileSync(file, JSON.stringify(normalizeSettings(settings), null, 2));
}

function getShowIndicator(file = SETTINGS_FILE) {
  return loadSettings(file).showIndicator;
}

module.exports = {
  DEFAULT_SETTINGS,
  SETTINGS_FILE,
  getShowIndicator,
  loadSettings,
  normalizeSettings,
  saveSettings
};
