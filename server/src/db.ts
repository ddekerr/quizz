import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

mkdirSync(dirname(config.dbPath), { recursive: true });
mkdirSync(config.uploadsDir, { recursive: true });

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '',
  image_path TEXT,
  answer_text TEXT NOT NULL DEFAULT '',
  answer_image_path TEXT,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  points INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_questions_category ON questions(category_id);

CREATE TABLE IF NOT EXISTS quizzes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  timer_seconds INTEGER NOT NULL DEFAULT 30,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS quiz_categories (
  quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL,
  PRIMARY KEY (quiz_id, category_id)
);

CREATE TABLE IF NOT EXISTS saved_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('player', 'team')),
  UNIQUE (name, kind)
);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER,
  quiz_title TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('individual', 'teams')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  state_json TEXT
);

CREATE TABLE IF NOT EXISTS game_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  members TEXT,
  score INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_game_participants_game ON game_participants(game_id);
`);

// Міграція: нові колонки питань (аудіо, нотатка ведучого, очікуваний тип медіа).
{
  const columns = (db.prepare('PRAGMA table_info(questions)').all() as { name: string }[]).map((c) => c.name);
  if (!columns.includes('audio_path')) db.exec('ALTER TABLE questions ADD COLUMN audio_path TEXT');
  if (!columns.includes('note')) db.exec("ALTER TABLE questions ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  if (!columns.includes('media')) db.exec('ALTER TABLE questions ADD COLUMN media TEXT');
  // Тип питання (text/image/audio) замінив складність і поле media. Старі колонки лишаються в таблиці, але не використовуються.
  if (!columns.includes('type')) {
    db.exec("ALTER TABLE questions ADD COLUMN type TEXT NOT NULL DEFAULT 'text'");
    db.exec(`UPDATE questions SET type = CASE
      WHEN audio_path IS NOT NULL OR media = 'audio' THEN 'audio'
      WHEN image_path IS NOT NULL OR media = 'image' THEN 'image'
      ELSE 'text' END`);
  }
}
