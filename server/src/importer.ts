// Імпорт квізу з JSON: категорії з питаннями та сам квіз. Спільний код для кнопки «Імпорт» і команди npm run seed.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';
import { db } from './db.js';
import { HttpError } from './errors.js';
import * as store from './store.js';
import { QUESTIONS_PER_CATEGORY } from './stages.js';
import type { QuestionType } from './types.js';
import { asObject, optString, reqInt, reqQuestionType, reqString, type Obj } from './validate.js';

export interface ImportQuestion {
  points: number;
  type: QuestionType;
  text: string;
  answer: string;
  note: string;
  /** Імена файлів у папці uploads (без «/uploads/»). */
  image: string | null;
  audio: string | null;
  answerImage: string | null;
}

export interface ImportCategory {
  name: string;
  questions: ImportQuestion[];
}

export interface ImportData {
  quizTitle: string;
  timerSeconds: number;
  categories: ImportCategory[];
}

export interface ImportResult {
  quizTitle: string;
  categoriesTotal: number;
  categoriesCreated: number;
  categoriesSkipped: string[];
  questionsCreated: number;
  /** created — квіз створено; exists — квіз із такою назвою уже був; none — нічого додати. */
  quiz: 'created' | 'exists' | 'none';
  /** Скільки створених питань чекають на картинку чи аудіо. */
  needMedia: number;
}

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Ім’я файлу з JSON: безпечне ім’я без шляхів, файл уже лежить у папці uploads. */
function optFile(q: Obj, key: string, where: string): string | null {
  const value = q[key];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !FILE_NAME.test(value) || value.includes('..')) {
    throw new HttpError(400, `${where}: некоректне ім’я файлу у полі «${key}»`);
  }
  if (!existsSync(join(config.uploadsDir, value))) {
    throw new HttpError(400, `${where}: файл «${value}» не знайдено в папці завантажень`);
  }
  return value;
}

function optName(q: Obj, key: string, where: string): string | null {
  const value = q[key];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !FILE_NAME.test(value) || value.includes('..')) {
    throw new HttpError(400, `${where}: некоректне ім’я файлу у полі «${key}»`);
  }
  return value;
}

/** Імена файлів, які згадує квіз (для завантаження з хмари чи публікації). */
export function filesOf(data: ImportData): string[] {
  const names = new Set<string>();
  for (const c of data.categories) {
    for (const q of c.questions) {
      for (const f of [q.image, q.audio, q.answerImage]) if (f) names.add(f);
    }
  }
  return [...names];
}

/** Перевіряє структуру файлу й повертає нормалізовані дані (кидає HttpError 400 з поясненням). */
export function parseImport(raw: unknown, checkFiles = true): ImportData {
  const o = asObject(raw);
  const quizTitle = reqString(o, 'quizTitle', 'quizTitle', 120);
  const timerSeconds = reqInt(o, 'timerSeconds', 'timerSeconds', 5, 600);
  const list = o.categories;
  if (!Array.isArray(list) || list.length === 0 || list.length > 60) {
    throw new HttpError(400, 'Поле «categories» має містити від 1 до 60 категорій');
  }
  const names = new Set<string>();
  const categories = list.map((item, ci) => {
    const c: Obj = asObject(item);
    const name = reqString(c, 'name', `categories[${ci + 1}].name`, 80);
    if (names.has(name)) throw new HttpError(400, `Категорія «${name}» повторюється у файлі`);
    names.add(name);
    const qs = c.questions;
    if (!Array.isArray(qs) || qs.length !== QUESTIONS_PER_CATEGORY) {
      throw new HttpError(400, `Категорія «${name}» має містити рівно ${QUESTIONS_PER_CATEGORY} питань`);
    }
    const questions = qs.map((qItem, qi): ImportQuestion => {
      const q: Obj = asObject(qItem);
      const where = `«${name}», питання ${qi + 1}`;
      const type = reqQuestionType(q, 'type', `${where}: type`);
      const text = optString(q, 'text', `${where}: text`, 1000);
      const answer = optString(q, 'answer', `${where}: answer`, 1000);
      const image = checkFiles ? optFile(q, 'image', where) : optName(q, 'image', where);
      const audio = checkFiles ? optFile(q, 'audio', where) : optName(q, 'audio', where);
      const answerImage = checkFiles ? optFile(q, 'answerImage', where) : optName(q, 'answerImage', where);
      if (image && type !== 'image') throw new HttpError(400, `${where}: поле «image» лише для type = image`);
      if (audio && type !== 'audio') throw new HttpError(400, `${where}: поле «audio» лише для type = audio`);
      // Для image і audio текст необов’язковий: питання може складатися лише з картинки чи музики.
      if (type === 'text' && !text) throw new HttpError(400, `${where}: порожній текст текстового питання`);
      if (!answer && !answerImage) throw new HttpError(400, `${where}: порожня відповідь`);
      return {
        points: reqInt(q, 'points', `${where}: points`, 1, 100000),
        type,
        text,
        answer,
        note: optString(q, 'note', `${where}: note`, 500),
        image,
        audio,
        answerImage,
      };
    });
    return { name, questions };
  });
  return { quizTitle, timerSeconds, categories };
}

const importTx = db.transaction((data: ImportData): ImportResult => {
  const existing = new Map(store.listCategories().map((c) => [c.name, c]));
  const categoryIds: number[] = [];
  const skipped: string[] = [];
  let questionsCreated = 0;
  let needMedia = 0;
  let created = 0;

  for (const category of data.categories) {
    const found = existing.get(category.name);
    if (found) {
      skipped.push(category.name);
      if (found.questions.length === QUESTIONS_PER_CATEGORY) categoryIds.push(found.id);
      continue;
    }
    const createdCategory = store.createCategory(category.name);
    for (const q of category.questions) {
      store.createQuestion(createdCategory.id, {
        text: q.text,
        imagePath: q.image ? `/uploads/${q.image}` : null,
        audioPath: q.audio ? `/uploads/${q.audio}` : null,
        note: q.note,
        type: q.type,
        answerText: q.answer,
        answerImagePath: q.answerImage ? `/uploads/${q.answerImage}` : null,
        points: q.points,
      });
      questionsCreated += 1;
      if ((q.type === 'image' && !q.image) || (q.type === 'audio' && !q.audio)) needMedia += 1;
    }
    categoryIds.push(createdCategory.id);
    created += 1;
  }

  let quiz: ImportResult['quiz'];
  if (store.listQuizzes().some((x) => x.title === data.quizTitle)) quiz = 'exists';
  else if (categoryIds.length === 0) quiz = 'none';
  else {
    store.saveQuiz(null, { title: data.quizTitle, timerSeconds: data.timerSeconds, categoryIds });
    quiz = 'created';
  }

  return {
    quizTitle: data.quizTitle,
    categoriesTotal: data.categories.length,
    categoriesCreated: created,
    categoriesSkipped: skipped,
    questionsCreated,
    quiz,
    needMedia,
  };
});

export function importParsed(data: ImportData): ImportResult {
  return importTx(data);
}

export function importQuiz(raw: unknown): ImportResult {
  return importTx(parseImport(raw));
}
