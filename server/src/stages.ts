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

/** Множник балів етапу: перший ×1, другий ×2, третій ×4, далі подвоєння (×8, ×16…). */
export function stageMultiplier(stageIndex: number): number {
  return 2 ** Math.max(0, stageIndex);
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
