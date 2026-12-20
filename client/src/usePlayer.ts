import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, clearPlayerToken } from './api';
import type { PlayerView } from './types';

/**
 * Стан гравця з телефона через WebSocket. view: undefined — ще не отримано, null — гри немає.
 * Якщо сервер більше не знає токена (гру завершено чи сеанс застарів), викликається onInvalid.
 */
export function usePlayerState(token: string, onInvalid: () => void) {
  const [view, setView] = useState<PlayerView | null | undefined>(undefined);
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState('');
  const socketRef = useRef<WebSocket | null>(null);
  const onInvalidRef = useRef(onInvalid);
  onInvalidRef.current = onInvalid;

  useEffect(() => {
    let closed = false;
    let retryTimer: number | undefined;
    let noticeTimer: number | undefined;
    let attempt = 0;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(
        `${protocol}//${window.location.host}/ws?role=player&token=${encodeURIComponent(token)}`,
      );
      socketRef.current = socket;
      socket.onopen = () => {
        attempt = 0;
        setConnected(true);
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as {
            type: string;
            state?: PlayerView | null;
            message?: string;
          };
          if (message.type === 'state') {
            setView(message.state ?? null);
          } else if (message.type === 'notice' && message.message) {
            setNotice(message.message);
            window.clearTimeout(noticeTimer);
            noticeTimer = window.setTimeout(() => setNotice(''), 3000);
          }
        } catch {
          // некоректне повідомлення ігноруємо
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (closed) return;
        // Сервер відхиляє з’єднання з невідомим токеном: перевіряємо, чи це так, і виходимо до форми.
        api.join({ token }).catch((err) => {
          if (err instanceof ApiError && err.status === 404) {
            clearPlayerToken();
            onInvalidRef.current();
          }
        });
        retryTimer = window.setTimeout(connect, Math.min(4000, 400 * 2 ** attempt));
        attempt += 1;
      };
      socket.onerror = () => socket.close();
    };

    // Телефон міг заснути: коли вкладка знову видима, підключаємося без очікування.
    const onVisible = () => {
      const socket = socketRef.current;
      if (document.visibilityState === 'visible' && (!socket || socket.readyState === WebSocket.CLOSED)) {
        window.clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    connect();
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.clearTimeout(retryTimer);
      window.clearTimeout(noticeTimer);
      socketRef.current?.close();
    };
  }, [token]);

  const buzz = useCallback(() => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'buzz' }));
  }, []);

  return { view, connected, notice, buzz };
}
