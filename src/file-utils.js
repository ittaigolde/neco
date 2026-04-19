const path = require('path');

const DEFAULT_TEXT_EXTENSIONS = [
  '.txt', '.md', '.mdx', '.js', '.ts', '.jsx', '.tsx', '.json', '.yml', '.yaml',
  '.xml', '.html', '.css', '.scss', '.sh', '.bash', '.zsh', '.py', '.rb', '.go',
  '.rs', '.c', '.cpp', '.h', '.java', '.toml', '.ini', '.cfg', '.conf', '.env',
  '.log', '.csv', '.sql', '.graphql', '.vue', '.svelte', '.astro', '.lock',
  '.mjs', '.cjs', '.bat', '.cmd', '.ps1', '.php', '.pl', '.swift', '.kt',
  '.gradle', '.makefile', '.dockerfile', '.gitignore', '.editorconfig'
];

const TEXT_BASENAMES = new Set([
  'makefile',
  'dockerfile',
  '.gitignore',
  '.editorconfig',
  'license',
  'readme'
]);

function formatSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) return `${Math.ceil(bytes / (1024 * 1024 * 1024))}G`;
  if (bytes >= 1024 * 1024) return `${Math.ceil(bytes / (1024 * 1024))}M`;
  if (bytes >= 1024) return `${Math.ceil(bytes / 1024)}K`;
  return `${bytes}B`;
}

function formatDate(date) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[date.getMonth()];
  const d = String(date.getDate()).padStart(2, ' ');
  const y = String(date.getFullYear()).slice(2);
  return `${m} ${d} ${y}`;
}

function escapeBlessedTags(text) {
  return text.replace(/[{}]/g, (match) => match === '{' ? '{open}' : '{close}');
}

function isTextFile(filename, textExtensions = DEFAULT_TEXT_EXTENSIONS) {
  const extensions = textExtensions instanceof Set ? textExtensions : new Set(textExtensions);
  const ext = path.extname(filename).toLowerCase();
  if (extensions.has(ext)) return true;
  return TEXT_BASENAMES.has(path.basename(filename).toLowerCase());
}

function formatHex(buf) {
  const lines = [];
  const bytesPerLine = 16;
  for (let offset = 0; offset < buf.length; offset += bytesPerLine) {
    const slice = buf.slice(offset, offset + bytesPerLine);
    const addr = offset.toString(16).padStart(8, '0');
    const hexParts = [];
    for (let i = 0; i < bytesPerLine; i++) {
      if (i < slice.length) {
        hexParts.push(slice[i].toString(16).padStart(2, '0'));
      } else {
        hexParts.push('  ');
      }
    }
    const hex = hexParts.slice(0, 8).join(' ') + '  ' + hexParts.slice(8).join(' ');
    const ascii = Array.from(slice).map(b => (b >= 0x20 && b <= 0x7e) ? String.fromCharCode(b) : '.').join('');
    lines.push(`${addr}  ${hex}  ${ascii}`);
  }
  return lines.join('\n');
}

module.exports = {
  DEFAULT_TEXT_EXTENSIONS,
  escapeBlessedTags,
  formatDate,
  formatHex,
  formatSize,
  isTextFile
};
