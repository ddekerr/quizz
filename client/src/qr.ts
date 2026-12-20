// Невеликий генератор QR-кодів без залежностей: байтовий режим (UTF-8), рівень виправлення
// помилок M, версії 1–10 (до 213 байтів). Для адреси на кшталт http://192.168.0.5:3000/join вистачає з запасом.
// Алгоритм: розкладка модулів, Ріда-Соломон над GF(256) і вибір маски за штрафами за специфікацією ISO 18004.

interface VersionInfo {
  /** Усього кодових слів (дані + виправлення). */
  raw: number;
  /** Слів виправлення помилок на блок. */
  ecc: number;
  blocks: number;
  /** Координати вирівнювальних візерунків. */
  align: number[];
}

// Рівень M, версії 1–10.
const VERSIONS: VersionInfo[] = [
  { raw: 26, ecc: 10, blocks: 1, align: [] },
  { raw: 44, ecc: 16, blocks: 1, align: [6, 18] },
  { raw: 70, ecc: 26, blocks: 1, align: [6, 22] },
  { raw: 100, ecc: 18, blocks: 2, align: [6, 26] },
  { raw: 134, ecc: 24, blocks: 2, align: [6, 30] },
  { raw: 172, ecc: 16, blocks: 4, align: [6, 34] },
  { raw: 196, ecc: 18, blocks: 4, align: [6, 22, 38] },
  { raw: 242, ecc: 22, blocks: 4, align: [6, 24, 42] },
  { raw: 292, ecc: 22, blocks: 5, align: [6, 26, 46] },
  { raw: 346, ecc: 26, blocks: 5, align: [6, 28, 50] },
];

export const QR_MAX_BYTES = 213;

// ---------- Поле Галуа GF(256), поліном 0x11D ----------

function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree: number): number[] {
  const result: number[] = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
  const result: number[] = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] ^= gfMultiply(coef, factor);
    });
  }
  return result;
}

// ---------- Кодування даних ----------

function buildDataCodewords(bytes: number[], version: number, dataCapacity: number): number[] {
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // байтовий режим
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, dataCapacity * 8 - bits.length)); // термінатор
  while (bits.length % 8 !== 0) bits.push(0);
  for (let pad = 0xec; bits.length < dataCapacity * 8; pad ^= 0xec ^ 0x11) push(pad, 8);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
    data.push(value);
  }
  return data;
}

function addEccAndInterleave(data: number[], info: VersionInfo): number[] {
  const { raw, ecc, blocks: numBlocks } = info;
  const numShortBlocks = numBlocks - (raw % numBlocks);
  const shortBlockLen = Math.floor(raw / numBlocks);
  const divisor = rsDivisor(ecc);

  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const chunk = data.slice(k, k + shortBlockLen - ecc + (i < numShortBlocks ? 0 : 1));
    k += chunk.length;
    const eccWords = rsRemainder(chunk, divisor);
    if (i < numShortBlocks) chunk.push(0); // вирівнюємо довжину коротких блоків (цей елемент пропускається нижче)
    blocks.push(chunk.concat(eccWords));
  }

  const result: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - ecc || j >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
}

// ---------- Побудова матриці ----------

/**
 * Створює матрицю QR-коду: true — темний модуль. Тиху зону (4 модулі) малює той, хто відображає.
 * Кидає помилку, якщо текст не вміщується (більше QR_MAX_BYTES байтів UTF-8).
 */
export function qrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));

  let version = 0;
  let dataCapacity = 0;
  for (let v = 1; v <= VERSIONS.length; v++) {
    const info = VERSIONS[v - 1];
    const capacity = info.raw - info.ecc * info.blocks;
    if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= capacity * 8) {
      version = v;
      dataCapacity = capacity;
      break;
    }
  }
  if (version === 0) throw new Error(`Текст задовгий для QR-коду (${bytes.length} байтів, максимум ${QR_MAX_BYTES})`);

  const info = VERSIONS[version - 1];
  const codewords = addEccAndInterleave(buildDataCodewords(bytes, version, dataCapacity), info);

  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  const setFunction = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };
  const bit = (value: number, i: number) => ((value >>> i) & 1) !== 0;

  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) setFunction(x, y, dist !== 2 && dist !== 4);
      }
    }
  };
  const drawAlignment = (cx: number, cy: number) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  };

  const drawFormatBits = (mask: number) => {
    // Рівень M має код 0; далі 3 біти маски й 10 біт BCH.
    const data = (0 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFunction(8, i, bit(bits, i));
    setFunction(8, 7, bit(bits, 6));
    setFunction(8, 8, bit(bits, 7));
    setFunction(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) setFunction(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, bit(bits, i));
    setFunction(8, size - 8, true); // завжди темний модуль
  };

  const drawVersion = () => {
    if (version < 7) return;
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, bit(bits, i));
      setFunction(b, a, bit(bits, i));
    }
  };

  // Службові візерунки.
  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);
  const align = info.align;
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const onFinder =
        (i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0);
      if (!onFinder) drawAlignment(align[i], align[j]);
    }
  }
  drawFormatBits(0); // резервує місце, значення перезапишеться
  drawVersion();

  // Розміщення даних зигзагом, знизу вгору й назад, парами стовпців.
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < codewords.length * 8) {
          modules[y][x] = bit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex++;
        }
      }
    }
  }

  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let invert: boolean;
        switch (mask) {
          case 0:
            invert = (x + y) % 2 === 0;
            break;
          case 1:
            invert = y % 2 === 0;
            break;
          case 2:
            invert = x % 3 === 0;
            break;
          case 3:
            invert = (x + y) % 3 === 0;
            break;
          case 4:
            invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
            break;
          case 5:
            invert = ((x * y) % 2) + ((x * y) % 3) === 0;
            break;
          case 6:
            invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
            break;
          default:
            invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
        }
        if (!isFunction[y][x] && invert) modules[y][x] = !modules[y][x];
      }
    }
  };

  const penalty = (): number => {
    let result = 0;
    const finderA = [true, false, true, true, true, false, true, false, false, false, false];
    const finderB = [false, false, false, false, true, false, true, true, true, false, true];
    for (let dir = 0; dir < 2; dir++) {
      for (let i = 0; i < size; i++) {
        const line: boolean[] = [];
        for (let j = 0; j < size; j++) line.push(dir === 0 ? modules[i][j] : modules[j][i]);
        // Серії однакових модулів (5 і більше).
        let runColor = line[0];
        let runLength = 1;
        for (let j = 1; j < size; j++) {
          if (line[j] === runColor) {
            runLength++;
            if (runLength === 5) result += 3;
            else if (runLength > 5) result += 1;
          } else {
            runColor = line[j];
            runLength = 1;
          }
        }
        // Візерунки, схожі на кутовий.
        for (let j = 0; j + 11 <= size; j++) {
          let matchA = true;
          let matchB = true;
          for (let k = 0; k < 11; k++) {
            if (line[j + k] !== finderA[k]) matchA = false;
            if (line[j + k] !== finderB[k]) matchB = false;
          }
          if (matchA) result += 40;
          if (matchB) result += 40;
        }
      }
    }
    // Блоки 2×2.
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
      }
    }
    // Баланс темних і світлих модулів.
    let dark = 0;
    for (const row of modules) for (const m of row) if (m) dark++;
    const total = size * size;
    result += Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return result;
  };

  let bestMask = 0;
  let bestPenalty = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormatBits(mask);
    const p = penalty();
    if (p < bestPenalty) {
      bestPenalty = p;
      bestMask = mask;
    }
    applyMask(mask); // скасовуємо маску
  }
  applyMask(bestMask);
  drawFormatBits(bestMask);
  return modules;
}
