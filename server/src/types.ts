// Спільні типи сервера: DTO для API, знімок гри та представлення для клієнтів.
// Клієнтська копія публічних типів лежить у client/src/types.ts.

export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export type GameMode = 'individual' | 'teams';
export type GamePhase = 'board' | 'question' | 'finished';
export type QuestionStatus = 'running' | 'paused' | 'revealed';
export type GameEventType =
  | 'open'
  | 'pause'
  | 'resume'
  | 'correct'
  | 'wrong'
  | 'timeup'
  | 'close'
  | 'finish';

// ---------- Бібліотека ----------

export interface QuestionDto {
  id: number;
  categoryId: number;
  text: string;
  imagePath: string | null;
  answerText: string;
  answerImagePath: string | null;
  difficulty: Difficulty;
  points: number;
}

export interface CategoryDto {
  id: number;
  name: string;
  questions: QuestionDto[];
}

// ---------- Знімок гри (зберігається в SQLite) ----------

export interface SnapQuestion {
  id: number;
  points: number;
  difficulty: Difficulty;
  text: string;
  imagePath: string | null;
  answerText: string;
  answerImagePath: string | null;
  used: boolean;
}

export interface SnapCategory {
  id: number;
  name: string;
  questions: SnapQuestion[];
}

export interface Participant {
  id: number;
  name: string;
  members: string | null;
  score: number;
}

export interface ActiveState {
  questionId: number;
  status: QuestionStatus;
  /** Залишок часу. Для running — значення на початок поточного відрізка, актуальний час рахується від endsAt. */
  remainingMs: number;
  endsAt: number | null;
  answeredIds: number[];
  selectedId: number | null;
  /** true, коли хтось уже відповів правильно */
  resolved: boolean;
}

export interface GameData {
  gameId: number;
  quizTitle: string;
  mode: GameMode;
  timerMs: number;
  participants: Participant[];
  stages: SnapCategory[][];
  stageIndex: number;
  phase: GamePhase;
  active: ActiveState | null;
  seq: number;
  lastEvent: { seq: number; type: GameEventType } | null;
}

// ---------- Представлення для клієнтів ----------

export type Role = 'host' | 'projector';

export interface ActiveView {
  questionId: number;
  categoryName: string;
  points: number;
  difficulty: Difficulty;
  text: string;
  imagePath: string | null;
  status: QuestionStatus;
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
  answeredIds: number[];
  selectedId: number | null;
  resolved: boolean;
  /** Для проєктора заповнюється лише після відкриття відповіді; ведучий бачить завжди. */
  answer: { text: string; imagePath: string | null } | null;
}

export interface GameView {
  gameId: number;
  quizTitle: string;
  mode: GameMode;
  timerMs: number;
  phase: GamePhase;
  stageIndex: number;
  stageCount: number;
  /** Множник балів поточного етапу (бали в categories і active уже помножені). */
  stageMultiplier: number;
  categories: {
    id: number;
    name: string;
    questions: { id: number; points: number; difficulty: Difficulty; used: boolean }[];
  }[];
  participants: Participant[];
  active: ActiveView | null;
  allClosed: boolean;
  lastEvent: { seq: number; type: GameEventType } | null;
}
