const fs = require('fs');
const path = require('path');
const { formatDate, formatSize } = require('./file-utils');

const SIZE_W = 5;
const DATE_W = 9;

function getFilePaneNameWidth(width) {
  return Math.max(4, width - SIZE_W - DATE_W - DATE_W - 3);
}

function readDirectoryListing(cwd) {
  const entries = fs.readdirSync(cwd, { withFileTypes: true });
  const directories = entries.filter(e => e.isDirectory()).map(e => e.name);
  const files = entries
    .filter(e => e.isFile())
    .map(e => {
      try {
        const stat = fs.statSync(path.join(cwd, e.name));
        return { name: e.name, size: stat.size, birthtime: stat.birthtime, mtime: stat.mtime };
      } catch (err) {
        return { name: e.name, size: 0, birthtime: new Date(0), mtime: new Date(0) };
      }
    });

  return { directories, files };
}

function sortFileEntries(entries, fileSort) {
  const { col, dir } = fileSort;
  const mult = dir === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    let cmp = 0;
    if (col === 'name') cmp = a.name.localeCompare(b.name);
    else if (col === 'size') cmp = a.size - b.size;
    else if (col === 'cre') cmp = a.birthtime - b.birthtime;
    else if (col === 'upd') cmp = a.mtime - b.mtime;
    return cmp * mult;
  });
}

function nextFileSort(currentSort, col) {
  if (currentSort.col === col) {
    return { col, dir: currentSort.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { col, dir: 'asc' };
}

function formatFileHeader(width, fileSort) {
  const nameW = getFilePaneNameWidth(width);

  const ind = (col) => {
    if (fileSort.col !== col) return '';
    return fileSort.dir === 'asc' ? '↑' : '↓';
  };

  const nameLbl = ('Name' + ind('name')).padEnd(nameW);
  const sizeLbl = ('SIZE' + ind('size')).padStart(SIZE_W);
  const creLbl = ('CRE' + ind('cre')).padEnd(DATE_W);
  const updLbl = ('UPD' + ind('upd')).padEnd(DATE_W);

  return `{bold}${nameLbl} ${sizeLbl} ${creLbl} ${updLbl}{/bold}`;
}

function formatFileRow(entry, width) {
  const nameW = getFilePaneNameWidth(width);
  const name = entry.name.length > nameW
    ? entry.name.slice(0, nameW - 1) + '…'
    : entry.name.padEnd(nameW);
  const size = formatSize(entry.size).padStart(SIZE_W);
  const cre = formatDate(entry.birthtime).padEnd(DATE_W);
  const upd = formatDate(entry.mtime).padEnd(DATE_W);

  return `${name} ${size} ${cre} ${upd}`;
}

module.exports = {
  formatFileHeader,
  formatFileRow,
  nextFileSort,
  readDirectoryListing,
  sortFileEntries
};
