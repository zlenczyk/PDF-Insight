import { ModelOutputSchema, type ModelOutput } from './schema';

export type ParseResult = { ok: true; data: ModelOutput } | { ok: false; errors: string[] };

/** Zdejmuje ewentualny blok markdown (```json … ```) wokół JSON-a. */
function stripCodeFence(content: string): string {
  const trimmed = content.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ?? trimmed;
}

/**
 * Parsuje treść odpowiedzi modelu i waliduje ją schematem Zod.
 * Zwraca listę czytelnych błędów, które można odesłać modelowi przy ponownej próbie.
 */
export function parseModelResponse(content: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(stripCodeFence(content));
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'unknown error';
    return { ok: false, errors: [`Response is not valid JSON: ${reason}`] };
  }

  const result = ModelOutputSchema.safeParse(json);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((issue) => {
      const path = issue.path.length ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    }),
  };
}
