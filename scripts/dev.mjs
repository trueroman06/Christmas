import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const frontend = fileURLToPath(new URL('../frontend/', import.meta.url));
const backend = fileURLToPath(new URL('../backend/', import.meta.url));
const vite = fileURLToPath(new URL('../frontend/node_modules/vite/bin/vite.js', import.meta.url));
if (!existsSync(vite)) {
  console.error('Сначала установи зависимости. npm --prefix frontend ci');
  process.exit(1);
}

const children = [];
let stopping = false;
let startupTimer;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  clearTimeout(startupTimer);
  process.exitCode = exitCode;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

function start(name, entryPoint, cwd, { args = [], env = process.env, ipc = false } = {}) {
  const stdio = ipc ? ['inherit', 'inherit', 'inherit', 'ipc'] : 'inherit';
  const child = spawn(process.execPath, [entryPoint, ...args], { cwd, env, stdio });
  children.push(child);
  child.on('error', (error) => {
    console.error(`${name}: ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping && code) console.error(`${name} остановился с кодом ${code}.`);
    stop(code ?? 1);
  });
  return child;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
const api = start('API', 'src/server.js', backend, { ipc: true });
startupTimer = setTimeout(() => {
  console.error('API не запустился за 15 секунд. Проверь вывод сервера выше.');
  stop(1);
}, 15_000);
api.once('message', (message) => {
  if (stopping || message?.type !== 'api-ready') return;
  clearTimeout(startupTimer);
  start('Vite', vite, frontend, {
    args: process.argv.slice(2),
    env: { ...process.env, PORT: String(message.port) },
  });
});
