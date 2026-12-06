const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const prismaCli = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const nextCli = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const port = process.env.SERVER_PORT || process.env.PORT || '3000';

fs.mkdirSync(path.join(root, 'bot', 'data'), { recursive: true });

const setup = spawnSync(process.execPath, [prismaCli, 'db', 'push'], {
  cwd: root,
  env: process.env,
  stdio: 'inherit',
});

if (setup.error) throw setup.error;
if (setup.status !== 0) {
  process.exit(setup.status || 1);
}

const linkData = spawnSync(
  process.execPath,
  [tsxCli, path.join(root, 'scripts', 'sync-shared-data.ts')],
  {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  },
);

if (linkData.error) throw linkData.error;
if (linkData.status !== 0) {
  process.exit(linkData.status || 1);
}

const children = [
  spawn(process.execPath, [nextCli, 'start', '-H', '0.0.0.0', '-p', port], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  }),
  spawn(process.execPath, [path.join(root, 'bot', 'start.js')], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  }),
];

let stopping = false;

function stop(signal, exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill(signal);
  }
}

for (const child of children) {
  child.on('error', (error) => {
    console.error('No se pudo iniciar un proceso de la aplicacion:', error);
    stop('SIGTERM', 1);
  });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`Un proceso de la aplicacion terminó (${code ?? signal}).`);
    stop('SIGTERM', code || 1);
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop(signal, 0));
}
