import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';
import type { GameEngine } from './game.js';
import type { Role } from './types.js';

/**
 * WebSocket-хаб. Ведучі (role=host, потрібен токен) бачать повний стан разом з відповіддю,
 * проєктор (role=projector) отримує той самий стан без відповіді, доки її не відкрито.
 */
export function attachHub(server: Server, engine: GameEngine): void {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<WebSocket, Role>();
  const alive = new WeakSet<WebSocket>();

  function push(ws: WebSocket, role: Role): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'state', serverNow: Date.now(), state: engine.view(role) }));
  }

  function broadcast(): void {
    for (const [ws, role] of clients) push(ws, role);
  }

  engine.subscribe(broadcast);

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const role: Role = url.searchParams.get('role') === 'host' ? 'host' : 'projector';
    if (role === 'host' && !verifyToken(url.searchParams.get('token'))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.set(ws, role);
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('close', () => clients.delete(ws));
      ws.on('error', () => clients.delete(ws));
      push(ws, role);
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
