// Наповнює базу квізом із JSON-файлу (той самий формат, що й кнопка «Імпорт» у застосунку).
// Запуск: npm run seed [-- шлях/до/файлу.json]. Повторний запуск безпечний: наявні категорії й квіз пропускаються.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT_DIR } from './config.js';
import './db.js';
import { importQuiz } from './importer.js';

const file = process.argv[2] ?? join(ROOT_DIR, 'server', 'seed', 'bible-test.json');
const result = importQuiz(JSON.parse(readFileSync(file, 'utf8')));

console.log(`Категорій створено: ${result.categoriesCreated}, пропущено (вже були): ${result.categoriesSkipped.length}.`);
const quizMessage = {
  created: `Створено квіз «${result.quizTitle}».`,
  exists: `Квіз «${result.quizTitle}» уже існує — пропущено.`,
  none: 'Немає повних категорій, квіз не створено.',
}[result.quiz];
console.log(quizMessage);
if (result.needMedia > 0) console.log(`Питань, що чекають на картинку чи аудіо: ${result.needMedia}.`);
