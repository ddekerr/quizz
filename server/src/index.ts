import { existsSync } from 'node:fs';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { config } from './config.js';
import './db.js';
import { HttpError } from './errors.js';
import { GameEngine } from './game.js';
import { attachHub } from './hub.js';
import { lanUrls, registerRoutes } from './routes.js';
import { addGameParticipant, saveGame, takeActiveGame } from './store.js';

if (!config.password) {
  console.error(
    'Не задано пароль ведучого. Скопіюйте .env.example у .env і вкажіть QUIZ_PASSWORD (або передайте змінну середовища).',
  );
  process.exit(1);
}

const app = Fastify({ logger: { level: 'info' }, bodyLimit: 1024 * 1024 });

app.setErrorHandler((error: FastifyError, req, reply) => {
  if (error instanceof HttpError) {
    return reply.status(error.statusCode).send({ error: error.message });
  }
  const status = error.statusCode ?? 500;
  if (status < 500) return reply.status(status).send({ error: error.message });
  req.log.error(error);
  return reply.status(500).send({ error: 'Внутрішня помилка сервера' });
});

const engine = new GameEngine(saveGame, addGameParticipant);
const resumed = takeActiveGame();
if (resumed) {
  engine.restore(resumed);
  app.log.info(`Відновлено незавершену гру «${resumed.quizTitle}» (таймер на паузі)`);
}

const hasClient = existsSync(config.clientDist);
if (hasClient) {
  await app.register(fastifyStatic, { root: config.clientDist });
} else {
  app.log.warn('Збірки клієнта немає (client/dist). Працює лише API; для розробки запустіть npm run dev.');
}
await app.register(fastifyStatic, {
  root: config.uploadsDir,
  prefix: '/uploads/',
  decorateReply: false,
  maxAge: '30d',
  immutable: true,
});

registerRoutes(app, engine);

app.setNotFoundHandler((req, reply) => {
  const path = req.url.split('?')[0];
  const isApi = path.startsWith('/api/') || path.startsWith('/uploads/') || path === '/ws';
  if (hasClient && req.method === 'GET' && !isApi) {
    return reply.sendFile('index.html');
  }
  return reply.status(404).send({ error: 'Не знайдено' });
});

attachHub(app.server, engine);

await app.listen({ port: config.port, host: config.host });

console.log('');
console.log('Quizz запущено:');
console.log(`  на цьому комп'ютері:  http://localhost:${config.port}`);
for (const url of lanUrls()) {
  console.log(`  у локальній мережі:   ${url}   (пульт для телефону: ${url}/remote)`);
}
console.log('');
