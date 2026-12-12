import { parseModelResponse } from './parseModelResponse';
import { ResultSchema, type AnalysisResult, type ModelOutput } from './schema';

/** Brief: „Błędna odpowiedź AI: 1 ponowna próba, potem komunikat błędu”. */
const MAX_ATTEMPTS = 2;
const MAX_RETRY_ERRORS = 20;
const MAX_RETRY_ERROR_LENGTH = 200;

export interface DocumentInput {
  text: string;
  fileName: string;
  pages: number;
  pagesWithoutText: number[];
}

export interface AnalyzeDeps {
  /** Wysyła tekst (i ewentualnie błędy walidacji poprzedniej próby), zwraca treść od modelu. */
  request: (text: string, retryErrors?: string[]) => Promise<string>;
  /** Wywoływane przed każdą próbą (1, 2) — do komunikatu postępu. */
  onAttempt?: (attempt: number) => void;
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
 * Wywołuje analizę, waliduje odpowiedź schematem i przy błędzie raz ponawia,
 * dołączając listę błędów Zod. Pola, które zna tylko klient, uzupełnia sam.
 */
export async function analyzeDocument(
  input: DocumentInput,
  deps: AnalyzeDeps,
): Promise<AnalysisResult> {
  let retryErrors: string[] | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    deps.onAttempt?.(attempt);
    const content = await deps.request(input.text, retryErrors);
    const parsed = parseModelResponse(content);

    if (parsed.ok) {
      // Walidacja pełnego wyniku przed wyświetleniem (F-04).
      return ResultSchema.parse({
        ...parsed.data,
        amounts: dedupeAmounts(parsed.data.amounts),
        document: {
          ...parsed.data.document,
          fileName: input.fileName,
          pages: input.pages,
          pagesWithoutText: input.pagesWithoutText,
        },
      });
    }

    if (attempt === MAX_ATTEMPTS) throw new InvalidAiResponseError(parsed.errors);
    retryErrors = parsed.errors
      .slice(0, MAX_RETRY_ERRORS)
      .map((e) => e.slice(0, MAX_RETRY_ERROR_LENGTH));
  }

  // Nieosiągalne: pętla zawsze zwraca wynik albo rzuca błąd.
  throw new InvalidAiResponseError([]);
}
