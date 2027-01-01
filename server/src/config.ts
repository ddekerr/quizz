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

function readR2() {
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (process.env.R2_ACCOUNT_ID?.trim() ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com` : '');
  if (!bucket || !accessKeyId || !secretAccessKey || !endpoint) return null;
  return { endpoint: endpoint.replace(/\/+$/, ''), bucket, accessKeyId, secretAccessKey, region: 'auto' };
}

export const config = {
  password: process.env.QUIZ_PASSWORD ?? '',
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  // Хмарне сховище Cloudflare R2 (або будь-яке S3-сумісне). Якщо змінні не задані, хмара вимкнена.
  r2: readR2(),
  dbPath: fromRoot(process.env.DB_PATH ?? 'data/quizz.sqlite'),
  uploadsDir: fromRoot(process.env.UPLOADS_DIR ?? 'data/uploads'),
  clientDist: resolve(ROOT_DIR, 'client', 'dist'),
};
