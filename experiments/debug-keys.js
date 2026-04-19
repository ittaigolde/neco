process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding('utf8');

const CTRL_C_WIN32 = '1b5b31383b35363b303b303b303b315f';

console.log('NECO DEBUGGER: Press Alt-2, Alt-3, etc.');
console.log('To exit: Press Ctrl+C');

process.stdin.on('data', (key) => {
  const bytes = Buffer.from(key, 'utf8');
  const hex = bytes.toString('hex');
  
  console.log(`Hex: ${hex}`);
  
  // Check for standard Ctrl+C or your Win32 Ctrl+C sequence
  if (key === '\u0003' || hex === CTRL_C_WIN32) {
    console.log('Exiting debugger...');
    process.exit();
  }
});
