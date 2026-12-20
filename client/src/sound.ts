import { useSyncExternalStore } from 'react';
import type { GameEventType } from './types';

// Окремий ключ для вікна проєктора, щоб звук не лунав двічі, коли обидва вікна відкриті в одному браузері.
const KEY = window.location.pathname.startsWith('/projector') ? 'quizz.sound.projector' : 'quizz.sound';
const listeners = new Set<() => void>();

let enabled = false;
try {
  enabled = localStorage.getItem(KEY) === '1';
} catch {
  enabled = false;
}

let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (!ctx) {
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

/** Браузери вмикають звук лише після дії користувача, тому будь-який клік «розблоковує» аудіо. */
export function unlockAudio(): void {
  const c = getContext();
  if (c && c.state === 'suspended') void c.resume();
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

export function setSoundEnabled(value: boolean): void {
  enabled = value;
  try {
    localStorage.setItem(KEY, value ? '1' : '0');
  } catch {
    // ігноруємо
  }
  if (value) {
    unlockAudio();
    playSound('correct-soft');
  }
  listeners.forEach((l) => l());
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => enabled,
  );
}

function tone(freq: number, start: number, duration: number, type: OscillatorType = 'sine', volume = 0.16) {
  const c = getContext();
  if (!c) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

export type SoundKind = GameEventType | 'tick' | 'correct-soft';

export function playSound(kind: SoundKind): void {
  if (!enabled) return;
  const c = getContext();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();
  switch (kind) {
    case 'tick':
      tone(880, 0, 0.07, 'square', 0.07);
      break;
    case 'open':
      tone(440, 0, 0.12, 'triangle');
      tone(660, 0.1, 0.18, 'triangle');
      break;
    case 'resume':
      tone(520, 0, 0.1, 'triangle');
      break;
    case 'buzz':
      tone(740, 0, 0.08, 'square', 0.12);
      tone(990, 0.07, 0.14, 'square', 0.12);
      break;
    case 'pause':
      tone(330, 0, 0.12, 'triangle');
      break;
    case 'correct':
    case 'correct-soft':
      tone(523, 0, 0.14);
      tone(659, 0.12, 0.14);
      tone(784, 0.24, 0.3);
      break;
    case 'wrong':
      tone(220, 0, 0.22, 'sawtooth', 0.12);
      tone(165, 0.2, 0.35, 'sawtooth', 0.12);
      break;
    case 'timeup':
      tone(196, 0, 0.25, 'square', 0.12);
      tone(196, 0.32, 0.25, 'square', 0.12);
      tone(147, 0.64, 0.5, 'square', 0.12);
      break;
    case 'finish':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.16, 0.3, 'triangle'));
      tone(1047, 0.7, 0.7, 'triangle');
      break;
    default:
      break;
  }
}
