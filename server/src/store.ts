import { db } from './db.js';
import { HttpError } from './errors.js';
import { QUESTIONS_PER_CATEGORY } from './stages.js';
import type {
  CategoryDto,
  Difficulty,
  GameData,
  GameMode,
  Participant,
  MediaKind,
  QuestionDto,
  SnapCategory,
} from './types.js';

// ======================= Бібліотека: категорії та питання =======================

interface QuestionRow {
  id: number;
  category_id: number;
  text: string;
  image_path: string | null;
  audio_path: string | null;
  note: string;
  media: MediaKind | null;
  answer_text: string;
  answer_image_path: string | null;
  difficulty: Difficulty;
  points: number;
}

function toQuestion(r: QuestionRow): QuestionDto {
  return {
    id: r.id,
    categoryId: r.category_id,
    text: r.text,
    imagePath: r.image_path,
    audioPath: r.audio_path,
    note: r.note,
    media: r.media,
    answerText: r.answer_text,
    answerImagePath: r.answer_image_path,
    difficulty: r.difficulty,
    points: r.points,
  };
}

export interface QuestionInput {
  text: string;
  imagePath: string | null;
  audioPath: string | null;
  note: string;
  media: MediaKind | null;
  answerText: string;
  answerImagePath: string | null;
  difficulty: Difficulty;
  points: number;
}

export function listCategories(): CategoryDto[] {
  const categories = db.prepare('SELECT id, name FROM categories ORDER BY id').all() as {
    id: number;
    name: string;
  }[];
  const questions = db
    .prepare('SELECT * FROM questions ORDER BY points, id')
    .all() as QuestionRow[];
  const byCategory = new Map<number, QuestionDto[]>();
  for (const row of questions) {
    const list = byCategory.get(row.category_id) ?? [];
    list.push(toQuestion(row));
    byCategory.set(row.category_id, list);
  }
  return categories.map((c) => ({ id: c.id, name: c.name, questions: byCategory.get(c.id) ?? [] }));
}

function requireCategory(id: number): { id: number; name: string } {
  const row = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id) as
    | { id: number; name: string }
    | undefined;
  if (!row) throw new HttpError(404, 'Категорію не знайдено');
  return row;
}

export function createCategory(name: string): CategoryDto {
  const info = db.prepare('INSERT INTO categories (name) VALUES (?)').run(name);
  return { id: Number(info.lastInsertRowid), name, questions: [] };
}

export function renameCategory(id: number, name: string): void {
  requireCategory(id);
  db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id);
}

export function deleteCategory(id: number): void {
  requireCategory(id);
  const used = db.prepare('SELECT 1 FROM quiz_categories WHERE category_id = ? LIMIT 1').get(id);
  if (used) {
    throw new HttpError(409, 'Категорія використовується в квізах. Спершу приберіть її з квізів.');
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
}

function getQuestion(id: number): QuestionDto {
  const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as QuestionRow | undefined;
  if (!row) throw new HttpError(404, 'Питання не знайдено');
  return toQuestion(row);
}

export function createQuestion(categoryId: number, input: QuestionInput): QuestionDto {
  requireCategory(categoryId);
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM questions WHERE category_id = ?')
    .get(categoryId) as { n: number };
  if (n >= QUESTIONS_PER_CATEGORY) {
    throw new HttpError(409, `У категорії вже є ${QUESTIONS_PER_CATEGORY} питань`);
  }
  const info = db
    .prepare(
      `INSERT INTO questions (category_id, text, image_path, audio_path, note, media, answer_text, answer_image_path, difficulty, points)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      categoryId,
      input.text,
      input.imagePath,
      input.audioPath,
      input.note,
      input.media,
      input.answerText,
      input.answerImagePath,
      input.difficulty,
      input.points,
    );
  return getQuestion(Number(info.lastInsertRowid));
}

export function updateQuestion(id: number, input: QuestionInput): QuestionDto {
  getQuestion(id);
  db.prepare(
    `UPDATE questions
     SET text = ?, image_path = ?, audio_path = ?, note = ?, media = ?,
         answer_text = ?, answer_image_path = ?, difficulty = ?, points = ?
     WHERE id = ?`,
  ).run(
    input.text,
    input.imagePath,
    input.audioPath,
    input.note,
    input.media,
    input.answerText,
    input.answerImagePath,
    input.difficulty,
    input.points,
    id,
  );
  return getQuestion(id);
}

export function deleteQuestion(id: number): void {
  getQuestion(id);
  db.prepare('DELETE FROM questions WHERE id = ?').run(id);
}

// ======================= Квізи =======================

export interface QuizInput {
  title: string;
  timerSeconds: number;
  categoryIds: number[];
}

export interface QuizDto {
  id: number;
  title: string;
  timerSeconds: number;
  categoryIds: number[];
  createdAt: string;
  /** Скільки питань квізу ще без обіцяної картинки чи аудіо. */
  missingMedia: number;
}

function missingMediaOfQuiz(quizId: number): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM questions q
       JOIN quiz_categories qc ON qc.category_id = q.category_id
       WHERE qc.quiz_id = ?
         AND ((q.media = 'image' AND q.image_path IS NULL) OR (q.media = 'audio' AND q.audio_path IS NULL))`,
    )
    .get(quizId) as { n: number };
  return row.n;
}

function categoryIdsOfQuiz(quizId: number): number[] {
  const rows = db
    .prepare('SELECT category_id FROM quiz_categories WHERE quiz_id = ? ORDER BY position')
    .all(quizId) as { category_id: number }[];
  return rows.map((r) => r.category_id);
}

export function listQuizzes(): QuizDto[] {
  const rows = db
    .prepare('SELECT id, title, timer_seconds, created_at FROM quizzes ORDER BY id DESC')
    .all() as { id: number; title: string; timer_seconds: number; created_at: string }[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    timerSeconds: r.timer_seconds,
    categoryIds: categoryIdsOfQuiz(r.id),
    createdAt: r.created_at,
    missingMedia: missingMediaOfQuiz(r.id),
  }));
}

export function getQuiz(id: number): QuizDto {
  const row = db
    .prepare('SELECT id, title, timer_seconds, created_at FROM quizzes WHERE id = ?')
    .get(id) as { id: number; title: string; timer_seconds: number; created_at: string } | undefined;
  if (!row) throw new HttpError(404, 'Квіз не знайдено');
  return {
    id: row.id,
    title: row.title,
    timerSeconds: row.timer_seconds,
    categoryIds: categoryIdsOfQuiz(row.id),
    createdAt: row.created_at,
    missingMedia: missingMediaOfQuiz(row.id),
  };
}

function assertCategoriesReady(ids: number[]): void {
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM questions WHERE category_id = ?');
  for (const id of ids) {
    const category = requireCategory(id);
    const { n } = countStmt.get(id) as { n: number };
    if (n !== QUESTIONS_PER_CATEGORY) {
      throw new HttpError(
        400,
        `Категорія «${category.name}» має містити рівно ${QUESTIONS_PER_CATEGORY} питань (зараз ${n})`,
      );
    }
  }
}

const saveQuizTx = db.transaction((id: number | null, input: QuizInput): number => {
  assertCategoriesReady(input.categoryIds);
  let quizId = id;
  if (quizId === null) {
    const info = db
      .prepare('INSERT INTO quizzes (title, timer_seconds) VALUES (?, ?)')
      .run(input.title, input.timerSeconds);
    quizId = Number(info.lastInsertRowid);
  } else {
    getQuiz(quizId);
    db.prepare('UPDATE quizzes SET title = ?, timer_seconds = ? WHERE id = ?').run(
      input.title,
      input.timerSeconds,
      quizId,
    );
    db.prepare('DELETE FROM quiz_categories WHERE quiz_id = ?').run(quizId);
  }
  const insert = db.prepare(
    'INSERT INTO quiz_categories (quiz_id, category_id, position) VALUES (?, ?, ?)',
  );
  input.categoryIds.forEach((categoryId, index) => insert.run(quizId, categoryId, index));
  return quizId;
});

export function saveQuiz(id: number | null, input: QuizInput): QuizDto {
  return getQuiz(saveQuizTx(id, input));
}

export function deleteQuiz(id: number): void {
  getQuiz(id);
  db.prepare('DELETE FROM quizzes WHERE id = ?').run(id);
}

export interface QuizForPlay {
  id: number;
  title: string;
  timerSeconds: number;
  categories: SnapCategory[];
}

/** Збирає квіз для гри: категорії в заданому порядку, у кожній рівно 5 питань за зростанням балів. */
export function loadQuizForPlay(id: number): QuizForPlay {
  const quiz = getQuiz(id);
  if (quiz.categoryIds.length === 0) throw new HttpError(400, 'У квізі немає категорій');
  const nameStmt = db.prepare('SELECT name FROM categories WHERE id = ?');
  const questionsStmt = db.prepare(
    'SELECT * FROM questions WHERE category_id = ? ORDER BY points, id',
  );
  const categories: SnapCategory[] = quiz.categoryIds.map((categoryId) => {
    const name = (nameStmt.get(categoryId) as { name: string } | undefined)?.name;
    if (name === undefined) throw new HttpError(409, 'Категорію квізу не знайдено');
    const rows = questionsStmt.all(categoryId) as QuestionRow[];
    if (rows.length !== QUESTIONS_PER_CATEGORY) {
      throw new HttpError(
        409,
        `Категорія «${name}» має містити рівно ${QUESTIONS_PER_CATEGORY} питань (зараз ${rows.length})`,
      );
    }
    return {
      id: categoryId,
      name,
      questions: rows.map((r) => ({
        id: r.id,
        points: r.points,
        difficulty: r.difficulty,
        text: r.text,
        imagePath: r.image_path,
        audioPath: r.audio_path,
        answerText: r.answer_text,
        answerImagePath: r.answer_image_path,
        used: false,
      })),
    };
  });
  return { id: quiz.id, title: quiz.title, timerSeconds: quiz.timerSeconds, categories };
}

// ======================= Збережені учасники =======================

export interface SavedParticipant {
  id: number;
  name: string;
  kind: 'player' | 'team';
}

export function listSavedParticipants(): SavedParticipant[] {
  return db
    .prepare('SELECT id, name, kind FROM saved_participants ORDER BY name COLLATE NOCASE')
    .all() as SavedParticipant[];
}

export function deleteSavedParticipant(id: number): void {
  db.prepare('DELETE FROM saved_participants WHERE id = ?').run(id);
}

function rememberParticipants(mode: GameMode, names: string[]): void {
  const kind = mode === 'teams' ? 'team' : 'player';
  const insert = db.prepare('INSERT OR IGNORE INTO saved_participants (name, kind) VALUES (?, ?)');
  for (const name of names) insert.run(name, kind);
}

// ======================= Ігри та історія =======================

export interface NewParticipant {
  name: string;
  members: string | null;
}

const createGameTx = db.transaction(
  (
    quizId: number,
    quizTitle: string,
    mode: GameMode,
    participants: NewParticipant[],
  ): { gameId: number; participants: Participant[] } => {
    const info = db
      .prepare('INSERT INTO games (quiz_id, quiz_title, mode, started_at) VALUES (?, ?, ?, ?)')
      .run(quizId, quizTitle, mode, new Date().toISOString());
    const gameId = Number(info.lastInsertRowid);
    const insert = db.prepare(
      'INSERT INTO game_participants (game_id, name, members, score) VALUES (?, ?, ?, 0)',
    );
    const created: Participant[] = participants.map((p) => {
      const result = insert.run(gameId, p.name, p.members);
      return { id: Number(result.lastInsertRowid), name: p.name, members: p.members, score: 0 };
    });
    rememberParticipants(
      mode,
      participants.map((p) => p.name),
    );
    return { gameId, participants: created };
  },
);

export function createGame(
  quizId: number,
  quizTitle: string,
  mode: GameMode,
  participants: NewParticipant[],
): { gameId: number; participants: Participant[] } {
  return createGameTx(quizId, quizTitle, mode, participants);
}

/** Додає учасника, що приєднався вже під час гри (з телефона), і повертає його id. */
export function addGameParticipant(gameId: number, name: string): number {
  const info = db
    .prepare('INSERT INTO game_participants (game_id, name, members, score) VALUES (?, ?, NULL, 0)')
    .run(gameId, name);
  return Number(info.lastInsertRowid);
}

const saveGameTx = db.transaction((data: GameData, finished: boolean) => {
  db.prepare('UPDATE games SET state_json = ?, status = ?, finished_at = ? WHERE id = ?').run(
    JSON.stringify(data),
    finished ? 'finished' : 'active',
    finished ? new Date().toISOString() : null,
    data.gameId,
  );
  const update = db.prepare('UPDATE game_participants SET score = ? WHERE id = ? AND game_id = ?');
  for (const p of data.participants) update.run(p.score, p.id, data.gameId);
});

export function saveGame(data: GameData, finished: boolean): void {
  saveGameTx(data, finished);
}

/** Остання незавершена гра (для відновлення після перезапуску сервера). Решту старих незавершених закриває. */
export function takeActiveGame(): GameData | null {
  const rows = db
    .prepare("SELECT id, state_json FROM games WHERE status = 'active' ORDER BY id DESC")
    .all() as { id: number; state_json: string | null }[];
  let result: GameData | null = null;
  const closeStmt = db.prepare(
    "UPDATE games SET status = 'finished', finished_at = ? WHERE id = ?",
  );
  for (const row of rows) {
    if (result === null && row.state_json) {
      try {
        result = JSON.parse(row.state_json) as GameData;
        continue;
      } catch {
        // пошкоджений знімок — вважаємо гру завершеною
      }
    }
    closeStmt.run(new Date().toISOString(), row.id);
  }
  return result;
}

export interface GameHistoryItem {
  id: number;
  quizTitle: string;
  mode: GameMode;
  status: 'active' | 'finished';
  startedAt: string;
  finishedAt: string | null;
  participants: { name: string; members: string | null; score: number }[];
}

export function listGames(limit = 200): GameHistoryItem[] {
  const games = db
    .prepare(
      `SELECT id, quiz_title, mode, status, started_at, finished_at
       FROM games ORDER BY id DESC LIMIT ?`,
    )
    .all(limit) as {
    id: number;
    quiz_title: string;
    mode: GameMode;
    status: 'active' | 'finished';
    started_at: string;
    finished_at: string | null;
  }[];
  const participantsStmt = db.prepare(
    'SELECT name, members, score FROM game_participants WHERE game_id = ? ORDER BY score DESC, id',
  );
  return games.map((g) => ({
    id: g.id,
    quizTitle: g.quiz_title,
    mode: g.mode,
    status: g.status,
    startedAt: g.started_at,
    finishedAt: g.finished_at,
    participants: participantsStmt.all(g.id) as {
      name: string;
      members: string | null;
      score: number;
    }[],
  }));
}
