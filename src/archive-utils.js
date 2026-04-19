const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const tar = require('tar');

const NECO_TEMP_DIR = path.join(os.tmpdir(), 'neco-extract');

function normalizeArchivePath(entryPath) {
  const normalized = entryPath.replace(/\\/g, '/').replace(/^[a-zA-Z]:/, '').replace(/^\/+/, '');
  const parts = [];
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return null;
    parts.push(part);
  }
  return parts.length ? parts.join('/') : null;
}

function archiveTempRoot(archivePath) {
  const stat = fs.statSync(archivePath);
  const key = `${path.resolve(archivePath)}:${stat.size}:${stat.mtimeMs}`;
  const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
  const name = path.basename(archivePath).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return path.join(NECO_TEMP_DIR, `${name}-${hash}`);
}

function getArchiveType(filename) {
  const name = filename.toLowerCase();
  if (name.endsWith('.tar.gz')) return 'tar';
  const ext = path.extname(name);
  if (ext === '.zip') return 'zip';
  if (ext === '.tar') return 'tar';
  if (ext === '.tgz') return 'tar';
  if (ext === '.gz' && name.endsWith('.tar.gz')) return 'tar';
  return null;
}

function readArchiveEntries(fullPath, type = getArchiveType(fullPath)) {
  const entries = [];
  if (type === 'zip') {
    const zip = new AdmZip(fullPath);
    for (const entry of zip.getEntries()) {
      const normalizedPath = normalizeArchivePath(entry.entryName);
      if (!normalizedPath) continue;
      entries.push({
        path: normalizedPath,
        isDirectory: entry.isDirectory,
        size: entry.header.size,
        time: entry.header.time
      });
    }
  } else if (type === 'tar') {
    tar.list({
      file: fullPath,
      sync: true,
      onReadEntry: (entry) => {
        const normalizedPath = normalizeArchivePath(entry.path);
        if (!normalizedPath) return;
        if (entry.type !== 'File' && entry.type !== 'Directory') return;
        entries.push({
          path: normalizedPath,
          isDirectory: entry.type === 'Directory',
          size: entry.size || 0,
          time: entry.mtime || new Date(0)
        });
      }
    });
  }
  return entries;
}

function extractArchiveFile(archivePath, archiveType, entryPath) {
  const safeEntryPath = normalizeArchivePath(entryPath);
  if (!safeEntryPath) return null;

  const root = archiveTempRoot(archivePath);
  const destPath = path.join(root, ...safeEntryPath.split('/'));
  if (fs.existsSync(destPath)) return destPath;

  fs.mkdirSync(path.dirname(destPath), { recursive: true });

  if (archiveType === 'zip') {
    const zip = new AdmZip(archivePath);
    const entry = zip.getEntries().find((candidate) => normalizeArchivePath(candidate.entryName) === safeEntryPath);
    if (!entry) return null;
    fs.writeFileSync(destPath, entry.getData());
  } else if (archiveType === 'tar') {
    fs.mkdirSync(root, { recursive: true });
    tar.extract({
      file: archivePath,
      cwd: root,
      sync: true,
      filter: (entryName, entry) => {
        return entry.type === 'File' && normalizeArchivePath(entryName) === safeEntryPath;
      }
    });
    if (!fs.existsSync(destPath)) return null;
  }
  return destPath;
}

module.exports = {
  NECO_TEMP_DIR,
  archiveTempRoot,
  extractArchiveFile,
  getArchiveType,
  normalizeArchivePath,
  readArchiveEntries
};
