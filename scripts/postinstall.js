try {
  require('node-pty');
} catch (e) {
  console.error([
    '',
    '  +---------------------------------------------------------+',
    '  |  neco: node-pty failed to load.                         |',
    '  |                                                         |',
    '  |  node-pty is a native module that needs build tools.    |',
    '  |  Install them for your platform, then rebuild:          |',
    '  |                                                         |',
    '  |  macOS:   xcode-select --install                        |',
    '  |  Linux:   sudo apt install build-essential              |',
    '  |  Windows: npm install -g windows-build-tools            |',
    '  |                                                         |',
    '  |  Then run:  npm rebuild @ittaigolde/neco                |',
    '  +---------------------------------------------------------+',
    ''
  ].join('\n'));
}

try {
  const fs = require('fs');
  const path = require('path');
  const helperPath = path.join(
    __dirname,
    '..',
    'node_modules',
    'node-pty',
    'prebuilds',
    `${process.platform}-${process.arch}`,
    'spawn-helper'
  );

  if (process.platform !== 'win32' && fs.existsSync(helperPath)) {
    fs.chmodSync(helperPath, 0o755);
  }
} catch (e) {
  console.error(`neco: failed to repair node-pty spawn-helper permissions: ${e.message}`);
}
