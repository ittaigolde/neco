const pty = require('node-pty');
const path = require('path');

const tools = [
  { name: 'claude', action: 'Referencing a Download' },
  { name: 'gemini', action: 'Analyzing a Screenshot' },
  { name: 'npm', action: 'Navigating Filesystem' }
];

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function type(ptyProc, text, speed = 70) {
  for (const char of text) {
    ptyProc.write(char);
    await sleep(speed);
  }
}

async function runDemo(toolConfig) {
  console.log(`\n\x1b[1;34m>>> SCENE: ${toolConfig.name.toUpperCase()} - ${toolConfig.action}\x1b[0m`);
  await sleep(1000);

  const ptyProc = pty.spawn(process.execPath, [path.join(__dirname, '..', 'dis-cli.js'), toolConfig.name], {
    name: 'xterm-256color',
    cols: process.stdout.columns,
    rows: process.stdout.rows,
    cwd: process.cwd(),
    env: process.env
  });

  ptyProc.onData(data => process.stdout.write(data));

  // Wait for heavy tools to load (Increased to 12s for safety)
  await sleep(12000);

  // Type question
  await type(ptyProc, `Hey ${toolConfig.name}, check this file: `);
  await sleep(2000);

  // Trigger Hotkey
  console.log('\n\x1b[2m[DRIVER: Sending Alt-1]\x1b[0m');
  ptyProc.write('\x1b[49;2;49;1;2;1_');
  await sleep(5000); 

  // Navigate (Be very deliberate)
  console.log('\x1b[2m[DRIVER: Navigating UI]\x1b[0m');
  ptyProc.write('d'); // Focus directories
  await sleep(1000);
  ptyProc.write('\t'); // Switch to Files
  await sleep(1000);
  ptyProc.write('\x1b[B'); // Down Arrow
  await sleep(1000);
  ptyProc.write('\x1b[B'); // Down Arrow again
  await sleep(1000);
  
  console.log('\x1b[2m[DRIVER: Pressing Enter]\x1b[0m');
  ptyProc.write('\r'); 
  
  // Wait for return transition
  await sleep(4000); 
  
  // Submit
  console.log('\x1b[2m[DRIVER: Submitting prompt]\x1b[0m');
  await type(ptyProc, ' can you explain what this is?\r'); 
  
  await sleep(8000); // Wait for some AI response
  ptyProc.write('\u0003'); // Stop response
  await sleep(2000);
  await type(ptyProc, 'exit\r');
  
  await sleep(2000);
  ptyProc.kill();
  
  return new Promise(resolve => ptyProc.onExit(resolve));
}

async function start() {
  console.clear();
  console.log('\x1b[1;32mNECO DEMO RECORDING INITIALIZED\x1b[0m');
  console.log('\x1b[2mPlease ensure your terminal is focused and large.\x1b[0m');
  await sleep(3000);

  for (const tool of tools) {
    try {
      await runDemo(tool);
    } catch (e) {
      console.error(e);
    }
    await sleep(3000);
  }

  console.log('\n\x1b[1;32mDEMO COMPLETE.\x1b[0m');
  process.exit(0);
}

start();
