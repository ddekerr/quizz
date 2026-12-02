export const MAX_CATEGORIES_PER_STAGE = 6;
export const QUESTIONS_PER_CATEGORY = 5;

/**
 * Розмір кожного етапу. Етапів ceil(N / 6), категорії розподіляються рівномірно,
 * залишок отримують перші етапи: 8 → 4+4, 16 → 6+5+5, 7 → 4+3.
 */
export function stageSizes(count: number, max = MAX_CATEGORIES_PER_STAGE): number[] {
  if (count <= 0) return [];
  const stages = Math.ceil(count / max);
  const base = Math.floor(count / stages);
  const extra = count % stages;
  return Array.from({ length: stages }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Множники балів за етапами: плавна експонента (≈×1,5 на етап) лише з цілих чисел.
 * Таблиці вистачає на максимум етапів квізу (60 категорій = 10 етапів);
 * далі, про всяк випадок, продовжується той самий ріст ×1,5.
 */
const STAGE_MULTIPLIERS = [1, 2, 3, 5, 8, 12, 18, 27, 40, 60];

export function stageMultiplier(stageIndex: number): number {
  const index = Math.max(0, Math.floor(stageIndex));
  if (index < STAGE_MULTIPLIERS.length) return STAGE_MULTIPLIERS[index];
  let value = STAGE_MULTIPLIERS[STAGE_MULTIPLIERS.length - 1];
  for (let i = STAGE_MULTIPLIERS.length; i <= index; i++) value = Math.round(value * 1.5);
  return value;
}

export function splitStages<T>(items: T[], max = MAX_CATEGORIES_PER_STAGE): T[][] {
  const result: T[][] = [];
  let offset = 0;
  for (const size of stageSizes(items.length, max)) {
    result.push(items.slice(offset, offset + size));
    offset += size;
  }
  return result;
}
