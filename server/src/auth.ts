import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, number>();

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function checkPassword(candidate: string): boolean {
  if (!config.password) return false;
  return timingSafeEqual(digest(candidate), digest(config.password));
}

export function issueToken(): string {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

export function verifyToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const expires = sessions.get(token);
  if (expires === undefined) return false;
  if (expires < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

// Проста лічильна схема обмеження частоти: не більше max запитів на хвилину з однієї адреси.
type Limiter = (ip: string) => boolean;
const limiters: Map<string, { count: number; resetAt: number }>[] = [];

function makeLimiter(max: number): Limiter {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  limiters.push(attempts);
  return (ip) => {
    const now = Date.now();
    const entry = attempts.get(ip);
    if (!entry || entry.resetAt < now) {
      attempts.set(ip, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

/** Спроби входу ведучого: 10 на хвилину. */
export const loginAllowed = makeLimiter(10);
/** Спроби приєднання гравців: 20 на хвилину (кожен телефон має власну адресу). */
export const joinAllowed = makeLimiter(20);

setInterval(() => {
  const now = Date.now();
  for (const [token, expires] of sessions) if (expires < now) sessions.delete(token);
  for (const attempts of limiters) {
    for (const [ip, entry] of attempts) if (entry.resetAt < now) attempts.delete(ip);
  }
}, 10 * 60_000).unref();
