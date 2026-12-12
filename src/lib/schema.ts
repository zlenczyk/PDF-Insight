import { z } from 'zod';
import { countSentences } from './sentences';

/** Pełna data kalendarzowa YYYY-MM-DD (ISO 8601). */
const isoDate = z.iso.date();

export const DOCUMENT_TYPES = ['faktura', 'umowa', 'oferta', 'raport', 'inne'] as const;

/**
 * Łagodna kontrola długości podsumowania: brief wymaga 3–5 zdań, co egzekwuje prompt.
 * Zod odrzuca tylko wyraźne odstępstwa, bo liczenie zdań jest przybliżone,
 * a zbyt ostra reguła wywoływałaby niepotrzebne ponowne próby.
 */
const SUMMARY_MIN_SENTENCES = 2;
const SUMMARY_MAX_SENTENCES = 7;

/**
 * Górne limity list. Czas odpowiedzi zależy głównie od liczby generowanych tokenów,
 * a dekodowanie ograniczone schematem (maxItems) pilnuje limitów już w trakcie generowania.
 * Brief nie ogranicza list; limity są decyzją projektową dla wymogu < 30 s (opis w README).
 */
export const LIMITS = {
  keyPoints: 7,
  amounts: 15,
  dates: 12,
  people: 20,
  organizations: 15,
  keywords: 10,
  warnings: 5,
} as const;

/**
 * Lista przycinana do limitu przed walidacją: nadmiarowe pozycje nie powodują odrzucenia
 * odpowiedzi ani ponownej próby. W JSON Schema dla modelu zostaje maxItems (schemat wyjściowy potoku).
 */
function limitedArray<T extends z.ZodType>(item: T, max: number, min = 0) {
  const array = z.array(item).max(max);
  return z.preprocess(
    (value) => (Array.isArray(value) ? value.slice(0, max) : value),
    min > 0 ? array.min(min) : array,
  );
}

/**
 * Część wyniku, którą zwraca model. Pola fileName, pages i pagesWithoutText uzupełnia
 * klient, bo model ich nie zna (zasada briefu: „model nie zgaduje”).
 */
export const ModelOutputSchema = z.object({
  document: z.object({
    language: z.string().regex(/^[a-z]{2}$/, 'Kod języka ISO 639-1 (np. "pl")'),
    type: z.enum(DOCUMENT_TYPES),
    title: z.string().min(1).nullable(),
    date: isoDate.nullable(),
  }),
  summary: z
    .string()
    .min(1)
    .refine((s) => {
      const n = countSentences(s);
      return n >= SUMMARY_MIN_SENTENCES && n <= SUMMARY_MAX_SENTENCES;
    }, 'Podsumowanie musi mieć 3–5 zdań'),
  keyPoints: limitedArray(z.string().min(1), LIMITS.keyPoints, 3),
  entities: z.object({
    organizations: limitedArray(z.string().min(1), LIMITS.organizations),
    people: limitedArray(z.string().min(1), LIMITS.people),
  }),
  amounts: limitedArray(
    z.object({
      value: z.number(),
      currency: z.string().regex(/^[A-Z]{3}$/, 'Kod waluty ISO 4217 (np. "PLN")'),
      context: z.string(),
    }),
    LIMITS.amounts,
  ),
  dates: limitedArray(z.object({ date: isoDate, context: z.string() }), LIMITS.dates),
  keywords: limitedArray(z.string().min(1), LIMITS.keywords),
  /** Pole dodatkowe: fragmenty dokumentu wyglądające na instrukcje dla AI (prompt injection). */
  warnings: limitedArray(z.string().min(1), LIMITS.warnings),
});

/** Pełny wynik analizy (schemat z sekcji 04 briefu + pola dodatkowe). */
export const ResultSchema = ModelOutputSchema.extend({
  document: ModelOutputSchema.shape.document.extend({
    fileName: z.string().min(1),
    pages: z.number().int().positive(),
    /** Pole dodatkowe: numery stron bez warstwy tekstowej (nieprzeanalizowane). */
    pagesWithoutText: z.array(z.number().int().positive()),
  }),
});

/** Wpis historii w localStorage; przy odczycie walidowany, bo dane mogły zostać zmienione. */
export const HistoryEntrySchema = z.object({
  id: z.string().min(1),
  savedAt: z.iso.datetime(),
  result: ResultSchema,
});

export type ModelOutput = z.infer<typeof ModelOutputSchema>;
export type AnalysisResult = z.infer<typeof ResultSchema>;
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

type JsonNode = { [key: string]: unknown } | unknown[];

/**
 * xgrammar (dekodowanie ograniczone schematem w Workers AI) odrzuca węzeł, który ma
 * jednocześnie "format" i "pattern". Zostawiamy "pattern"; pełną walidację robi Zod.
 */
function stripFormatNextToPattern(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(stripFormatNextToPattern);
  } else if (node !== null && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if ('pattern' in obj && 'format' in obj) delete obj.format;
    Object.values(obj).forEach(stripFormatNextToPattern);
  }
}

/** JSON Schema przekazywany modelowi w response_format. */
export function toModelJsonSchema(): JsonNode {
  const schema = z.toJSONSchema(ModelOutputSchema) as Record<string, unknown>;
  delete schema.$schema;
  stripFormatNextToPattern(schema);
  return schema;
}

/**
 * Path of a field that failed validation, e.g. "dates.3.date" or "(root)". On retry the browser
 * sends only such paths and the Worker writes the message for the model, so no free text from
 * outside the document reaches the prompt. Only paths that exist in ModelOutputSchema are allowed.
 */
export const FIELD_PATH =
  /^(?:\(root\)|document(?:\.(?:language|type|title|date))?|summary|(?:keyPoints|keywords|warnings)(?:\.\d{1,2})?|entities(?:\.(?:organizations|people)(?:\.\d{1,2})?)?|amounts(?:\.\d{1,2}(?:\.(?:value|currency|context))?)?|dates(?:\.\d{1,2}(?:\.(?:date|context))?)?)$/;
export const MAX_RETRY_FIELDS = 20;

/** Body of POST /analyze. The text length limit is checked by the Worker (it is configurable). */
export const AnalyzeRequestSchema = z.strictObject({
  text: z.string().refine((text) => text.trim().length > 0, 'Field "text" is required'),
  retryFields: z.array(z.string().max(60).regex(FIELD_PATH)).max(MAX_RETRY_FIELDS).optional(),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
