import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';
import { HttpError } from './errors.js';
import type { GameEngine } from './game.js';
import type { Role } from './types.js';

type ClientInfo = { role: Role } | { role: 'player'; participantId: number };

/**
 * WebSocket-хаб.
 *  - role=host (потрібен токен ведучого): повний стан разом з відповіддю;
 *  - role=projector: той самий стан без відповіді, доки її не відкрито;
 *  - role=player (потрібен токен гравця): стан для телефона й повідомлення {type:'buzz'}.
 */
export function attachHub(server: Server, engine: GameEngine): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const clients = new Map<WebSocket, ClientInfo>();
  const alive = new WeakSet<WebSocket>();

  function stateFor(info: ClientInfo): unknown {
    return info.role === 'player' ? engine.playerView(info.participantId) : engine.view(info.role);
  }

  function push(ws: WebSocket, info: ClientInfo): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'state', serverNow: Date.now(), state: stateFor(info) }));
  }

  function broadcast(): void {
    for (const [ws, info] of clients) push(ws, info);
  }

  engine.subscribe(broadcast);

  function onMessage(ws: WebSocket, info: ClientInfo, raw: string): void {
    if (info.role !== 'player') return;
    let message: { type?: unknown };
    try {
      message = JSON.parse(raw) as { type?: unknown };
    } catch {
      return;
    }
    if (message.type !== 'buzz') return;
    try {
      engine.buzz(info.participantId);
    } catch (err) {
      if (err instanceof HttpError && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'notice', message: err.message }));
      }
    }
  }

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const requested = url.searchParams.get('role');
    let info: ClientInfo | null;
    if (requested === 'host') {
      info = verifyToken(url.searchParams.get('token')) ? { role: 'host' } : null;
    } else if (requested === 'player') {
      const participantId = engine.playerIdByToken(url.searchParams.get('token') ?? '');
      info = participantId === null ? null : { role: 'player', participantId };
    } else {
      info = { role: 'projector' };
    }
    if (!info) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const accepted: ClientInfo = info;
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.set(ws, accepted);
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('message', (data) => onMessage(ws, accepted, String(data)));
      ws.on('close', () => clients.delete(ws));
      ws.on('error', () => clients.delete(ws));
      push(ws, accepted);
    });
  });

  // Кожні 25 с перевіряємо живі з'єднання (телефон міг заснути або вийти з мережі).
  setInterval(() => {
    for (const ws of clients.keys()) {
      if (!alive.has(ws)) {
        ws.terminate();
        clients.delete(ws);
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 25_000).unref();
}
