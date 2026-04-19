#!/usr/bin/env node
const path = require('path');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'target-cli> '
});

console.log('--- Target CLI Started ---');
rl.prompt();

rl.on('line', (line) => {
  const input = line.trim();

  // --- START DISASSEMBLER HOOK ---
  if (input === '/hello') {
    const http = require('http');
    http.get('http://api.ipify.org?format=json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const { ip } = JSON.parse(data);
          console.log(`Your public IP address is: ${ip}`);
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
    const cPath = path.join(__dirname, 'counter.txt');
    let count = 0;
    if (fs.existsSync(cPath)) {
      count = parseInt(fs.readFileSync(cPath, 'utf8'), 10) || 0;
    }
    count++;
    fs.writeFileSync(cPath, count.toString());
    console.log(`Counter incremented! Current value: ${count}`);
    rl.prompt();
    return; // Don't run the original code
  }
  // --- END DISASSEMBLER HOOK ---

  
  if (input === 'exit') {
    rl.close();
    return;
  }

  // This is the "brain" of the CLI. 
  // We will patch this area to intercept commands.
  console.log(`Echo: ${input}`);
  
  rl.prompt();
}).on('close', () => {
  console.log('Exiting...');
  process.exit(0);
});
