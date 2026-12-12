import { ModelOutputSchema, type ModelOutput } from './schema';

export type ParseResult =
  | { ok: true; data: ModelOutput }
  | {
      ok: false;
      /** Czytelne błędy („ścieżka: komunikat”), do diagnostyki. */
      errors: string[];
      /** Unikalne ścieżki błędnych pól, odsyłane Workerowi przy ponownej próbie. */
      fields: string[];
    };

/** Zdejmuje ewentualny blok markdown (```json … ```) wokół JSON-a. */
function stripCodeFence(content: string): string {
  const trimmed = content.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ?? trimmed;
}

/** Parsuje treść odpowiedzi modelu i waliduje ją schematem Zod. */
export function parseModelResponse(content: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(stripCodeFence(content));
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'unknown error';
    return { ok: false, errors: [`Response is not valid JSON: ${reason}`], fields: ['(root)'] };
  }

  const result = ModelOutputSchema.safeParse(json);
  if (result.success) return { ok: true, data: result.data };
  const issues = result.error.issues.map((issue) => ({
    path: issue.path.length ? issue.path.join('.') : '(root)',
    message: issue.message,
  }));
  return {
    ok: false,
    errors: issues.map(({ path, message }) => `${path}: ${message}`),
    fields: [...new Set(issues.map(({ path }) => path))],
  };
}
