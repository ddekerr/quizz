// Мінімальний клієнт S3-сумісного сховища (Cloudflare R2) без зовнішніх залежностей: підпис AWS Signature V4.
// Потрібні лише чотири дії: покласти файл, забрати файл, перелічити файли й перевірити налаштування.
import { createHash, createHmac } from 'node:crypto';
import { config } from './config.js';
import { HttpError } from './errors.js';

export function cloudEnabled(): boolean {
  return config.r2 !== null;
}

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** Кодування за правилами AWS: усе, крім A–Z a–z 0–9 - _ . ~, у %XX (для шляху зі збереженням «/»). */
export function awsEncode(value: string, keepSlash = false): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%2F/g, keepSlash ? '/' : '%2F');
}

export interface SignInput {
  method: string;
  /** Уже закодований шлях, що починається з «/». */
  path: string;
  /** Параметри запиту (незакодовані). */
  query: Record<string, string>;
  /** Заголовки, що підписуються; імена малими літерами (host, x-amz-date, x-amz-content-sha256 тощо). */
  headers: Record<string, string>;
  payloadHash: string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Формат 20130524T000000Z. */
  amzDate: string;
}

/** Повертає значення заголовка Authorization (AWS Signature V4). */
export function signV4(input: SignInput): string {
  const dateStamp = input.amzDate.slice(0, 8);
  const names = Object.keys(input.headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${input.headers[n].trim()}\n`).join('');
  const signedHeaders = names.join(';');
  const canonicalQuery = Object.keys(input.query)
    .map((k) => [awsEncode(k), awsEncode(input.query[k])] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const canonicalRequest = [
    input.method,
    input.path,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    input.payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/${input.region}/${input.service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', input.amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${input.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, input.region);
  const kService = hmac(kRegion, input.service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  return `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

function requireConfig() {
  if (!config.r2) {
    throw new HttpError(400, 'Хмару не налаштовано: заповніть змінні R2_* у файлі .env і перезапустіть сервер');
  }
  return config.r2;
}

async function request(
  method: 'GET' | 'PUT',
  key: string,
  options: { query?: Record<string, string>; body?: Buffer; contentType?: string } = {},
): Promise<Response> {
  const r2 = requireConfig();
  const url = new URL(r2.endpoint);
  const path = `/${awsEncode(r2.bucket)}${key ? `/${awsEncode(key, true)}` : ''}`;
  const query = options.query ?? {};
  const body = options.body ?? Buffer.alloc(0);
  const payloadHash = sha256Hex(body);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  const authorization = signV4({
    method,
    path,
    query,
    headers,
    payloadHash,
    region: r2.region,
    service: 's3',
    accessKeyId: r2.accessKeyId,
    secretAccessKey: r2.secretAccessKey,
    amzDate,
  });
  const search = Object.keys(query)
    .map((k) => `${awsEncode(k)}=${awsEncode(query[k])}`)
    .join('&');
  const sendHeaders: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: authorization,
  };
  if (options.contentType) sendHeaders['Content-Type'] = options.contentType;
  try {
    return await fetch(`${url.origin}${path}${search ? `?${search}` : ''}`, {
      method,
      headers: sendHeaders,
      body: method === 'PUT' ? new Uint8Array(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new HttpError(502, 'Немає зв’язку з хмарним сховищем (перевірте інтернет)');
  }
}

async function failure(res: Response, action: string): Promise<never> {
  const text = await res.text().catch(() => '');
  const code = /<Code>([^<]*)<\/Code>/.exec(text)?.[1];
  const hint =
    res.status === 403
      ? ' Перевірте ключі доступу й назву бакета в .env.'
      : res.status === 404
        ? ' Бакет чи файл не знайдено.'
        : '';
  throw new HttpError(502, `Хмара: не вдалося ${action} (${res.status}${code ? `, ${code}` : ''}).${hint}`);
}

export async function cloudPut(key: string, body: Buffer, contentType: string): Promise<void> {
  const res = await request('PUT', key, { body, contentType });
  if (!res.ok) await failure(res, 'зберегти файл');
}

export async function cloudGet(key: string): Promise<Buffer> {
  const res = await request('GET', key);
  if (res.status === 404) throw new HttpError(404, `У хмарі немає файлу «${key}»`);
  if (!res.ok) await failure(res, 'отримати файл');
  return Buffer.from(await res.arrayBuffer());
}

function xmlUnescape(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export interface CloudObject {
  key: string;
  size: number;
}

/** Перелік файлів за префіксом (усі сторінки). */
export async function cloudList(prefix: string): Promise<CloudObject[]> {
  const result: CloudObject[] = [];
  let token = '';
  for (let page = 0; page < 100; page += 1) {
    const query: Record<string, string> = { 'list-type': '2', prefix };
    if (token) query['continuation-token'] = token;
    const res = await request('GET', '', { query });
    if (!res.ok) await failure(res, 'отримати список файлів');
    const xml = await res.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = /<Key>([\s\S]*?)<\/Key>/.exec(m[1])?.[1];
      const size = Number(/<Size>(\d+)<\/Size>/.exec(m[1])?.[1] ?? 0);
      if (key) result.push({ key: xmlUnescape(key), size });
    }
    if (!/<IsTruncated>true<\/IsTruncated>/.test(xml)) break;
    token = xmlUnescape(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '');
    if (!token) break;
  }
  return result;
}
