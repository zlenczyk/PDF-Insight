import {
  buildOverviewText,
  MAX_CHUNKS,
  mergeOutputs,
  SINGLE_CALL_MAX_CHARS,
  splitIntoChunks,
  withPartHeader,
} from './chunking';
import { AppError } from './errors';
import { parseModelResponse } from './parseModelResponse';
import {
  FIELD_PATH,
  MAX_RETRY_FIELDS,
  ResultSchema,
  type AnalysisResult,
  type ModelOutput,
} from './schema';

/** One retry after an invalid AI answer, then an error: more retries would only add waiting time. */
const MAX_ATTEMPTS = 2;

export interface DocumentInput {
  text: string;
  fileName: string;
  pages: number;
  pagesWithoutText: number[];
}

type Progress = { kind: 'retry' } | { kind: 'parts'; total: number } | { kind: 'merge' };

interface AnalyzeDeps {
  request: (text: string, retryFields?: string[]) => Promise<string>;
  onProgress?: (progress: Progress) => void;
}

/**
 * Merges amounts with the same value and currency (e.g. a subtotal equal to the total) and joins
 * their contexts. The prompt asks for this, but the model does not always comply.
 */
export function dedupeAmounts(amounts: ModelOutput['amounts']): ModelOutput['amounts'] {
  const byKey = new Map<string, ModelOutput['amounts'][number]>();
  for (const amount of amounts) {
    const key = `${amount.value}|${amount.currency}`;
    const existing = byKey.get(key);
    if (!existing) byKey.set(key, { ...amount });
    else if (amount.context && !existing.context.includes(amount.context)) {
      existing.context = existing.context
        ? `${existing.context}; ${amount.context}`
        : amount.context;
    }
  }
  return [...byKey.values()];
}

/** The model output failed validation also after the retry. */
export class InvalidAiResponseError extends Error {
  readonly errors: string[];

  constructor(errors: string[]) {
    super('INVALID_AI_RESPONSE');
    this.name = 'InvalidAiResponseError';
    this.errors = errors;
  }
}

/**
 * Only validation errors are retried here. Network and API errors go to the UI, which offers a
 * retry button; retrying them automatically would only use up the rate limit.
 */
async function requestValidated(text: string, deps: AnalyzeDeps): Promise<ModelOutput> {
  let retryFields: string[] | undefined;
  for (let attempt = 1; ; attempt++) {
    const parsed = parseModelResponse(await deps.request(text, retryFields));
    if (parsed.ok) return parsed.data;
    if (attempt === MAX_ATTEMPTS) throw new InvalidAiResponseError(parsed.errors);
    deps.onProgress?.({ kind: 'retry' });
    retryFields = parsed.fields.filter((f) => FIELD_PATH.test(f)).slice(0, MAX_RETRY_FIELDS);
  }
}

/**
 * Parts are analysed in parallel and their lists merged in code; the overall summary comes from
 * one short extra call on the summaries of the parts.
 */
async function analyzeInParts(text: string, deps: AnalyzeDeps): Promise<ModelOutput> {
  const chunks = splitIntoChunks(text);
  if (chunks.length > MAX_CHUNKS) throw new AppError('DOC_TOO_LONG');
  deps.onProgress?.({ kind: 'parts', total: chunks.length });
  const parts = await Promise.all(
    chunks.map((chunk, i) => requestValidated(withPartHeader(chunk, i, chunks.length), deps)),
  );
  deps.onProgress?.({ kind: 'merge' });
  const overview = await requestValidated(buildOverviewText(parts), deps);
  return mergeOutputs(parts, overview);
}

/** fileName, pages and pagesWithoutText are filled in here: the model cannot know them. */
export async function analyzeDocument(
  input: DocumentInput,
  deps: AnalyzeDeps,
): Promise<AnalysisResult> {
  const output =
    input.text.length <= SINGLE_CALL_MAX_CHARS
      ? await requestValidated(input.text, deps)
      : await analyzeInParts(input.text, deps);

  return ResultSchema.parse({
    ...output,
    amounts: dedupeAmounts(output.amounts),
    document: {
      ...output.document,
      fileName: input.fileName,
      pages: input.pages,
      pagesWithoutText: input.pagesWithoutText,
    },
  });
}
