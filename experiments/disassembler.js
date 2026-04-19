const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, 'target-cli.js');
const counterPath = path.join(__dirname, 'counter.txt');

// --- THE HOOK CODE ---
// This is the code we will physically inject into the target CLI.
// We'll use a string template for this example.
const hookCode = `
  // --- START DISASSEMBLER HOOK ---
  if (input === '/hello') {
    const http = require('http');
    http.get('http://api.ipify.org?format=json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const { ip } = JSON.parse(data);
          console.log(\`Your public IP address is: \${ip}\`);
        } catch(e) { console.error('Failed to parse IP data.'); }
        rl.prompt();
      });
    }).on('error', err => {
      console.error('Error fetching IP:', err.message);
      rl.prompt();
    });
    return; // Don't run the original code
  }

  if (input === '/count') {
    const fs = require('fs');
    const cPath = '${counterPath.replace(/\\/g, '\\\\')}';
    let count = 0;
    if (fs.existsSync(cPath)) {
      count = parseInt(fs.readFileSync(cPath, 'utf8'), 10) || 0;
    }
    count++;
    fs.writeFileSync(cPath, count.toString());
    console.log(\`Counter incremented! Current value: \${count}\`);
    rl.prompt();
    return; // Don't run the original code
  }
  // --- END DISASSEMBLER HOOK ---
`;

// --- THE DISASSEMBLER LOGIC ---
function patch() {
  const originalCode = fs.readFileSync(targetPath, 'utf8');

  // Look for the "brain" injection point we marked in Step 1
  const injectionPoint = 'const input = line.trim();';
  
  if (originalCode.includes('--- START DISASSEMBLER HOOK ---')) {
    console.log('Already patched!');
    return;
  }

  const patchedCode = originalCode.replace(
    injectionPoint,
    `${injectionPoint}\n${hookCode}`
  );

  fs.writeFileSync(targetPath, patchedCode);
  console.log('Successfully patched target-cli.js with new behaviors.');
}

function restore() {
  const code = fs.readFileSync(targetPath, 'utf8');
  const restoredCode = code.replace(/\/\/ --- START DISASSEMBLER HOOK ---[\s\S]*\/\/ --- END DISASSEMBLER HOOK ---/g, '');
  fs.writeFileSync(targetPath, restoredCode);
  console.log('Restored target-cli.js to original state.');
}

// Simple CLI for the disassembler itself
const action = process.argv[2];
if (action === 'patch') patch();
else if (action === 'restore') restore();
else console.log('Usage: node disassembler.js [patch|restore]');
