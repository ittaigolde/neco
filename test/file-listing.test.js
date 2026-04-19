const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const {
  formatFileHeader,
  formatFileRow,
  nextFileSort,
  readDirectoryListing,
  sortFileEntries
} = require('../src/file-listing');

function fixtureDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'neco-file-listing-test-'));
}

test('readDirectoryListing separates directories and files', () => {
  const dir = fixtureDir();
  fs.mkdirSync(path.join(dir, 'docs'));
  fs.writeFileSync(path.join(dir, 'README.md'), 'hello');

  const listing = readDirectoryListing(dir);
  assert.deepEqual(listing.directories, ['docs']);
  assert.equal(listing.files.length, 1);
  assert.equal(listing.files[0].name, 'README.md');
  assert.equal(listing.files[0].size, 5);
});

test('sortFileEntries sorts by name and size', () => {
  const entries = [
    { name: 'b.txt', size: 1, birthtime: new Date(0), mtime: new Date(0) },
    { name: 'a.txt', size: 3, birthtime: new Date(0), mtime: new Date(0) }
  ];

  assert.deepEqual(sortFileEntries(entries, { col: 'name', dir: 'asc' }).map(e => e.name), ['a.txt', 'b.txt']);
  assert.deepEqual(sortFileEntries(entries, { col: 'size', dir: 'desc' }).map(e => e.name), ['a.txt', 'b.txt']);
});

test('sortFileEntries sorts by created and updated dates', () => {
  const entries = [
    { name: 'old.txt', size: 1, birthtime: new Date('2020-01-01'), mtime: new Date('2026-01-01') },
    { name: 'new.txt', size: 1, birthtime: new Date('2026-01-01'), mtime: new Date('2020-01-01') }
  ];

  assert.deepEqual(sortFileEntries(entries, { col: 'cre', dir: 'desc' }).map(e => e.name), ['new.txt', 'old.txt']);
  assert.deepEqual(sortFileEntries(entries, { col: 'upd', dir: 'desc' }).map(e => e.name), ['old.txt', 'new.txt']);
});

test('nextFileSort toggles existing column and starts new columns ascending', () => {
  assert.deepEqual(nextFileSort({ col: 'name', dir: 'asc' }, 'name'), { col: 'name', dir: 'desc' });
  assert.deepEqual(nextFileSort({ col: 'name', dir: 'desc' }, 'size'), { col: 'size', dir: 'asc' });
});

test('formatFileHeader includes active sort indicator', () => {
  assert.equal(
    formatFileHeader(32, { col: 'name', dir: 'asc' }),
    '{bold}Name↑   SIZE CRE       UPD      {/bold}'
  );
});

test('formatFileRow truncates long names and formats metadata', () => {
  const row = formatFileRow({
    name: 'very-long-filename.txt',
    size: 1024,
    birthtime: new Date('2026-04-09T12:00:00Z'),
    mtime: new Date('2026-04-10T12:00:00Z')
  }, 32);

  assert.equal(row, 'very-…    1K Apr  9 26 Apr 10 26');
});
