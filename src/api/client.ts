const API_URL: string = import.meta.env.VITE_API_URL ?? '';

/** Limit po stronie klienta; Worker ma własny timeout wywołania modelu. */
const REQUEST_TIMEOUT_MS = 45_000;

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Wysyła tekst dokumentu do Workera i zwraca surową treść odpowiedzi modelu.
 * `retryErrors` to błędy walidacji poprzedniej odpowiedzi (ponowna próba).
 */
export async function requestAnalysis(text: string, retryErrors?: string[]): Promise<string> {
  if (!API_URL) throw new ApiError('CONFIG', 0);

  let response: Response;
  try {
    response = await fetch(`${API_URL.replace(/\/$/, '')}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(retryErrors?.length ? { text, retryErrors } : { text }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    throw new ApiError(
      e instanceof DOMException && e.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK',
      0,
    );
  }

  const body = (await response.json().catch(() => null)) as {
    content?: unknown;
    error?: { code?: unknown };
  } | null;

  if (!response.ok) {
    const code = typeof body?.error?.code === 'string' ? body.error.code : 'HTTP_ERROR';
    throw new ApiError(code, response.status);
  }
  if (typeof body?.content !== 'string') throw new ApiError('BAD_RESPONSE', response.status);
  return body.content;
}
