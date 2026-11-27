import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// server/src (або server/dist) → корінь проєкту
export const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(resolve(ROOT_DIR, '.env'));

function fromRoot(path: string): string {
  return isAbsolute(path) ? path : resolve(ROOT_DIR, path);
}

export const config = {
  password: process.env.QUIZ_PASSWORD ?? '',
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  dbPath: fromRoot(process.env.DB_PATH ?? 'data/quizz.sqlite'),
  uploadsDir: fromRoot(process.env.UPLOADS_DIR ?? 'data/uploads'),
  clientDist: resolve(ROOT_DIR, 'client', 'dist'),
};
