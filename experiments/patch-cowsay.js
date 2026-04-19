const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, 'node_modules', 'cowsay', 'cli.js');

const hookCode = `
// --- DISASSEMBLER START ---
if (argv._.includes('magic')) {
  console.log('--- MONKEY PATCH DETECTED ---');
  argv._ = ['I HAVE BEEN PATCHED!'];
  argv.e = '$$'; // Dollar sign eyes
  argv.f = 'dragon'; // Change the cow to a dragon
}
// --- DISASSEMBLER END ---
`;

function patch() {
  const code = fs.readFileSync(targetPath, 'utf8');
  if (code.includes('--- DISASSEMBLER START ---')) {
    console.log('Already patched!');
    return;
  }

  const injectionPoint = 'const argv = yargs.argv;';
  const patchedCode = code.replace(injectionPoint, `${injectionPoint}\n${hookCode}`);
  
  fs.writeFileSync(targetPath, patchedCode);
  console.log('Patched cowsay/cli.js successfully!');
}

function restore() {
  const code = fs.readFileSync(targetPath, 'utf8');
  const restoredCode = code.replace(/\/\/ --- DISASSEMBLER START ---[\s\S]*\/\/ --- DISASSEMBLER END ---/g, '');
  fs.writeFileSync(targetPath, restoredCode);
  console.log('Restored cowsay/cli.js to original.');
}

const action = process.argv[2];
if (action === 'patch') patch();
else if (action === 'restore') restore();
else console.log('Usage: node patch-cowsay.js [patch|restore]');
