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
  | 'finish'
  | 'buzz';

// ---------- Бібліотека ----------

/** Який файл питання ще треба додати вручну (для імпортованих заготовок). */
export type MediaKind = 'image' | 'audio';
export const MEDIA_KINDS: MediaKind[] = ['image', 'audio'];

export interface QuestionDto {
  id: number;
  categoryId: number;
  text: string;
  imagePath: string | null;
  audioPath: string | null;
  /** Нотатка для ведучого (на екрані гравців не показується). */
  note: string;
  /** Очікуваний тип медіа: якщо задано, а файлу немає, питання вважається незавершеним. */
  media: MediaKind | null;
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
  /** Відсутнє в знімках, створених до появи аудіо. */
  audioPath?: string | null;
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

/** Натискання кнопки гравцем: lagMs — відставання від першого натискання (для першого 0). */
export interface BuzzEntry {
  participantId: number;
  lagMs: number;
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
  /** Натискання кнопки в поточному раунді: перший запис — той, хто натиснув першим. */
  buzzes: BuzzEntry[];
  /** Короткий час після першого натискання, коли решта ще можуть натиснути й побачити своє відставання. */
  buzzOpen: boolean;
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
  /** Токен гравця з телефона → id учасника. Лише на сервері, у представлення не потрапляє. */
  tokens: Record<string, number>;
  /** Ведучий показав QR-код: приєднання за посиланням відкрите. */
  joinOpen: boolean;
  joinUrl: string | null;
}

// ---------- Представлення для клієнтів ----------

export type Role = 'host' | 'projector';

export interface ParticipantView extends Participant {
  /** До учасника прив’язано телефон. */
  phone: boolean;
}

export interface ActiveView {
  questionId: number;
  categoryName: string;
  points: number;
  difficulty: Difficulty;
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
  buzzes: { participantId: number; name: string; lagMs: number }[];
  buzzOpen: boolean;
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
  participants: ParticipantView[];
  active: ActiveView | null;
  allClosed: boolean;
  join: { open: boolean; url: string | null };
  lastEvent: { seq: number; type: GameEventType } | null;
}

// ---------- Представлення для телефона гравця ----------

export interface PlayerQuestionView {
  categoryName: string;
  points: number;
  status: QuestionStatus;
  /** Кнопку «Відповісти» зараз можна натиснути. */
  canBuzz: boolean;
  /** Хто зараз відповідає. */
  answeringName: string | null;
  /** Хто натиснув першим. */
  firstName: string | null;
  /** Натискання цього гравця: first — натиснув першим, lagMs — відставання в мс. */
  myBuzz: { first: boolean; lagMs: number } | null;
  alreadyAnswered: boolean;
  resolved: boolean;
}

export interface PlayerView {
  gameTitle: string;
  phase: GamePhase;
  me: { id: number; name: string; score: number; rank: number };
  question: PlayerQuestionView | null;
  /** Заповнюється лише на фінальному екрані. */
  standings: { name: string; score: number }[];
}
