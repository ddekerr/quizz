import { HttpError } from './errors.js';
import { splitStages, stageMultiplier } from './stages.js';
import type {
  ActiveState,
  ActiveView,
  GameData,
  GameEventType,
  GameMode,
  GameView,
  Participant,
  Role,
  SnapCategory,
  SnapQuestion,
} from './types.js';

export function createGameData(args: {
  gameId: number;
  quizTitle: string;
  mode: GameMode;
  timerSeconds: number;
  participants: Participant[];
  categories: SnapCategory[];
}): GameData {
  return {
    gameId: args.gameId,
    quizTitle: args.quizTitle,
    mode: args.mode,
    timerMs: args.timerSeconds * 1000,
    participants: args.participants,
    // Множник етапу застосовується до балів одразу, тож дошка, питання й нарахування
    // завжди використовують однакові значення, а знімок гри в базі містить фактичні бали.
    stages: splitStages(args.categories).map((stage, stageIndex) =>
      stage.map((category) => ({
        ...category,
        questions: category.questions.map((q) => ({
          ...q,
          points: q.points * stageMultiplier(stageIndex),
        })),
      })),
    ),
    stageIndex: 0,
    phase: 'board',
    active: null,
    seq: 0,
    lastEvent: null,
  };
}

export type Persist = (data: GameData, finished: boolean) => void;

/**
 * Ігровий рушій: тримає стан єдиної активної гри, керує таймером на сервері
 * й повідомляє підписників про кожну зміну.
 */
export class GameEngine {
  private data: GameData | null = null;
  private timer: NodeJS.Timeout | null = null;
  private listeners = new Set<() => void>();

  constructor(private readonly persist: Persist) {}

  // ---------- підписки ----------

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private emit(event?: GameEventType): void {
    const d = this.requireData();
    if (event) {
      d.seq += 1;
      d.lastEvent = { seq: d.seq, type: event };
    }
    this.persist(d, d.phase === 'finished');
    this.notify();
  }

  // ---------- життєвий цикл ----------

  /** Є гра, яка ще не завершена. */
  hasActiveGame(): boolean {
    return this.data !== null && this.data.phase !== 'finished';
  }

  begin(data: GameData): void {
    if (this.hasActiveGame()) throw new HttpError(409, 'Гра вже йде. Спершу завершіть поточну.');
    this.clearTimer();
    this.data = data;
    this.persist(data, false);
    this.notify();
  }

  /** Відновлення гри після перезапуску сервера. Таймер, що йшов, ставиться на паузу. */
  restore(data: GameData): void {
    this.clearTimer();
    const a = data.active;
    if (a && a.status === 'running') {
      a.status = 'paused';
      a.endsAt = null;
    }
    this.data = data;
    this.notify();
  }

  /** Прибирає фінальний екран після завершення гри. */
  dismiss(): void {
    if (this.data && this.data.phase === 'finished') {
      this.data = null;
      this.notify();
    }
  }

  // ---------- дії ведучого ----------

  open(questionId: number): void {
    const d = this.requireData();
    if (d.phase !== 'board') throw new HttpError(409, 'Спершу закрийте поточне питання');
    const question = this.findInStage(d, questionId);
    if (!question) throw new HttpError(404, 'Питання немає в поточному етапі');
    if (question.used) throw new HttpError(409, 'Це питання вже використане');
    d.phase = 'question';
    d.active = {
      questionId,
      status: 'running',
      remainingMs: d.timerMs,
      endsAt: Date.now() + d.timerMs,
      answeredIds: [],
      selectedId: null,
      resolved: false,
    };
    this.armTimer(d.timerMs);
    this.emit('open');
  }

  pause(): void {
    const { a } = this.requireActive();
    if (a.status !== 'running') throw new HttpError(409, 'Таймер не запущено');
    a.remainingMs = Math.max(0, (a.endsAt ?? Date.now()) - Date.now());
    a.endsAt = null;
    a.status = 'paused';
    this.clearTimer();
    this.emit('pause');
  }

  resume(): void {
    const { a } = this.requireActive();
    if (a.status !== 'paused') throw new HttpError(409, 'Таймер не на паузі');
    a.selectedId = null;
    if (a.remainingMs <= 0) {
      this.reveal(a);
      this.emit('timeup');
      return;
    }
    a.status = 'running';
    a.endsAt = Date.now() + a.remainingMs;
    this.armTimer(a.remainingMs);
    this.emit('resume');
  }

  select(participantId: number | null): void {
    const { d, a } = this.requireActive();
    if (a.status === 'running') throw new HttpError(409, 'Спершу поставте таймер на паузу');
    if (a.resolved) throw new HttpError(409, 'На це питання вже відповіли правильно');
    if (participantId !== null) {
      if (!d.participants.some((p) => p.id === participantId)) {
        throw new HttpError(404, 'Учасника не знайдено');
      }
      if (a.answeredIds.includes(participantId)) {
        throw new HttpError(409, 'Цей учасник уже відповідав на це питання');
      }
    }
    a.selectedId = participantId;
    this.emit();
  }

  judge(correct: boolean): void {
    const { d, a, q } = this.requireActive();
    if (a.status === 'running') throw new HttpError(409, 'Спершу поставте таймер на паузу');
    if (a.resolved) throw new HttpError(409, 'На це питання вже відповіли правильно');
    if (a.selectedId === null) throw new HttpError(409, 'Оберіть учасника');
    const participant = d.participants.find((p) => p.id === a.selectedId);
    if (!participant) throw new HttpError(404, 'Учасника не знайдено');

    participant.score += correct ? q.points : -q.points;
    a.answeredIds.push(participant.id);
    a.selectedId = null;

    if (correct) {
      a.resolved = true;
      this.reveal(a);
      this.emit('correct');
      return;
    }
    if (a.status === 'paused' && a.answeredIds.length >= d.participants.length) {
      this.reveal(a);
    }
    this.emit('wrong');
  }

  /** Закриває картку питання (відповіли чи ні). Питання стає використаним. */
  close(): void {
    const { d, q } = this.requireActive();
    q.used = true;
    d.active = null;
    d.phase = 'board';
    this.clearTimer();
    const stage = d.stages[d.stageIndex] ?? [];
    const stageDone = stage.every((c) => c.questions.every((x) => x.used));
    if (stageDone && d.stageIndex < d.stages.length - 1) d.stageIndex += 1;
    this.emit('close');
  }

  finish(): void {
    const d = this.requireData();
    if (d.phase === 'finished') throw new HttpError(409, 'Гру вже завершено');
    this.clearTimer();
    d.active = null;
    d.phase = 'finished';
    this.emit('finish');
  }

  // ---------- представлення ----------

  view(role: Role): GameView | null {
    const d = this.data;
    if (!d) return null;
    const stage = d.stages[d.stageIndex] ?? [];
    const allClosed = d.stages.every((s) => s.every((c) => c.questions.every((q) => q.used)));

    let active: ActiveView | null = null;
    if (d.active) {
      const found = this.locate(d, d.active.questionId);
      if (found) {
        const a = d.active;
        const q = found.question;
        const showAnswer = role === 'host' || a.status === 'revealed';
        active = {
          questionId: q.id,
          categoryName: found.category.name,
          points: q.points,
          difficulty: q.difficulty,
          text: q.text,
          imagePath: q.imagePath,
          status: a.status,
          durationMs: d.timerMs,
          remainingMs: a.remainingMs,
          endsAt: a.endsAt,
          answeredIds: [...a.answeredIds],
          selectedId: a.selectedId,
          resolved: a.resolved,
          answer: showAnswer ? { text: q.answerText, imagePath: q.answerImagePath } : null,
        };
      }
    }

    return {
      gameId: d.gameId,
      quizTitle: d.quizTitle,
      mode: d.mode,
      timerMs: d.timerMs,
      phase: d.phase,
      stageIndex: d.stageIndex,
      stageCount: d.stages.length,
      stageMultiplier: stageMultiplier(d.stageIndex),
      categories: stage.map((c) => ({
        id: c.id,
        name: c.name,
        questions: c.questions.map((q) => ({
          id: q.id,
          points: q.points,
          difficulty: q.difficulty,
          used: q.used,
        })),
      })),
      participants: d.participants.map((p) => ({ ...p })),
      active,
      allClosed,
      lastEvent: d.lastEvent,
    };
  }

  // ---------- внутрішнє ----------

  private requireData(): GameData {
    if (!this.data) throw new HttpError(409, 'Гру не розпочато');
    return this.data;
  }

  private requireActive(): { d: GameData; a: ActiveState; q: SnapQuestion } {
    const d = this.requireData();
    if (d.phase !== 'question' || !d.active) throw new HttpError(409, 'Немає відкритого питання');
    const found = this.locate(d, d.active.questionId);
    if (!found) throw new HttpError(409, 'Відкрите питання не знайдено');
    return { d, a: d.active, q: found.question };
  }

  private findInStage(d: GameData, questionId: number): SnapQuestion | undefined {
    for (const c of d.stages[d.stageIndex] ?? []) {
      const q = c.questions.find((x) => x.id === questionId);
      if (q) return q;
    }
    return undefined;
  }

  private locate(
    d: GameData,
    questionId: number,
  ): { category: SnapCategory; question: SnapQuestion } | undefined {
    for (const stage of d.stages) {
      for (const category of stage) {
        const question = category.questions.find((x) => x.id === questionId);
        if (question) return { category, question };
      }
    }
    return undefined;
  }

  private reveal(a: ActiveState): void {
    a.status = 'revealed';
    a.selectedId = null;
    a.endsAt = null;
    this.clearTimer();
  }

  private armTimer(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => this.onTimeUp(), Math.max(0, ms));
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private onTimeUp(): void {
    this.timer = null;
    const a = this.data?.active;
    if (!a || a.status !== 'running') return;
    a.remainingMs = 0;
    this.reveal(a);
    this.emit('timeup');
  }
}
