import { HttpError } from './errors.js';
import { DIFFICULTIES, MEDIA_KINDS, type Difficulty, type MediaKind } from './types.js';

export type Obj = Record<string, unknown>;

export function asObject(value: unknown): Obj {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, 'Некоректне тіло запиту');
  }
  return value as Obj;
}

export function reqString(o: Obj, key: string, label: string, max: number): string {
  const value = o[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new HttpError(400, `Поле «${label}» обов’язкове`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HttpError(400, `Поле «${label}» задовге (максимум ${max})`);
  return trimmed;
}

export function optString(o: Obj, key: string, label: string, max: number): string {
  const value = o[key];
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new HttpError(400, `Поле «${label}» має бути текстом`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new HttpError(400, `Поле «${label}» задовге (максимум ${max})`);
  return trimmed;
}

const UPLOAD_PATH = /^\/uploads\/[A-Za-z0-9._-]+$/;

/** Шлях до завантаженого файлу (картинки чи аудіо) у папці uploads. */
export function optImagePath(o: Obj, key: string, label: string): string | null {
  const value = o[key];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !UPLOAD_PATH.test(value)) {
    throw new HttpError(400, `Некоректний шлях до файлу («${label}»)`);
  }
  return value;
}

export function optMediaKind(o: Obj, key: string): MediaKind | null {
  const value = o[key];
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !MEDIA_KINDS.includes(value as MediaKind)) {
    throw new HttpError(400, 'Некоректний тип медіа (image або audio)');
  }
  return value as MediaKind;
}

export function reqInt(o: Obj, key: string, label: string, min: number, max: number): number {
  const value = o[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, `Поле «${label}» має бути цілим числом від ${min} до ${max}`);
  }
  return value;
}

export function reqDifficulty(o: Obj, key: string): Difficulty {
  const value = o[key];
  if (typeof value !== 'string' || !DIFFICULTIES.includes(value as Difficulty)) {
    throw new HttpError(400, 'Некоректна складність');
  }
  return value as Difficulty;
}

export function reqIntArray(o: Obj, key: string, label: string, maxLength: number): number[] {
  const value = o[key];
  if (!Array.isArray(value) || value.length === 0 || value.length > maxLength) {
    throw new HttpError(400, `Поле «${label}» має містити від 1 до ${maxLength} елементів`);
  }
  const result: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item)) {
      throw new HttpError(400, `Поле «${label}» містить некоректне значення`);
    }
    if (result.includes(item)) throw new HttpError(400, `Поле «${label}» містить дублікати`);
    result.push(item);
  }
  return result;
}

export function parseId(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Некоректний ідентифікатор');
  return n;
}
