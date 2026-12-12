import { ModelOutputSchema, type ModelOutput } from './schema';

export type ParseResult =
  | { ok: true; data: ModelOutput }
  | {
      ok: false;
      /** "path: message", for diagnostics. */
      errors: string[];
      /** Unique invalid paths, sent to the Worker on retry. */
      fields: string[];
    };

/** Models sometimes wrap JSON in a markdown code block despite the instructions. */
function stripCodeFence(content: string): string {
  const trimmed = content.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] ?? trimmed;
}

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
