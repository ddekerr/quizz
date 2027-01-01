import { networkInterfaces } from 'node:os';
import type { FastifyInstance } from 'fastify';
import {
  bearerToken,
  checkPassword,
  issueToken,
  joinAllowed,
  loginAllowed,
  verifyToken,
} from './auth.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { createGameData, type GameEngine } from './game.js';
import * as store from './store.js';
import type { GameMode } from './types.js';
import {
  AUDIO_MIME_TYPES,
  IMAGE_MIME_TYPES,
  MAX_AUDIO_BYTES,
  MAX_UPLOAD_BYTES,
  saveAudio,
  saveImage,
} from './uploads.js';
import { importQuiz } from './importer.js';
import { listCloudQuizzes, publishQuiz, pullQuiz } from './cloudsync.js';
import {
  asObject,
  optImagePath,
  optString,
  parseId,
  reqQuestionType,
  reqInt,
  reqIntArray,
  reqString,
  type Obj,
} from './validate.js';

const PUBLIC_API_PATHS = new Set(['/api/login', '/api/health', '/api/join']);

function parseQuestionInput(o: Obj): store.QuestionInput {
  const type = reqQuestionType(o, 'type', 'Тип питання');
  const text = optString(o, 'text', 'Питання', 1000);
  // Файл зберігається лише для відповідного типу: картинка для image, аудіо для audio.
  const imagePath = type === 'image' ? optImagePath(o, 'imagePath', 'Картинка питання') : null;
  const audioPath = type === 'audio' ? optImagePath(o, 'audioPath', 'Аудіо питання') : null;
  const answerText = optString(o, 'answerText', 'Відповідь', 1000);
  const answerImagePath = optImagePath(o, 'answerImagePath', 'Картинка відповіді');
  if (type === 'text' && !text) throw new HttpError(400, 'Для текстового питання напишіть його текст');
  if (!answerText && !answerImagePath) {
    throw new HttpError(400, 'Додайте до відповіді текст або картинку');
  }
  return {
    type,
    text,
    imagePath,
    audioPath,
    note: optString(o, 'note', 'Нотатка', 500),
    answerText,
    answerImagePath,
    points: reqInt(o, 'points', 'Бали', 1, 100000),
  };
}

function parseQuizInput(o: Obj): store.QuizInput {
  return {
    title: reqString(o, 'title', 'Назва', 120),
    timerSeconds: reqInt(o, 'timerSeconds', 'Час на питання (с)', 5, 600),
    categoryIds: reqIntArray(o, 'categoryIds', 'Категорії', 60),
  };
}

function lanUrls(): string[] {
  const urls: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const item of list ?? []) {
      if (item.family === 'IPv4' && !item.internal) urls.push(`http://${item.address}:${config.port}`);
    }
  }
  return urls;
}

export { lanUrls };

export function registerRoutes(app: FastifyInstance, engine: GameEngine): void {
  // ---------- авторизація ----------

  app.addHook('onRequest', async (req) => {
    const path = req.url.split('?')[0];
    if (!path.startsWith('/api/') || PUBLIC_API_PATHS.has(path)) return;
    if (!verifyToken(bearerToken(req.headers.authorization))) {
      throw new HttpError(401, 'Потрібен вхід');
    }
  });

  app.get('/api/health', async () => ({ ok: true }));

  app.post('/api/login', async (req) => {
    if (!loginAllowed(req.ip)) throw new HttpError(429, 'Забагато спроб. Спробуйте за хвилину.');
    const body = asObject(req.body);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!checkPassword(password)) throw new HttpError(401, 'Невірний пароль');
    return { token: issueToken() };
  });

  // Приєднання гравця з телефона (без пароля ведучого). Відкрите, лише поки ведучий показує QR-код.
  // З токеном від попереднього приєднання повертає того самого гравця.
  app.post('/api/join', async (req) => {
    if (!joinAllowed(req.ip)) throw new HttpError(429, 'Забагато спроб. Спробуйте за хвилину.');
    const body = asObject(req.body);
    const token = typeof body.token === 'string' && body.token ? body.token : undefined;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length > 40) throw new HttpError(400, 'Ім’я задовге (максимум 40 символів)');
    if (token && !name && engine.playerIdByToken(token) === null) {
      throw new HttpError(404, 'Сеанс застарів. Приєднайтеся знову.');
    }
    if (!token && !name) throw new HttpError(400, 'Введіть ім’я або назву команди');
    const joined = engine.joinPlayer(name, token);
    return { token: joined.token, name: joined.name };
  });

  app.get('/api/info', async () => ({ urls: lanUrls(), port: config.port }));

  // ---------- картинки ----------

  app.addContentTypeParser(
    IMAGE_MIME_TYPES,
    { parseAs: 'buffer', bodyLimit: MAX_UPLOAD_BYTES },
    (_req, body, done) => done(null, body),
  );
  app.addContentTypeParser(
    AUDIO_MIME_TYPES,
    { parseAs: 'buffer', bodyLimit: MAX_AUDIO_BYTES },
    (_req, body, done) => done(null, body),
  );

  app.post('/api/upload', { bodyLimit: MAX_UPLOAD_BYTES }, async (req) => {
    return { path: await saveImage(req.body) };
  });

  app.post('/api/upload-audio', { bodyLimit: MAX_AUDIO_BYTES }, async (req) => {
    return { path: await saveAudio(req.body) };
  });

  // ---------- імпорт квізу з JSON ----------

  app.post('/api/import', { bodyLimit: 2 * 1024 * 1024 }, async (req) => importQuiz(req.body));

  // ---------- хмарне сховище (Cloudflare R2) ----------

  app.get('/api/cloud', async () => listCloudQuizzes());
  app.post('/api/cloud/publish', async (req) => {
    const o = asObject(req.body);
    return publishQuiz(reqInt(o, 'quizId', 'quizId', 1, 1_000_000_000));
  });
  app.post('/api/cloud/pull', async (req) => pullQuiz(req.body));

  // ---------- бібліотека ----------

  app.get('/api/categories', async () => store.listCategories());

  app.post('/api/categories', async (req) => {
    const name = reqString(asObject(req.body), 'name', 'Назва', 80);
    return store.createCategory(name);
  });

  app.put('/api/categories/:id', async (req) => {
    const id = parseId((req.params as Obj).id);
    store.renameCategory(id, reqString(asObject(req.body), 'name', 'Назва', 80));
    return { ok: true };
  });

  app.delete('/api/categories/:id', async (req) => {
    store.deleteCategory(parseId((req.params as Obj).id));
    return { ok: true };
  });

  app.post('/api/categories/:id/questions', async (req) => {
    const id = parseId((req.params as Obj).id);
    return store.createQuestion(id, parseQuestionInput(asObject(req.body)));
  });

  app.put('/api/questions/:id', async (req) => {
    const id = parseId((req.params as Obj).id);
    return store.updateQuestion(id, parseQuestionInput(asObject(req.body)));
  });

  app.delete('/api/questions/:id', async (req) => {
    store.deleteQuestion(parseId((req.params as Obj).id));
    return { ok: true };
  });

  // ---------- квізи ----------

  app.get('/api/quizzes', async () => store.listQuizzes());

  app.get('/api/quizzes/:id', async (req) => store.getQuiz(parseId((req.params as Obj).id)));

  app.post('/api/quizzes', async (req) => store.saveQuiz(null, parseQuizInput(asObject(req.body))));

  app.put('/api/quizzes/:id', async (req) => {
    const id = parseId((req.params as Obj).id);
    return store.saveQuiz(id, parseQuizInput(asObject(req.body)));
  });

  app.delete('/api/quizzes/:id', async (req) => {
    store.deleteQuiz(parseId((req.params as Obj).id));
    return { ok: true };
  });

  // ---------- учасники та історія ----------

  app.get('/api/participants', async () => store.listSavedParticipants());

  app.delete('/api/participants/:id', async (req) => {
    store.deleteSavedParticipant(parseId((req.params as Obj).id));
    return { ok: true };
  });

  app.get('/api/games', async () => store.listGames());

  // ---------- гра ----------

  app.get('/api/game', async () => ({ game: engine.view('host') }));

  app.post('/api/game/start', async (req) => {
    const body = asObject(req.body);
    const quizId = parseId(body.quizId);
    const mode: GameMode = body.mode === 'teams' ? 'teams' : 'individual';
    // Порожній список дозволено: гравці можуть приєднатися самі за QR-кодом.
    if (!Array.isArray(body.participants)) throw new HttpError(400, 'Некоректний список учасників');
    if (body.participants.length > 40) throw new HttpError(400, 'Забагато учасників (максимум 40)');
    const seen = new Set<string>();
    const participants: store.NewParticipant[] = body.participants.map((item: unknown) => {
      const o = asObject(item);
      const name = reqString(o, 'name', 'Ім’я', 40);
      const key = name.toLowerCase();
      if (seen.has(key)) throw new HttpError(400, `Учасник «${name}» доданий двічі`);
      seen.add(key);
      const members = optString(o, 'members', 'Склад команди', 200);
      return { name, members: mode === 'teams' && members ? members : null };
    });

    if (engine.hasActiveGame()) throw new HttpError(409, 'Гра вже йде. Спершу завершіть поточну.');
    const quiz = store.loadQuizForPlay(quizId);
    const created = store.createGame(quiz.id, quiz.title, mode, participants);
    engine.begin(
      createGameData({
        gameId: created.gameId,
        quizTitle: quiz.title,
        mode,
        timerSeconds: quiz.timerSeconds,
        participants: created.participants,
        categories: quiz.categories,
      }),
    );
    return { game: engine.view('host') };
  });

  app.post('/api/game/:action', async (req) => {
    const action = (req.params as Obj).action;
    const body = req.body === undefined || req.body === null ? {} : asObject(req.body);
    switch (action) {
      case 'open':
        engine.open(parseId(body.questionId));
        break;
      case 'pause':
        engine.pause();
        break;
      case 'resume':
        engine.resume();
        break;
      case 'select':
        engine.select(body.participantId === null ? null : parseId(body.participantId));
        break;
      case 'judge':
        if (typeof body.correct !== 'boolean') throw new HttpError(400, 'Вкажіть correct: true або false');
        engine.judge(body.correct);
        break;
      case 'close':
        engine.close();
        break;
      case 'finish':
        engine.finish();
        break;
      case 'join-open': {
        const url = reqString(body, 'url', 'Адреса', 200);
        if (!/^https?:\/\/\S+$/.test(url)) throw new HttpError(400, 'Некоректна адреса для приєднання');
        engine.setJoin(true, url);
        break;
      }
      case 'join-close':
        engine.setJoin(false);
        break;
      case 'dismiss':
        engine.dismiss();
        break;
      default:
        throw new HttpError(404, 'Невідома дія');
    }
    return { game: engine.view('host') };
  });
}
