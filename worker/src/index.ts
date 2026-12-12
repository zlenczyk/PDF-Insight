import { toModelJsonSchema } from '../../src/lib/schema';
import {
  aiErrorCode,
  allowedOrigin,
  corsHeaders,
  parseBody,
  withTimeout,
  type ErrorCode,
} from './http';
import { buildMessages } from './prompt';

/** Minimalny interfejs bindingu Workers AI, którego używamy. */
interface AiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface Env {
  AI: AiBinding;
  /** Rate limit per IP (klucz CF-Connecting-IP) i globalny (klucz "global"), wrangler.jsonc. */
  RL_IP: RateLimit;
  RL_GLOBAL: RateLimit;
  MODEL: string;
  MAX_TOKENS: string;
  MAX_TEXT_CHARS: string;
  /** Lista originów rozdzielona przecinkami, np. "https://zlenczyk.github.io". */
  ALLOWED_ORIGINS: string;
}

/** Poniżej timeoutu klienta (45 s), żeby klient dostał czytelny błąd, a nie zerwane połączenie. */
const AI_TIMEOUT_MS = 40_000;

// Liczony raz, przy starcie izolatu.
const MODEL_JSON_SCHEMA = toModelJsonSchema();

const STATUS: Record<ErrorCode, number> = {
  FORBIDDEN_ORIGIN: 403,
  RATE_LIMITED: 429,
  PAYLOAD_TOO_LARGE: 413,
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  DAILY_LIMIT: 429,
  AI_TIMEOUT: 504,
  AI_ERROR: 502,
};

function json(
  body: unknown,
  status: number,
  origin: string | null,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin),
      ...extra,
    },
  });
}

function error(
  code: ErrorCode,
  message: string,
  origin: string | null,
  status = STATUS[code],
  extra: Record<string, string> = {},
): Response {
  return json({ error: { code, message } }, status, origin, extra);
}

/** Najpierw limit per IP; globalny liczy tylko żądania, które go przeszły. */
async function isRateLimited(request: Request, env: Env): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!(await env.RL_IP.limit({ key: ip })).success) return true;
  return !(await env.RL_GLOBAL.limit({ key: 'global' })).success;
}

/** Wyciąga tekst odpowiedzi z obu kształtów zwracanych przez Workers AI. */
function extractContent(result: unknown): string | null {
  if (result === null || typeof result !== 'object') return null;
  const r = result as {
    choices?: { message?: { content?: unknown } }[];
    response?: unknown;
  };
  const content = r.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) return content;
  if (typeof r.response === 'string') return r.response;
  if (r.response !== undefined) return JSON.stringify(r.response);
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = allowedOrigin(request.headers.get('Origin'), env.ALLOWED_ORIGINS);
    const url = new URL(request.url);

    if (url.pathname !== '/analyze') return error('NOT_FOUND', 'Not found', origin);
    if (!origin) return error('FORBIDDEN_ORIGIN', 'Origin not allowed', null);
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (request.method !== 'POST') return error('BAD_REQUEST', 'Method not allowed', origin, 405);

    // Przed odczytem body: odrzucenie jest tanie i nie zależy od treści żądania.
    if (await isRateLimited(request, env)) {
      return error('RATE_LIMITED', 'Too many requests', origin, 429, { 'Retry-After': '60' });
    }

    const contentType = request.headers.get('Content-Type') ?? '';
    if (!contentType.toLowerCase().startsWith('application/json')) {
      return error('BAD_REQUEST', 'Content-Type must be application/json', origin, 415);
    }

    const maxChars = Number(env.MAX_TEXT_CHARS);
    // Polskie znaki to do 2 bajtów w UTF-8, plus narzut JSON.
    const maxBytes = maxChars * 2 + 4096;
    const declared = Number(request.headers.get('Content-Length') ?? '0');
    if (declared > maxBytes) return error('PAYLOAD_TOO_LARGE', 'Request too large', origin);
    const raw = await request.text();
    if (raw.length > maxBytes) return error('PAYLOAD_TOO_LARGE', 'Request too large', origin);

    const parsed = parseBody(raw, maxChars);
    if (!parsed.ok) return error(parsed.code, parsed.message, origin);
    const { text, retryFields } = parsed.body;

    try {
      const result = await withTimeout(
        env.AI.run(env.MODEL, {
          messages: buildMessages(text, retryFields),
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'pdf_insight', schema: MODEL_JSON_SCHEMA, strict: true },
          },
          chat_template_kwargs: { enable_thinking: false },
          temperature: 0.1,
          max_tokens: Number(env.MAX_TOKENS),
        }),
        AI_TIMEOUT_MS,
      );
      const content = extractContent(result);
      if (!content) return error('AI_ERROR', 'Empty model response', origin);
      return json({ content }, 200, origin);
    } catch (e) {
      const code = aiErrorCode(e);
      return error(
        code,
        code === 'DAILY_LIMIT' ? 'Daily AI limit reached' : 'Model call failed',
        origin,
      );
    }
  },
} satisfies ExportedHandler<Env>;
