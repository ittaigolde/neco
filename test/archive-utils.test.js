const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const AdmZip = require('adm-zip');
const tar = require('tar');
const {
  archiveTempRoot,
  extractArchiveFile,
  getArchiveType,
  normalizeArchivePath,
  readArchiveEntries
} = require('../src/archive-utils');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'neco-archive-test-'));
}

test('getArchiveType detects supported archive extensions', () => {
  assert.equal(getArchiveType('a.zip'), 'zip');
  assert.equal(getArchiveType('a.tar'), 'tar');
  assert.equal(getArchiveType('a.tgz'), 'tar');
  assert.equal(getArchiveType('a.tar.gz'), 'tar');
  assert.equal(getArchiveType('a.gz'), null);
});

test('normalizeArchivePath rejects traversal and normalizes safe paths', () => {
  assert.equal(normalizeArchivePath('/root/file.txt'), 'root/file.txt');
  assert.equal(normalizeArchivePath('C:\\root\\file.txt'), 'root/file.txt');
  assert.equal(normalizeArchivePath('../file.txt'), null);
});

test('archiveTempRoot is stable for the same archive metadata', () => {
  const dir = tempDir();
  const archive = path.join(dir, 'sample.zip');
  fs.writeFileSync(archive, 'zip bytes');
  assert.equal(archiveTempRoot(archive), archiveTempRoot(archive));
});

test('readArchiveEntries and extractArchiveFile support zip archives', () => {
  const dir = tempDir();
  const archive = path.join(dir, 'sample.zip');
  const zip = new AdmZip();
  zip.addFile('folder/file.txt', Buffer.from('hello'));
  zip.writeZip(archive);

  const entries = readArchiveEntries(archive, 'zip');
  assert.equal(entries.some((entry) => entry.path === 'folder/file.txt'), true);
  const extracted = extractArchiveFile(archive, 'zip', 'folder/file.txt');
  assert.equal(fs.readFileSync(extracted, 'utf8'), 'hello');
});

test('readArchiveEntries and extractArchiveFile support tar archives', () => {
  const dir = tempDir();
  const source = path.join(dir, 'src');
  const archive = path.join(dir, 'sample.tar');
  fs.mkdirSync(path.join(source, 'folder'), { recursive: true });
  fs.writeFileSync(path.join(source, 'folder', 'file.txt'), 'hello');
  tar.c({ cwd: source, file: archive, sync: true }, ['folder/file.txt']);

  const entries = readArchiveEntries(archive, 'tar');
  assert.equal(entries.some((entry) => entry.path === 'folder/file.txt'), true);
  const extracted = extractArchiveFile(archive, 'tar', 'folder/file.txt');
  assert.equal(fs.readFileSync(extracted, 'utf8'), 'hello');
});
