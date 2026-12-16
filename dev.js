'use strict';
const { spawn } = require('child_process');

const isWin = process.platform === 'win32';
const procs = [
  spawn('node', ['server.js'], { stdio: 'inherit' }),
  spawn(isWin ? 'npx.cmd' : 'npx', ['vite'], { stdio: 'inherit', shell: isWin }),
];

function shutdown() {
  for (const p of procs) {
    try { p.kill(); } catch (_) {}
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
procs.forEach((p) => p.on('exit', (code) => {
  if (code && code !== 0) console.error(`Process exited with code ${code}`);
}));
