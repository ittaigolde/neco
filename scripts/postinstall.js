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
