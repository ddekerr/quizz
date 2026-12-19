// Наповнює базу тестовим контентом: категорії з питаннями та квіз із них.
// Запуск: npm run seed. Безпечно запускати повторно: наявні категорії й квіз пропускаються.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT_DIR } from './config.js';
import './db.js';
import * as store from './store.js';
import { DIFFICULTIES, type Difficulty } from './types.js';

interface SeedQuestion {
  points: number;
  difficulty: Difficulty;
  text: string;
  answer: string;
}
interface SeedFile {
  quizTitle: string;
  timerSeconds: number;
  categories: { name: string; questions: SeedQuestion[] }[];
}

const file = process.argv[2] ?? join(ROOT_DIR, 'server', 'seed', 'bible-test.json');
const seed = JSON.parse(readFileSync(file, 'utf8')) as SeedFile;

for (const category of seed.categories) {
  if (category.questions.length !== 5) {
    throw new Error(`Категорія «${category.name}» у seed-файлі має ${category.questions.length} питань замість 5`);
  }
  for (const q of category.questions) {
    if (!DIFFICULTIES.includes(q.difficulty)) throw new Error(`Некоректна складність у «${category.name}»`);
  }
}

const existing = new Map(store.listCategories().map((c) => [c.name, c]));
const categoryIds: number[] = [];
let created = 0;
let skipped = 0;

for (const category of seed.categories) {
  const found = existing.get(category.name);
  if (found) {
    skipped += 1;
    if (found.questions.length === 5) categoryIds.push(found.id);
    else console.warn(`Категорія «${category.name}» уже є, але має ${found.questions.length}/5 питань — у квіз не додано.`);
    continue;
  }
  const createdCategory = store.createCategory(category.name);
  for (const q of category.questions) {
    store.createQuestion(createdCategory.id, {
      text: q.text,
      imagePath: null,
      answerText: q.answer,
      answerImagePath: null,
      difficulty: q.difficulty,
      points: q.points,
    });
  }
  categoryIds.push(createdCategory.id);
  created += 1;
}

let quizMessage: string;
if (store.listQuizzes().some((q) => q.title === seed.quizTitle)) {
  quizMessage = `Квіз «${seed.quizTitle}» уже існує — пропущено.`;
} else if (categoryIds.length === 0) {
  quizMessage = 'Немає повних категорій, квіз не створено.';
} else {
  store.saveQuiz(null, { title: seed.quizTitle, timerSeconds: seed.timerSeconds, categoryIds });
  quizMessage = `Створено квіз «${seed.quizTitle}» (${categoryIds.length} категорій, ${seed.timerSeconds} с на питання).`;
}

console.log(`Категорій створено: ${created}, пропущено (вже були): ${skipped}.`);
console.log(quizMessage);
