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

function buildArchiveTree(entries) {
  const tree = { dirs: new Set(), files: [] };
  for (const entry of entries) {
    let p = entry.path;
    if (p.startsWith('/')) p = p.slice(1);
    if (p.endsWith('/')) p = p.slice(0, -1);
    if (!p) continue;

    if (entry.isDirectory) {
      tree.dirs.add(p);
      const parts = p.split('/');
      for (let i = 1; i < parts.length; i++) {
        tree.dirs.add(parts.slice(0, i).join('/'));
      }
    } else {
      tree.files.push({ path: p, size: entry.size, time: entry.time });
      const parts = p.split('/');
      for (let i = 1; i < parts.length; i++) {
        tree.dirs.add(parts.slice(0, i).join('/'));
      }
    }
  }

  return {
    dirs: [...tree.dirs].sort((a, b) => a.localeCompare(b)),
    files: tree.files.sort((a, b) => a.path.localeCompare(b.path))
  };
}

function getArchiveContentsAt(archiveTree, archivePath) {
  let prefix = archivePath === '/' ? '' : archivePath.replace(/^\//, '');
  const dirs = new Set();
  const files = [];

  for (const d of archiveTree.dirs) {
    if (prefix && !d.startsWith(prefix + '/')) continue;
    if (!prefix && d.includes('/')) {
      dirs.add(d.split('/')[0]);
      continue;
    }
    const relative = prefix ? d.slice(prefix.length + 1) : d;
    if (!relative || relative.includes('/')) {
      if (relative && !prefix) continue;
      if (relative && relative.includes('/')) {
        dirs.add(relative.split('/')[0]);
      }
      continue;
    }
    dirs.add(relative);
  }

  for (const f of archiveTree.files) {
    if (prefix && !f.path.startsWith(prefix + '/')) continue;
    const relative = prefix ? f.path.slice(prefix.length + 1) : f.path;
    if (!relative) continue;
    if (relative.includes('/')) {
      dirs.add(relative.split('/')[0]);
      continue;
    }
    files.push({ name: relative, size: f.size, time: f.time, fullPath: f.path });
  }

  files.sort((a, b) => a.name.localeCompare(b.name));
  return { dirs: [...dirs].sort((a, b) => a.localeCompare(b)), files };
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

function readArchiveFileBuffer(archivePath, archiveType, entryPath) {
  const safeEntryPath = normalizeArchivePath(entryPath);
  if (!safeEntryPath) return null;

  if (archiveType === 'zip') {
    const zip = new AdmZip(archivePath);
    const entry = zip.getEntries().find((candidate) => normalizeArchivePath(candidate.entryName) === safeEntryPath);
    if (!entry || entry.isDirectory) return null;
    return entry.getData();
  }

  if (archiveType === 'tar') {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neco-view-'));
    const destPath = path.join(root, ...safeEntryPath.split('/'));
    try {
      tar.extract({
        file: archivePath,
        cwd: root,
        sync: true,
        filter: (entryName, entry) => {
          return entry.type === 'File' && normalizeArchivePath(entryName) === safeEntryPath;
        }
      });
      if (!fs.existsSync(destPath)) return null;
      return fs.readFileSync(destPath);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  return null;
}

module.exports = {
  NECO_TEMP_DIR,
  archiveTempRoot,
  buildArchiveTree,
  extractArchiveFile,
  getArchiveContentsAt,
  getArchiveType,
  normalizeArchivePath,
  readArchiveFileBuffer,
  readArchiveEntries
};
