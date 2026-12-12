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

/** Brief: „Błędna odpowiedź AI: 1 ponowna próba, potem komunikat błędu”. */
const MAX_ATTEMPTS = 2;

export interface DocumentInput {
  text: string;
  fileName: string;
  pages: number;
  pagesWithoutText: number[];
}

export type Progress = { kind: 'retry' } | { kind: 'parts'; total: number } | { kind: 'merge' };

export interface AnalyzeDeps {
  /** Wysyła tekst (i ewentualnie ścieżki błędnych pól z poprzedniej próby), zwraca treść od modelu. */
  request: (text: string, retryFields?: string[]) => Promise<string>;
  /** Zmiana etapu (ponowna próba, analiza w częściach, scalanie), do komunikatu postępu. */
  onProgress?: (progress: Progress) => void;
}

/**
 * Łączy kwoty o tej samej wartości i walucie (np. „Subtotal” i „Total” = 7 000 EUR) w jedną
 * pozycję z połączonymi kontekstami. Model nie zawsze stosuje się do tej reguły z promptu.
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

/** Odpowiedź modelu nie przeszła walidacji także po ponownej próbie. */
export class InvalidAiResponseError extends Error {
  readonly errors: string[];

  constructor(errors: string[]) {
    super('INVALID_AI_RESPONSE');
    this.name = 'InvalidAiResponseError';
    this.errors = errors;
  }
}

/**
 * Jedno zapytanie do modelu z walidacją schematem. Przy błędzie walidacji raz ponawia,
 * odsyłając ścieżki błędnych pól. Błędy sieci/API nie są ponawiane (przycisk w UI).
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
 * Długi dokument: części po granicach stron analizowane równolegle, wyniki scalane w kodzie,
 * a podsumowanie całości z krótkiego wywołania na streszczeniach części.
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

/** Analiza dokumentu z walidacją wyniku; pola znane tylko klientowi uzupełnia sam. */
export async function analyzeDocument(
  input: DocumentInput,
  deps: AnalyzeDeps,
): Promise<AnalysisResult> {
  const output =
    input.text.length <= SINGLE_CALL_MAX_CHARS
      ? await requestValidated(input.text, deps)
      : await analyzeInParts(input.text, deps);

  // Walidacja pełnego wyniku przed wyświetleniem (F-04).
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
