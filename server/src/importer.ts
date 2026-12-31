// Імпорт квізу з JSON: категорії з питаннями та сам квіз. Спільний код для кнопки «Імпорт» і команди npm run seed.
import { db } from './db.js';
import { HttpError } from './errors.js';
import * as store from './store.js';
import { QUESTIONS_PER_CATEGORY } from './stages.js';
import { DIFFICULTIES, type Difficulty, type MediaKind } from './types.js';
import { asObject, optMediaKind, optString, reqInt, reqString, type Obj } from './validate.js';

export interface ImportQuestion {
  points: number;
  difficulty: Difficulty;
  text: string;
  answer: string;
  note: string;
  media: MediaKind | null;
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

/** Перевіряє структуру файлу й повертає нормалізовані дані (кидає HttpError 400 з поясненням). */
export function parseImport(raw: unknown): ImportData {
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
      const difficulty = q.difficulty;
      if (typeof difficulty !== 'string' || !DIFFICULTIES.includes(difficulty as Difficulty)) {
        throw new HttpError(400, `${where}: складність має бути easy, medium або hard`);
      }
      const text = optString(q, 'text', `${where}: text`, 1000);
      const answer = optString(q, 'answer', `${where}: answer`, 1000);
      const media = optMediaKind(q, 'media');
      // Порожній текст дозволений лише для питання-заготовки, яке складається з картинки чи аудіо.
      if (!text && !media) throw new HttpError(400, `${where}: порожній текст питання (або вкажіть media: image чи audio)`);
      if (!answer) throw new HttpError(400, `${where}: порожня відповідь`);
      return {
        points: reqInt(q, 'points', `${where}: points`, 1, 100000),
        difficulty: difficulty as Difficulty,
        text,
        answer,
        note: optString(q, 'note', `${where}: note`, 500),
        media,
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
        imagePath: null,
        audioPath: null,
        note: q.note,
        media: q.media,
        answerText: q.answer,
        answerImagePath: null,
        difficulty: q.difficulty,
        points: q.points,
      });
      questionsCreated += 1;
      if (q.media) needMedia += 1;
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

export function importQuiz(raw: unknown): ImportResult {
  return importTx(parseImport(raw));
}
