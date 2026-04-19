const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');
const test = require('node:test');

test('neco help prints without loading the PTY runtime', () => {
  const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'dis-cli.js'), '--help'], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8'
  });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage: neco/);
  assert.match(result.stdout, /Hotkeys:/);
});
