import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';
import { HttpError } from './errors.js';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/** Визначає тип за вмістом файлу, а не за заголовком від клієнта. SVG навмисно не підтримується. */
function sniffExtension(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 6 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** Зберігає картинку у папку uploads і повертає веб-шлях, який кладеться в базу. */
export async function saveImage(body: unknown): Promise<string> {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new HttpError(400, 'Файл порожній або має непідтримуваний тип (дозволено PNG, JPEG, WebP, GIF)');
  }
  const extension = sniffExtension(body);
  if (!extension) {
    throw new HttpError(400, 'Непідтримуваний формат картинки (дозволено PNG, JPEG, WebP, GIF)');
  }
  const name = `${randomUUID()}.${extension}`;
  await writeFile(join(config.uploadsDir, name), body);
  return `/uploads/${name}`;
}
