// Публікація квізу в хмару (JSON + файли) і завантаження квізу з хмари на інший комп'ютер.
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cloudEnabled, cloudGet, cloudList, cloudPut, type CloudObject } from './cloud.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { filesOf, importParsed, parseImport, type ImportResult } from './importer.js';
import * as store from './store.js';
import { contentTypeOf } from './uploads.js';
import { asObject, reqString } from './validate.js';

const QUIZ_PREFIX = 'quizzes/';
const MEDIA_PREFIX = 'media/';

export interface CloudQuiz {
  key: string;
  title: string;
  size: number;
}

export interface PublishResult {
  key: string;
  files: number;
  uploaded: number;
}

export async function listCloudQuizzes(): Promise<{ enabled: boolean; quizzes: CloudQuiz[] }> {
  if (!cloudEnabled()) return { enabled: false, quizzes: [] };
  const objects = await cloudList(QUIZ_PREFIX);
  const quizzes = objects
    .filter((o: CloudObject) => o.key.endsWith('.json') && o.key.length > QUIZ_PREFIX.length + 5)
    .map((o) => ({ key: o.key, title: o.key.slice(QUIZ_PREFIX.length, -'.json'.length), size: o.size }))
    .sort((a, b) => a.title.localeCompare(b.title, 'uk'));
  return { enabled: true, quizzes };
}

function fileName(path: string | null): string | undefined {
  if (!path) return undefined;
  return path.startsWith('/uploads/') ? path.slice('/uploads/'.length) : undefined;
}

/** Збирає квіз у формат імпорту: назва, таймер, категорії з питаннями й іменами файлів. */
export function buildManifest(quizId: number) {
  const quiz = store.getQuiz(quizId);
  const all = new Map(store.listCategories().map((c) => [c.id, c]));
  const categories = quiz.categoryIds.map((id) => {
    const c = all.get(id);
    if (!c) throw new HttpError(409, 'У квізі є категорія, якої вже немає');
    return {
      name: c.name,
      questions: c.questions.map((q) => ({
        points: q.points,
        type: q.type,
        text: q.text,
        answer: q.answerText,
        ...(q.note ? { note: q.note } : {}),
        ...(fileName(q.imagePath) ? { image: fileName(q.imagePath) } : {}),
        ...(fileName(q.audioPath) ? { audio: fileName(q.audioPath) } : {}),
        ...(fileName(q.answerImagePath) ? { answerImage: fileName(q.answerImagePath) } : {}),
      })),
    };
  });
  return { quizTitle: quiz.title, timerSeconds: quiz.timerSeconds, categories };
}

/** Безпечна назва файлу квізу в хмарі: без «/» та керівних символів. */
function quizKey(title: string): string {
  const safe = title.replace(/[\\/\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!safe) throw new HttpError(400, 'Порожня назва квізу');
  return `${QUIZ_PREFIX}${safe}.json`;
}

export async function publishQuiz(quizId: number): Promise<PublishResult> {
  if (!cloudEnabled()) throw new HttpError(400, 'Хмару не налаштовано: заповніть змінні R2_* у файлі .env');
  const manifest = buildManifest(quizId);
  const names = filesOf(parseImport(manifest, false));
  const inCloud = new Set((await cloudList(MEDIA_PREFIX)).map((o) => o.key));
  let uploaded = 0;
  for (const name of names) {
    if (inCloud.has(MEDIA_PREFIX + name)) continue;
    const path = join(config.uploadsDir, name);
    if (!existsSync(path)) throw new HttpError(409, `Файл «${name}» згаданий у питанні, але його немає на диску`);
    await cloudPut(MEDIA_PREFIX + name, await readFile(path), contentTypeOf(name));
    uploaded += 1;
  }
  const key = quizKey(manifest.quizTitle);
  await cloudPut(key, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'), 'application/json');
  return { key, files: names.length, uploaded };
}

export async function pullQuiz(body: unknown): Promise<ImportResult & { downloaded: number }> {
  if (!cloudEnabled()) throw new HttpError(400, 'Хмару не налаштовано: заповніть змінні R2_* у файлі .env');
  const key = reqString(asObject(body), 'key', 'key', 300);
  if (!key.startsWith(QUIZ_PREFIX) || !key.endsWith('.json') || key.includes('..')) {
    throw new HttpError(400, 'Некоректний ключ квізу');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse((await cloudGet(key)).toString('utf8'));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, 'Файл квізу в хмарі пошкоджений (не JSON)');
  }
  const names = filesOf(parseImport(parsed, false));
  let downloaded = 0;
  for (const name of names) {
    const path = join(config.uploadsDir, name);
    if (existsSync(path)) continue;
    await writeFile(path, await cloudGet(MEDIA_PREFIX + name));
    downloaded += 1;
  }
  const result = importParsed(parseImport(parsed, true));
  return { ...result, downloaded };
}
