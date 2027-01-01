// Копія публічних типів сервера (server/src/types.ts). Змінюючи одне, оновлюйте й інше.

export type QuestionType = 'text' | 'image' | 'audio';
export const QUESTION_TYPES: QuestionType[] = ['text', 'image', 'audio'];
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  text: 'Текст',
  image: 'Картинка',
  audio: 'Аудіо',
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
  | 'finish'
  | 'buzz';

export const QUESTIONS_PER_CATEGORY = 5;
export const MAX_CATEGORIES_PER_STAGE = 6;

// ---------- Бібліотека та квізи ----------

export interface QuestionDto {
  id: number;
  categoryId: number;
  text: string;
  imagePath: string | null;
  audioPath: string | null;
  note: string;
  type: QuestionType;
  answerText: string;
  answerImagePath: string | null;
  points: number;
}

export interface QuestionInput {
  text: string;
  imagePath: string | null;
  audioPath: string | null;
  note: string;
  type: QuestionType;
  answerText: string;
  answerImagePath: string | null;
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
  missingMedia: number;
}

export interface ImportResult {
  quizTitle: string;
  categoriesTotal: number;
  categoriesCreated: number;
  categoriesSkipped: string[];
  questionsCreated: number;
  quiz: 'created' | 'exists' | 'none';
  needMedia: number;
}

export interface CloudQuiz {
  key: string;
  title: string;
  size: number;
}

export interface CloudState {
  enabled: boolean;
  quizzes: CloudQuiz[];
}

export interface PublishResult {
  key: string;
  files: number;
  uploaded: number;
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
  text: string;
  imagePath: string | null;
  audioPath: string | null;
  status: QuestionStatus;
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
  answeredIds: number[];
  selectedId: number | null;
  /** Ім’я того, хто зараз відповідає. */
  selectedName: string | null;
  resolved: boolean;
  /** Натискання гравців у поточному раунді: перший — хто натиснув першим, решта з відставанням у мс. */
  buzzes: { participantId: number; name: string; lagMs: number }[];
  buzzOpen: boolean;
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
    questions: { id: number; points: number; used: boolean }[];
  }[];
  participants: ParticipantView[];
  active: ActiveView | null;
  allClosed: boolean;
  /** Приєднання гравців за QR-кодом: open — QR показано, url — адреса сторінки приєднання. */
  join: { open: boolean; url: string | null };
  lastEvent: { seq: number; type: GameEventType } | null;
}

export interface ParticipantView extends Participant {
  /** До учасника прив’язано телефон. */
  phone: boolean;
}

// ---------- Стан для телефона гравця ----------

export interface PlayerQuestionView {
  categoryName: string;
  points: number;
  status: QuestionStatus;
  canBuzz: boolean;
  answeringName: string | null;
  firstName: string | null;
  myBuzz: { first: boolean; lagMs: number } | null;
  alreadyAnswered: boolean;
  resolved: boolean;
}

export interface PlayerView {
  gameTitle: string;
  phase: GamePhase;
  me: { id: number; name: string; score: number; rank: number };
  question: PlayerQuestionView | null;
  standings: { name: string; score: number }[];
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
