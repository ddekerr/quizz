import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'quizz.theme';
const listeners = new Set<() => void>();

function readInitial(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ігноруємо
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

let current: Theme = readInitial();
document.documentElement.dataset.theme = current;

export function toggleTheme(): void {
  current = current === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = current;
  try {
    localStorage.setItem(KEY, current);
  } catch {
    // ігноруємо
  }
  listeners.forEach((l) => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
