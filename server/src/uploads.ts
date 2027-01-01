import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { cloudEnabled, cloudPut } from './cloud.js';
import { join } from 'node:path';
import { config } from './config.js';
import { HttpError } from './errors.js';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/flac',
];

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

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  flac: 'audio/flac',
};

export function contentTypeOf(fileName: string): string {
  return CONTENT_TYPES[fileName.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

/** Дзеркалить файл у хмару, якщо вона налаштована. Помилка не скасовує локальне збереження:
 *  публікація квізу дозавантажить усе, чого бракує. */
async function mirrorToCloud(name: string, body: Buffer): Promise<void> {
  if (!cloudEnabled()) return;
  try {
    await cloudPut(`media/${name}`, body, contentTypeOf(name));
  } catch (err) {
    console.warn(`Не вдалося відправити «${name}» у хмару: ${err instanceof Error ? err.message : err}`);
  }
}

/** Визначає аудіоформат за вмістом: MP3, M4A/MP4, OGG, WAV, WebM, FLAC. */
function sniffAudioExtension(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  const head = buf.subarray(0, 4).toString('latin1');
  if (head === 'ID3 ' || buf.subarray(0, 3).toString('latin1') === 'ID3') return 'mp3';
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'mp3';
  if (head === 'OggS') return 'ogg';
  if (head === 'fLaC') return 'flac';
  if (head === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WAVE') return 'wav';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') return 'm4a';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  return null;
}

/** Зберігає аудіо у папку uploads і повертає веб-шлях. */
export async function saveAudio(body: unknown): Promise<string> {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new HttpError(400, 'Файл порожній або має непідтримуваний тип (дозволено MP3, M4A, OGG, WAV, WebM, FLAC)');
  }
  if (body.length > MAX_AUDIO_BYTES) throw new HttpError(413, 'Аудіофайл завеликий (максимум 25 МБ)');
  const extension = sniffAudioExtension(body);
  if (!extension) {
    throw new HttpError(400, 'Непідтримуваний формат аудіо (дозволено MP3, M4A, OGG, WAV, WebM, FLAC)');
  }
  const name = `${randomUUID()}.${extension}`;
  await writeFile(join(config.uploadsDir, name), body);
  await mirrorToCloud(name, body);
  return `/uploads/${name}`;
}

/** Зберігає картинку у папку uploads і повертає веб-шлях, який кладеться в базу. */
export async function saveImage(body: unknown): Promise<string> {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new HttpError(400, 'Файл порожній або має непідтримуваний тип (дозволено PNG, JPEG, WebP, GIF)');
  }
  if (body.length > MAX_UPLOAD_BYTES) throw new HttpError(413, 'Картинка завелика (максимум 8 МБ)');
  const extension = sniffExtension(body);
  if (!extension) {
    throw new HttpError(400, 'Непідтримуваний формат картинки (дозволено PNG, JPEG, WebP, GIF)');
  }
  const name = `${randomUUID()}.${extension}`;
  await writeFile(join(config.uploadsDir, name), body);
  await mirrorToCloud(name, body);
  return `/uploads/${name}`;
}
