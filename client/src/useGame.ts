import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getToken } from './api';
import { playSound } from './sound';
import type { ActiveView, GameView } from './types';

export type GameRole = 'host' | 'projector';

/**
 * Підписка на стан гри через WebSocket. game: undefined — ще не отримано,
 * null — гри немає. offset — різниця між годинником сервера й клієнта (мс).
 */
export function useGameState(role: GameRole) {
  const [game, setGame] = useState<GameView | null | undefined>(undefined);
  const [connected, setConnected] = useState(false);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let closed = false;
    let retryTimer: number | undefined;
    let attempt = 0;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = encodeURIComponent(getToken() ?? '');
      socket = new WebSocket(`${protocol}//${window.location.host}/ws?role=${role}&token=${token}`);
      socket.onopen = () => {
        attempt = 0;
        setConnected(true);
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as {
            type: string;
            serverNow: number;
            state: GameView | null;
          };
          if (message.type === 'state') {
            setOffset(message.serverNow - Date.now());
            setGame(message.state);
          }
        } catch {
          // некоректне повідомлення ігноруємо
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (closed) return;
        // Якщо токен застарів, сервер відмовляє в підключенні: перевірка поверне 401 і покаже форму входу.
        if (role === 'host') void api.info().catch(() => undefined);
        retryTimer = window.setTimeout(connect, Math.min(5000, 500 * 2 ** attempt));
        attempt += 1;
      };
      socket.onerror = () => socket?.close();
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [role]);

  return { game, connected, offset };
}

/** Час за годинником сервера, що оновлюється, поки enabled. */
export function useServerNow(offset: number, enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now() + offset);
    const id = window.setInterval(() => setNow(Date.now() + offset), 100);
    return () => window.clearInterval(id);
  }, [offset, enabled]);
  return now;
}

export function remainingMs(active: ActiveView, now: number): number {
  if (active.status === 'running' && active.endsAt !== null) return Math.max(0, active.endsAt - now);
  return active.remainingMs;
}

/** Звуки подій гри та відлік останніх секунд. Першу подію після підключення не програє. */
export function useGameSounds(game: GameView | null | undefined, now: number): void {
  const lastSeq = useRef<number | null>(null);
  const seq = game?.lastEvent?.seq ?? 0;
  const type = game?.lastEvent?.type;
  const loaded = game !== undefined;

  useEffect(() => {
    if (!loaded) return;
    if (lastSeq.current === null) {
      lastSeq.current = seq;
      return;
    }
    if (seq !== lastSeq.current) {
      lastSeq.current = seq;
      if (type) playSound(type);
    }
  }, [loaded, seq, type]);

  const active = game?.active ?? null;
  const secondsLeft =
    active && active.status === 'running' ? Math.ceil(remainingMs(active, now) / 1000) : null;
  useEffect(() => {
    if (secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 5) playSound('tick');
  }, [secondsLeft]);
}

/** Дії ведучого над грою (екран ведучого й пульт). Помилки сервера повертаються текстом. */
export function useHostActions() {
  const [error, setError] = useState('');
  const act = useCallback(async (action: string, body: Record<string, unknown> = {}) => {
    setError('');
    try {
      await api.gameAction(action, body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося виконати дію');
    }
  }, []);
  return { act, error };
}

/**
 * Можливі адреси сторінки приєднання: поточна (якщо ведучий відкрив застосунок не через localhost)
 * та адреси комп’ютера в локальній мережі. Поточна вибрана адреса (якщо є) завжди в списку.
 */
export function useJoinCandidates(currentUrl: string | null): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const here = window.location;
    const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(here.hostname);
    const list: string[] = isLocal ? [] : [`${here.origin}/join`];
    api
      .info()
      .then((info) => {
        for (const base of info.urls) {
          const url = `${base}/join`;
          if (!list.includes(url)) list.push(url);
        }
        setUrls([...list]);
      })
      .catch(() => setUrls(list));
  }, []);
  return currentUrl && !urls.includes(currentUrl) ? [currentUrl, ...urls] : urls;
}

export function formatTime(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
