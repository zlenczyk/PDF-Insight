import { AnalyzeRequestSchema, type AnalyzeRequest } from '../../src/lib/schema';

export type ErrorCode =
  | 'FORBIDDEN_ORIGIN'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'DAILY_LIMIT'
  | 'AI_TIMEOUT'
  | 'AI_ERROR';

/** Zwraca origin żądania, jeśli jest na liście dozwolonych (ALLOWED_ORIGINS), inaczej null. */
export function allowedOrigin(origin: string | null, allowedList: string): string | null {
  if (!origin) return null;
  const allowed = allowedList.split(',').map((o) => o.trim());
  return allowed.includes(origin) ? origin : null;
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

export type BodyResult =
  | { ok: true; body: AnalyzeRequest }
  | { ok: false; code: 'BAD_REQUEST' | 'PAYLOAD_TOO_LARGE'; message: string };

/** Parsuje i waliduje body żądania. Komunikaty nie zawierają treści od klienta. */
export function parseBody(raw: string, maxChars: number): BodyResult {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'BAD_REQUEST', message: 'Invalid JSON' };
  }
  const result = AnalyzeRequestSchema.safeParse(json);
  if (!result.success) return { ok: false, code: 'BAD_REQUEST', message: 'Invalid request body' };
  if (result.data.text.length > maxChars) {
    return { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'Text too long' };
  }
  return { ok: true, body: result.data };
}

/**
 * Wyczerpany dzienny limit darmowych neuronów Workers AI (błąd 4006) to osobny komunikat
 * dla użytkownika („spróbuj jutro”); pozostałe błędy modelu to AI_ERROR.
 */
export function aiErrorCode(e: unknown): 'DAILY_LIMIT' | 'AI_TIMEOUT' | 'AI_ERROR' {
  const message = e instanceof Error ? e.message : String(e);
  if (message === 'AI_TIMEOUT') return 'AI_TIMEOUT';
  if (/\b4006\b|daily free allocation/i.test(message)) return 'DAILY_LIMIT';
  return 'AI_ERROR';
}

/**
 * Rate-limit and budget key. IPv6 clients usually control a whole /64, so the key is the
 * /64 prefix; otherwise rotating addresses would bypass per-client limits.
 */
export function clientKey(ip: string | null): string {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? headParts
      : [
          ...headParts,
          ...Array<string>(8 - headParts.length - tailParts.length).fill('0'),
          ...tailParts,
        ];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * Upper estimate of the Workers AI cost (neurons) of one call, from measurements:
 * ~0.009 per input token, ~0.028 per output token, ~3 characters per token, full max_tokens.
 */
export function estimateCost(textLength: number, maxTokens: number): number {
  return Math.ceil((textLength / 3) * 0.009 + maxTokens * 0.028);
}

/** True for `application/json` with optional parameters (e.g. charset). */
export function isJsonContentType(header: string | null): boolean {
  return (header ?? '').split(';')[0]?.trim().toLowerCase() === 'application/json';
}

/**
 * Reads the body as text, stopping as soon as it exceeds `maxBytes` (also for chunked
 * bodies without Content-Length). Returns null when the body is too large.
 */
export async function readBody(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** Odrzuca obietnicę po `ms` milisekundach błędem AI_TIMEOUT. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('AI_TIMEOUT')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
