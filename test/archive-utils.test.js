const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const AdmZip = require('adm-zip');
const tar = require('tar');
const {
  archiveTempRoot,
  buildArchiveTree,
  extractArchiveFile,
  getArchiveContentsAt,
  getArchiveType,
  normalizeArchivePath,
  readArchiveFileBuffer,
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

test('buildArchiveTree adds implied parent directories and sorts entries', () => {
  const time = new Date('2026-04-19T00:00:00Z');
  const tree = buildArchiveTree([
    { path: 'z/file.txt', isDirectory: false, size: 1, time },
    { path: 'a/b/c.txt', isDirectory: false, size: 2, time },
    { path: 'a/d/', isDirectory: true, size: 0, time }
  ]);

  assert.deepEqual(tree.dirs, ['a', 'a/b', 'a/d', 'z']);
  assert.deepEqual(tree.files.map((file) => file.path), ['a/b/c.txt', 'z/file.txt']);
});

test('getArchiveContentsAt returns immediate children for root and nested paths', () => {
  const time = new Date('2026-04-19T00:00:00Z');
  const tree = buildArchiveTree([
    { path: 'folder/a.txt', isDirectory: false, size: 1, time },
    { path: 'folder/nested/b.txt', isDirectory: false, size: 2, time },
    { path: 'root.txt', isDirectory: false, size: 3, time }
  ]);

  const root = getArchiveContentsAt(tree, '/');
  assert.deepEqual(root.dirs, ['folder']);
  assert.deepEqual(root.files.map((file) => file.name), ['root.txt']);

  const folder = getArchiveContentsAt(tree, 'folder');
  assert.deepEqual(folder.dirs, ['nested']);
  assert.deepEqual(folder.files, [
    { name: 'a.txt', size: 1, time, fullPath: 'folder/a.txt' }
  ]);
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
  assert.equal(readArchiveFileBuffer(archive, 'zip', 'folder/file.txt').toString('utf8'), 'hello');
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
  assert.equal(readArchiveFileBuffer(archive, 'tar', 'folder/file.txt').toString('utf8'), 'hello');
});

test('readArchiveFileBuffer rejects traversal and missing entries', () => {
  const dir = tempDir();
  const archive = path.join(dir, 'sample.zip');
  const zip = new AdmZip();
  zip.addFile('folder/file.txt', Buffer.from('hello'));
  zip.writeZip(archive);

  assert.equal(readArchiveFileBuffer(archive, 'zip', '../file.txt'), null);
  assert.equal(readArchiveFileBuffer(archive, 'zip', 'missing.txt'), null);
});
