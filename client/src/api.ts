import type {
  CategoryDto,
  GameHistoryItem,
  GameMode,
  GameView,
  NewParticipant,
  QuestionDto,
  QuestionInput,
  CloudState,
  ImportResult,
  PublishResult,
  QuizDto,
  QuizInput,
  SavedParticipant,
} from './types';

const TOKEN_KEY = 'quizz.token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // сховище недоступне — токен житиме лише до перезавантаження
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ігноруємо
  }
}

// Токен гравця, що приєднався з телефона (окремо від токена ведучого).
const PLAYER_KEY = 'quizz.player';

export function getPlayerToken(): string | null {
  try {
    return localStorage.getItem(PLAYER_KEY);
  } catch {
    return null;
  }
}

export function setPlayerToken(token: string): void {
  try {
    localStorage.setItem(PLAYER_KEY, token);
  } catch {
    // сховище недоступне — гравець приєднається знову після перезавантаження
  }
}

export function clearPlayerToken(): void {
  try {
    localStorage.removeItem(PLAYER_KEY);
  } catch {
    // ігноруємо
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Немає зв’язку із сервером', 0);
  }

  if (res.status === 401 && url !== '/api/login') {
    clearToken();
    window.dispatchEvent(new Event('quizz:unauthorized'));
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new ApiError(data?.error ?? `Помилка ${res.status}`, res.status);
  return data as T;
}

export const api = {
  login: (password: string) => request<{ token: string }>('POST', '/api/login', { password }),
  /** Приєднання гравця: за ім’ям або (повторно) за токеном. */
  join: (body: { name?: string; token?: string }) =>
    request<{ token: string; name: string }>('POST', '/api/join', body),
  info: () => request<{ urls: string[]; port: number }>('GET', '/api/info'),

  categories: () => request<CategoryDto[]>('GET', '/api/categories'),
  createCategory: (name: string) => request<CategoryDto>('POST', '/api/categories', { name }),
  renameCategory: (id: number, name: string) =>
    request<{ ok: true }>('PUT', `/api/categories/${id}`, { name }),
  deleteCategory: (id: number) => request<{ ok: true }>('DELETE', `/api/categories/${id}`),

  createQuestion: (categoryId: number, input: QuestionInput) =>
    request<QuestionDto>('POST', `/api/categories/${categoryId}/questions`, input),
  updateQuestion: (id: number, input: QuestionInput) =>
    request<QuestionDto>('PUT', `/api/questions/${id}`, input),
  deleteQuestion: (id: number) => request<{ ok: true }>('DELETE', `/api/questions/${id}`),

  quizzes: () => request<QuizDto[]>('GET', '/api/quizzes'),
  saveQuiz: (id: number | null, input: QuizInput) =>
    id === null
      ? request<QuizDto>('POST', '/api/quizzes', input)
      : request<QuizDto>('PUT', `/api/quizzes/${id}`, input),
  deleteQuiz: (id: number) => request<{ ok: true }>('DELETE', `/api/quizzes/${id}`),

  participants: () => request<SavedParticipant[]>('GET', '/api/participants'),
  deleteParticipant: (id: number) => request<{ ok: true }>('DELETE', `/api/participants/${id}`),

  games: () => request<GameHistoryItem[]>('GET', '/api/games'),

  startGame: (quizId: number, mode: GameMode, participants: NewParticipant[]) =>
    request<{ game: GameView | null }>('POST', '/api/game/start', { quizId, mode, participants }),
  gameAction: (action: string, body: Record<string, unknown> = {}) =>
    request<{ game: GameView | null }>('POST', `/api/game/${action}`, body),

  cloud: () => request<CloudState>('GET', '/api/cloud'),
  cloudPublish: (quizId: number) => request<PublishResult>('POST', '/api/cloud/publish', { quizId }),
  cloudPull: (key: string) => request<ImportResult & { downloaded: number }>('POST', '/api/cloud/pull', { key }),
  importQuiz: (data: unknown) => request<ImportResult>('POST', '/api/import', data),

  upload: (file: File): Promise<string> => uploadFile('/api/upload', file),
  uploadAudio: (file: File): Promise<string> => uploadFile('/api/upload-audio', file),
};

const AUDIO_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  flac: 'audio/flac',
};

async function uploadFile(url: string, file: File): Promise<string> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const contentType = file.type || AUDIO_TYPES[extension] || '';
  const headers: Record<string, string> = { 'Content-Type': contentType };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers, body: file });
  } catch {
    throw new ApiError('Немає зв’язку із сервером', 0);
  }
  const data = (await res.json().catch(() => null)) as { path?: string; error?: string } | null;
  if (!res.ok || !data?.path) throw new ApiError(data?.error ?? `Помилка ${res.status}`, res.status);
  return data.path;
}
