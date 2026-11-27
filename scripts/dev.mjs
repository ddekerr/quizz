// Режим розробки: сервер (tsx watch) і Vite запускаються разом.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

const children = ['server', 'client'].map((workspace) =>
  spawn(`npm run dev -w ${workspace}`, { cwd: root, stdio: 'inherit', shell: true }),
);

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 300);
}

for (const child of children) {
  child.on('exit', (code) => stopAll(code ?? 0));
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stopAll(0));
}
