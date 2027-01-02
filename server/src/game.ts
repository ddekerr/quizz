import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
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
  PlayerQuestionView,
  PlayerView,
  Role,
  SnapCategory,
  SnapQuestion,
} from './types.js';

/** Скільки після першого натискання інші ще можуть натиснути й побачити своє відставання. */
export const BUZZ_WINDOW_MS = 2000;
export const MAX_PARTICIPANTS = 40;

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
    tokens: {},
    joinOpen: false,
    joinUrl: null,
  };
}

export type Persist = (data: GameData, finished: boolean) => void;
/** Створює запис нового учасника в базі й повертає його id. */
export type AddParticipantRow = (gameId: number, name: string) => number;

/**
 * Ігровий рушій: тримає стан єдиної активної гри, керує таймером на сервері
 * й повідомляє підписників про кожну зміну.
 */
export class GameEngine {
  private data: GameData | null = null;
  private timer: NodeJS.Timeout | null = null;
  private buzzTimer: NodeJS.Timeout | null = null;
  /** Момент (performance.now) першого натискання в поточному раунді. */
  private firstBuzzAt: number | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private readonly persist: Persist,
    private readonly addParticipantRow?: AddParticipantRow,
  ) {}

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
    this.clearBuzz();
    this.data = data;
    this.persist(data, false);
    this.notify();
  }

  /** Відновлення гри після перезапуску сервера. Таймер, що йшов, ставиться на паузу. */
  restore(data: GameData): void {
    this.clearTimer();
    this.clearBuzz();
    // Знімки, збережені старішими версіями, можуть не мати нових полів.
    data.tokens ??= {};
    data.joinOpen ??= false;
    data.joinUrl ??= null;
    const a = data.active;
    if (a) {
      a.buzzes ??= [];
      a.buzzOpen = false;
      if (a.status === 'running') {
        a.status = 'paused';
        a.endsAt = null;
      }
    }
    this.data = data;
    this.notify();
  }

  /** Прибирає фінальний екран після завершення гри. */
  dismiss(): void {
    if (this.data && this.data.phase === 'finished') {
      this.clearBuzz();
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
      buzzes: [],
      buzzOpen: false,
    };
    this.clearBuzz();
    this.armTimer(d.timerMs);
    this.emit('open');
  }

  pause(): void {
    const { a } = this.requireActive();
    if (a.status !== 'running') throw new HttpError(409, 'Таймер не запущено');
    this.pauseTimer(a);
    this.emit('pause');
  }

  resume(): void {
    const { a } = this.requireActive();
    if (a.status !== 'paused') throw new HttpError(409, 'Таймер не на паузі');
    a.selectedId = null;
    this.resetBuzzRound(a);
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
    // Раунд натискань завершено: після помилки решта гравців натискатимуть знову.
    this.resetBuzzRound(a);

    if (correct) {
      a.resolved = true;
      this.reveal(a);
      this.emit('correct');
      return;
    }
    // Неправильна відповідь: якщо ще є гравці, які не пробували, і лишився час,
    // відлік продовжується автоматично, а ті, хто вже відповідав, більше не можуть натискати.
    if (a.answeredIds.length >= d.participants.length || a.remainingMs <= 0) {
      this.reveal(a);
      this.emit('wrong');
      return;
    }
    a.status = 'running';
    a.endsAt = Date.now() + a.remainingMs;
    this.armTimer(a.remainingMs);
    this.emit('wrong');
  }

  /** Закриває картку питання (відповіли чи ні). Питання стає використаним. */
  close(): void {
    const { d, q } = this.requireActive();
    q.used = true;
    d.active = null;
    d.phase = 'board';
    this.clearTimer();
    this.clearBuzz();
    const stage = d.stages[d.stageIndex] ?? [];
    const stageDone = stage.every((c) => c.questions.every((x) => x.used));
    if (stageDone && d.stageIndex < d.stages.length - 1) d.stageIndex += 1;
    this.emit('close');
  }

  finish(): void {
    const d = this.requireData();
    if (d.phase === 'finished') throw new HttpError(409, 'Гру вже завершено');
    this.clearTimer();
    this.clearBuzz();
    d.active = null;
    d.phase = 'finished';
    d.joinOpen = false;
    this.emit('finish');
  }

  // ---------- приєднання гравців з телефонів ----------

  /** Ведучий відкриває чи закриває приєднання (показує або ховає QR-код). */
  setJoin(open: boolean, url?: string): void {
    const d = this.requireData();
    if (d.phase === 'finished') throw new HttpError(409, 'Гру завершено');
    if (open && !url && !d.joinUrl) throw new HttpError(400, 'Не вказано адресу для приєднання');
    d.joinOpen = open;
    if (open && url) d.joinUrl = url;
    this.emit();
  }

  /**
   * Приєднує гравця. З токеном від попереднього приєднання повертає того самого учасника.
   * Ім’я, якого ще немає, створює нового учасника; ім’я учасника, доданого ведучим уручну
   * й ще без телефона, прив’язує телефон до нього.
   */
  joinPlayer(name: string, resumeToken?: string): { token: string; participantId: number; name: string } {
    const d = this.requireData();

    // Повернення з тим самим токеном працює й на фінальному екрані, щоб гравець бачив підсумок.
    if (resumeToken) {
      const known = this.participantByToken(d, resumeToken);
      if (known) return { token: resumeToken, participantId: known.id, name: known.name };
    }
    if (d.phase === 'finished') throw new HttpError(409, 'Гру завершено');
    if (!d.joinOpen) {
      throw new HttpError(403, 'Приєднання зараз закрите. Попросіть ведучого показати QR-код.');
    }

    const wanted = name.trim();
    if (!wanted) throw new HttpError(400, 'Введіть ім’я або назву команди');
    const existing = d.participants.find((p) => p.name.toLowerCase() === wanted.toLowerCase());
    let participant: Participant;
    if (existing) {
      if (Object.values(d.tokens).includes(existing.id)) {
        throw new HttpError(409, 'Це ім’я вже зайняте. Оберіть інше.');
      }
      participant = existing;
    } else {
      if (d.participants.length >= MAX_PARTICIPANTS) {
        throw new HttpError(409, `Забагато учасників (максимум ${MAX_PARTICIPANTS})`);
      }
      const id = this.addParticipantRow
        ? this.addParticipantRow(d.gameId, wanted)
        : Math.max(0, ...d.participants.map((p) => p.id)) + 1;
      participant = { id, name: wanted, members: null, score: 0 };
      d.participants.push(participant);
    }

    const token = randomBytes(24).toString('hex');
    d.tokens[token] = participant.id;
    this.emit();
    return { token, participantId: participant.id, name: participant.name };
  }

  /** id учасника за токеном гравця або null, якщо токен невідомий. */
  playerIdByToken(token: string): number | null {
    const d = this.data;
    if (!d) return null;
    return this.participantByToken(d, token)?.id ?? null;
  }

  /**
   * Гравець натиснув «Відповісти». Перше натискання під час відліку ставить таймер на паузу
   * й робить гравця тим, хто відповідає. Решта, що натиснули протягом BUZZ_WINDOW_MS,
   * отримують своє відставання в мс. Відставання вимірюється за часом приходу повідомлень на сервер.
   */
  buzz(participantId: number): { first: boolean; lagMs: number } {
    const received = performance.now();
    const d = this.requireData();
    if (d.phase !== 'question' || !d.active) throw new HttpError(409, 'Зараз немає відкритого питання');
    const a = d.active;
    if (!d.participants.some((p) => p.id === participantId)) throw new HttpError(404, 'Учасника не знайдено');
    if (a.resolved || a.status === 'revealed') throw new HttpError(409, 'Питання вже закрите для відповідей');
    if (a.answeredIds.includes(participantId)) throw new HttpError(409, 'Ви вже відповідали на це питання');
    if (a.buzzes.some((b) => b.participantId === participantId)) throw new HttpError(409, 'Ви вже натиснули');

    if (a.status === 'running') {
      this.pauseTimer(a);
      a.selectedId = participantId;
      a.buzzes = [{ participantId, lagMs: 0 }];
      a.buzzOpen = true;
      this.firstBuzzAt = received;
      this.armBuzzWindow();
      this.emit('buzz');
      return { first: true, lagMs: 0 };
    }

    if (a.status === 'paused' && a.buzzOpen && this.firstBuzzAt !== null) {
      const lagMs = Math.max(0, Math.round(received - this.firstBuzzAt));
      a.buzzes.push({ participantId, lagMs });
      this.emit();
      return { first: false, lagMs };
    }

    throw new HttpError(
      409,
      a.buzzes.length > 0 ? 'Уже відповідає інший гравець' : 'Зараз пауза: відповідати не можна',
    );
  }

  // ---------- представлення ----------

  view(role: Role): GameView | null {
    const d = this.data;
    if (!d) return null;
    const stage = d.stages[d.stageIndex] ?? [];
    const allClosed = d.stages.every((s) => s.every((c) => c.questions.every((q) => q.used)));
    const withPhone = new Set(Object.values(d.tokens));
    const nameOf = (id: number | null): string | null =>
      id === null ? null : (d.participants.find((p) => p.id === id)?.name ?? null);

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
          text: q.text,
          imagePath: q.imagePath,
          audioPath: q.audioPath ?? null,
          status: a.status,
          durationMs: d.timerMs,
          remainingMs: a.remainingMs,
          endsAt: a.endsAt,
          answeredIds: [...a.answeredIds],
          selectedId: a.selectedId,
          selectedName: nameOf(a.selectedId),
          resolved: a.resolved,
          buzzes: a.buzzes.map((b) => ({
            participantId: b.participantId,
            name: nameOf(b.participantId) ?? '',
            lagMs: b.lagMs,
          })),
          buzzOpen: a.buzzOpen,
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
          used: q.used,
        })),
      })),
      participants: d.participants.map((p) => ({ ...p, phone: withPhone.has(p.id) })),
      active,
      allClosed,
      join: { open: d.joinOpen, url: d.joinUrl },
      lastEvent: d.lastEvent,
    };
  }

  /** Стан для телефона гравця: лише те, що потрібно йому (без тексту питання й відповідей). */
  playerView(participantId: number): PlayerView | null {
    const d = this.data;
    if (!d) return null;
    const me = d.participants.find((p) => p.id === participantId);
    if (!me) return null;
    const nameOf = (id: number | null): string | null =>
      id === null ? null : (d.participants.find((p) => p.id === id)?.name ?? null);

    let question: PlayerQuestionView | null = null;
    if (d.phase === 'question' && d.active) {
      const a = d.active;
      const found = this.locate(d, a.questionId);
      const mine = a.buzzes.find((b) => b.participantId === me.id);
      const answeredAlready = a.answeredIds.includes(me.id);
      const canBuzz =
        !a.resolved &&
        a.status !== 'revealed' &&
        !answeredAlready &&
        !mine &&
        (a.status === 'running' || (a.status === 'paused' && a.buzzOpen));
      question = {
        categoryName: found?.category.name ?? '',
        points: found?.question.points ?? 0,
        status: a.status,
        canBuzz,
        answeringName: nameOf(a.selectedId),
        firstName: nameOf(a.buzzes[0]?.participantId ?? null),
        myBuzz: mine ? { first: a.buzzes[0]?.participantId === me.id, lagMs: mine.lagMs } : null,
        alreadyAnswered: answeredAlready,
        resolved: a.resolved,
      };
    }

    const standings =
      d.phase === 'finished'
        ? [...d.participants]
            .sort((x, y) => y.score - x.score)
            .map((p) => ({ name: p.name, score: p.score }))
        : [];

    return {
      gameTitle: d.quizTitle,
      phase: d.phase,
      me: {
        id: me.id,
        name: me.name,
        score: me.score,
        rank: 1 + d.participants.filter((p) => p.score > me.score).length,
      },
      question,
      standings,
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

  private participantByToken(d: GameData, token: string): Participant | undefined {
    const id = Object.prototype.hasOwnProperty.call(d.tokens, token) ? d.tokens[token] : undefined;
    return id === undefined ? undefined : d.participants.find((p) => p.id === id);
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

  /** Зупиняє таймер питання, запам’ятовуючи залишок часу. */
  private pauseTimer(a: ActiveState): void {
    a.remainingMs = Math.max(0, (a.endsAt ?? Date.now()) - Date.now());
    a.endsAt = null;
    a.status = 'paused';
    this.clearTimer();
  }

  private reveal(a: ActiveState): void {
    a.status = 'revealed';
    a.selectedId = null;
    a.endsAt = null;
    this.resetBuzzRound(a);
    this.clearTimer();
  }

  private resetBuzzRound(a: ActiveState): void {
    a.buzzes = [];
    a.buzzOpen = false;
    this.clearBuzz();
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

  private armBuzzWindow(): void {
    if (this.buzzTimer) clearTimeout(this.buzzTimer);
    this.buzzTimer = setTimeout(() => {
      this.buzzTimer = null;
      const a = this.data?.active;
      if (a && a.buzzOpen) {
        a.buzzOpen = false;
        this.emit();
      }
    }, BUZZ_WINDOW_MS);
  }

  private clearBuzz(): void {
    if (this.buzzTimer) {
      clearTimeout(this.buzzTimer);
      this.buzzTimer = null;
    }
    this.firstBuzzAt = null;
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
