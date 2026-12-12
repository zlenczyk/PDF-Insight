import { toModelJsonSchema } from '../../src/lib/schema';
import { buildMessages } from './prompt';

/** Minimalny interfejs bindingu Workers AI, którego używamy. */
interface AiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface Env {
  AI: AiBinding;
  MODEL: string;
  MAX_TOKENS: string;
  MAX_TEXT_CHARS: string;
  /** Lista originów rozdzielona przecinkami, np. "https://zlenczyk.github.io". */
  ALLOWED_ORIGINS: string;
}

type ErrorCode =
  'FORBIDDEN_ORIGIN' | 'PAYLOAD_TOO_LARGE' | 'BAD_REQUEST' | 'NOT_FOUND' | 'AI_ERROR';

// Liczony raz, przy starcie izolatu.
const MODEL_JSON_SCHEMA = toModelJsonSchema();

function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  return allowed.includes(origin) ? origin : null;
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: 'Origin' };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) },
  });
}

function error(code: ErrorCode, message: string, status: number, origin: string | null): Response {
  return json({ error: { code, message } }, status, origin);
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
    const origin = allowedOrigin(request, env);
    const url = new URL(request.url);

    if (url.pathname !== '/analyze') return error('NOT_FOUND', 'Not found', 404, origin);
    if (!origin) return error('FORBIDDEN_ORIGIN', 'Origin not allowed', 403, null);
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (request.method !== 'POST') return error('BAD_REQUEST', 'Method not allowed', 405, origin);

    const maxChars = Number(env.MAX_TEXT_CHARS);
    // Polskie znaki to do 2 bajtów w UTF-8, plus narzut JSON.
    const maxBytes = maxChars * 2 + 4096;
    const declared = Number(request.headers.get('Content-Length') ?? '0');
    if (declared > maxBytes) return error('PAYLOAD_TOO_LARGE', 'Request too large', 413, origin);

    const raw = await request.text();
    if (raw.length > maxBytes) return error('PAYLOAD_TOO_LARGE', 'Request too large', 413, origin);

    let body: { text?: unknown; retryErrors?: unknown };
    try {
      body = JSON.parse(raw) as typeof body;
    } catch {
      return error('BAD_REQUEST', 'Invalid JSON', 400, origin);
    }
    const { text } = body;
    if (typeof text !== 'string' || !text.trim()) {
      return error('BAD_REQUEST', 'Field "text" is required', 400, origin);
    }
    if (text.length > maxChars) return error('PAYLOAD_TOO_LARGE', 'Text too long', 413, origin);
    // Błędy walidacji poprzedniej odpowiedzi (ponowna próba): przycięte, żeby nie rozdmuchać promptu.
    const retryErrors = Array.isArray(body.retryErrors)
      ? body.retryErrors
          .filter((e): e is string => typeof e === 'string')
          .slice(0, 20)
          .map((e) => e.slice(0, 200))
      : [];

    try {
      const result = await env.AI.run(env.MODEL, {
        messages: buildMessages(text, retryErrors),
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'pdf_insight', schema: MODEL_JSON_SCHEMA, strict: true },
        },
        chat_template_kwargs: { enable_thinking: false },
        temperature: 0.1,
        max_tokens: Number(env.MAX_TOKENS),
      });
      const content = extractContent(result);
      if (!content) return error('AI_ERROR', 'Empty model response', 502, origin);
      return json({ content }, 200, origin);
    } catch {
      return error('AI_ERROR', 'Model call failed', 502, origin);
    }
  },
} satisfies ExportedHandler<Env>;
