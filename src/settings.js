const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEFAULT_TEXT_EXTENSIONS } = require('./file-utils');
const { validateMacro } = require('./macros');

const SETTINGS_FILE = path.join(os.homedir(), '.dis-cli-settings.json');
const VALID_PANES = new Set(['dir', 'fav', 'file', 'macro']);
const VALID_PATH_FORMATS = new Set(['@"$PATH"', '"$PATH"', '$PATH']);
const VALID_SORT_COLS = new Set(['name', 'size', 'cre', 'upd']);
const VALID_SORT_DIRS = new Set(['asc', 'desc']);
const MACRO_SLOTS = new Set(['2', '3', '4', '5', '6', '7', '8', '9']);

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

function boolOrDefault(value, defaultValue) {
  return typeof value === 'boolean' ? value : defaultValue;
}

function stringOrDefault(value, defaultValue) {
  return typeof value === 'string' ? value : defaultValue;
}

function stringArrayOrDefault(value, defaultValue) {
  if (!Array.isArray(value)) return [...defaultValue];
  return value.filter(item => typeof item === 'string');
}

function normalizeMacros(macros) {
  if (!macros || typeof macros !== 'object' || Array.isArray(macros)) return {};
  const normalized = {};
  for (const [slot, value] of Object.entries(macros)) {
    if (MACRO_SLOTS.has(slot) && typeof value === 'string' && validateMacro(value).ok) {
      normalized[slot] = value;
    }
  }
  return normalized;
}

function normalizeFileSort(fileSort) {
  if (!fileSort || typeof fileSort !== 'object' || Array.isArray(fileSort)) {
    return { ...DEFAULT_SETTINGS.fileSort };
  }

  return {
    col: VALID_SORT_COLS.has(fileSort.col) ? fileSort.col : DEFAULT_SETTINGS.fileSort.col,
    dir: VALID_SORT_DIRS.has(fileSort.dir) ? fileSort.dir : DEFAULT_SETTINGS.fileSort.dir
  };
}

function normalizeSettings(settings = {}) {
  const source = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
  const pathFormat = VALID_PATH_FORMATS.has(source.pathFormat)
    ? source.pathFormat
    : DEFAULT_SETTINGS.pathFormat;

  return {
    lastCwd: stringOrDefault(source.lastCwd, DEFAULT_SETTINGS.lastCwd),
    favorites: source.favorites === null || source.favorites === undefined
      ? DEFAULT_SETTINGS.favorites
      : stringArrayOrDefault(source.favorites, []),
    lastActivePane: VALID_PANES.has(source.lastActivePane)
      ? source.lastActivePane
      : DEFAULT_SETTINGS.lastActivePane,
    macros: normalizeMacros(source.macros),
    showIndicator: boolOrDefault(source.showIndicator, DEFAULT_SETTINGS.showIndicator),
    fileSort: normalizeFileSort(source.fileSort),
    pathFormat,
    showMacros: boolOrDefault(source.showMacros, DEFAULT_SETTINGS.showMacros),
    textExtensions: stringArrayOrDefault(source.textExtensions, DEFAULT_SETTINGS.textExtensions),
    autoExtractArchive: boolOrDefault(source.autoExtractArchive, DEFAULT_SETTINGS.autoExtractArchive)
  };
}

function loadSettings(file = SETTINGS_FILE) {
  if (!fs.existsSync(file)) return normalizeSettings();
  try {
    return normalizeSettings(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (e) {
    return normalizeSettings();
  }
}

function saveSettings(settings, file = SETTINGS_FILE) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tempFile = path.join(dir, `.${path.basename(file)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tempFile, JSON.stringify(normalizeSettings(settings), null, 2));
  fs.renameSync(tempFile, file);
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
