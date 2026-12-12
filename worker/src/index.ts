import { toModelJsonSchema } from '../../src/lib/schema';
import type { UsageBudget } from './budget';
import {
  aiErrorCode,
  allowedOrigin,
  clientKey,
  corsHeaders,
  estimateCost,
  isJsonContentType,
  parseBody,
  readBody,
  withTimeout,
  type ErrorCode,
} from './http';
import { buildMessages } from './prompt';

export { UsageBudget } from './budget';

interface AiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface Env {
  AI: AiBinding;
  RL_IP: RateLimit;
  RL_GLOBAL: RateLimit;
  BUDGET: DurableObjectNamespace<UsageBudget>;
  MODEL: string;
  MAX_TOKENS: string;
  MAX_TEXT_CHARS: string;
  /** Estimated neurons per client per day (see estimateCost). */
  DAILY_CLIENT_BUDGET: string;
  /** Comma-separated list, e.g. "https://zlenczyk.github.io". */
  ALLOWED_ORIGINS: string;
}

/** Below the client timeout (45 s), so the client gets a clear error instead of a dropped connection. */
const AI_TIMEOUT_MS = 40_000;

// Computed once per isolate.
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

/** Per-client limit first, so that blocked clients do not use up the global limit. */
async function isRateLimited(client: string, env: Env): Promise<boolean> {
  if (!(await env.RL_IP.limit({ key: client })).success) return true;
  return !(await env.RL_GLOBAL.limit({ key: 'global' })).success;
}

/** Workers AI returns either an OpenAI-style `choices` array or a `response` field. */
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

    const client = clientKey(request.headers.get('CF-Connecting-IP'));
    // Before reading the body: rejecting is cheap and does not depend on the request content.
    if (await isRateLimited(client, env)) {
      return error('RATE_LIMITED', 'Too many requests', origin, 429, { 'Retry-After': '60' });
    }

    if (!isJsonContentType(request.headers.get('Content-Type'))) {
      return error('BAD_REQUEST', 'Content-Type must be application/json', origin, 415);
    }

    const maxChars = Number(env.MAX_TEXT_CHARS);
    // UTF-8 uses up to 4 bytes per character, plus JSON overhead.
    const maxBytes = maxChars * 4 + 4096;
    const declared = Number(request.headers.get('Content-Length') ?? '0');
    if (declared > maxBytes) return error('PAYLOAD_TOO_LARGE', 'Request too large', origin);
    const raw = await readBody(request, maxBytes);
    if (raw === null) return error('PAYLOAD_TOO_LARGE', 'Request too large', origin);

    const parsed = parseBody(raw, maxChars);
    if (!parsed.ok) return error(parsed.code, parsed.message, origin);
    const { text, retryFields } = parsed.body;

    try {
      const budget = env.BUDGET.get(env.BUDGET.idFromName('daily'));
      const cost = estimateCost(text.length, Number(env.MAX_TOKENS));
      if (!(await budget.reserve(client, cost, Number(env.DAILY_CLIENT_BUDGET)))) {
        return error('DAILY_LIMIT', 'Daily limit reached', origin);
      }
    } catch {
      // Fail closed: without the budget check one client could use up the daily allocation.
      return error('AI_ERROR', 'Service unavailable', origin, 503);
    }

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
