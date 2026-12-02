// Копія публічних типів сервера (server/src/types.ts). Змінюючи одне, оновлюйте й інше.

export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];
export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Легке',
  medium: 'Середнє',
  hard: 'Складне',
};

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

export const QUESTIONS_PER_CATEGORY = 5;
export const MAX_CATEGORIES_PER_STAGE = 6;

// ---------- Бібліотека та квізи ----------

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

export interface QuestionInput {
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

export interface QuizDto {
  id: number;
  title: string;
  timerSeconds: number;
  categoryIds: number[];
  createdAt: string;
}

export interface QuizInput {
  title: string;
  timerSeconds: number;
  categoryIds: number[];
}

export interface SavedParticipant {
  id: number;
  name: string;
  kind: 'player' | 'team';
}

export interface NewParticipant {
  name: string;
  members: string;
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

// ---------- Стан гри ----------

export interface Participant {
  id: number;
  name: string;
  members: string | null;
  score: number;
}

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

const STAGE_MULTIPLIERS = [1, 2, 3, 5, 8, 12, 18, 27, 40, 60];

/** Множник балів етапу (дзеркало server/src/stages.ts): ×1, ×2, ×3, ×5, ×8, ×12… */
export function stageMultiplier(stageIndex: number): number {
  const index = Math.max(0, Math.floor(stageIndex));
  if (index < STAGE_MULTIPLIERS.length) return STAGE_MULTIPLIERS[index];
  let value = STAGE_MULTIPLIERS[STAGE_MULTIPLIERS.length - 1];
  for (let i = STAGE_MULTIPLIERS.length; i <= index; i++) value = Math.round(value * 1.5);
  return value;
}

/** Розбиття на етапи (дзеркало server/src/stages.ts), потрібне для підказки в конструкторі. */
export function stageSizes(count: number, max = MAX_CATEGORIES_PER_STAGE): number[] {
  if (count <= 0) return [];
  const stages = Math.ceil(count / max);
  const base = Math.floor(count / stages);
  const extra = count % stages;
  return Array.from({ length: stages }, (_, i) => base + (i < extra ? 1 : 0));
}
