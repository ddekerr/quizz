// Запуск продакшн-версії: збирає проєкт, якщо збірки ще немає, і стартує сервер.
import { existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const serverEntry = join(root, 'server', 'dist', 'index.js');
const clientEntry = join(root, 'client', 'dist', 'index.html');

const needBuild =
  process.argv.includes('--build') || !existsSync(serverEntry) || !existsSync(clientEntry);

if (needBuild) {
  console.log('Збираю проєкт (перший запуск або --build)…');
  const result = spawnSync('npm run build', { cwd: root, stdio: 'inherit', shell: true });
  if (result.status !== 0) {
    console.error('Збірка завершилась помилкою.');
    process.exit(result.status ?? 1);
  }
}

const child = spawn(process.execPath, [serverEntry], { cwd: root, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
