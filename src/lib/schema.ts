import { z } from 'zod';

/** Pełna data kalendarzowa YYYY-MM-DD (ISO 8601). */
const isoDate = z.iso.date();

export const DOCUMENT_TYPES = ['faktura', 'umowa', 'oferta', 'raport', 'inne'] as const;

/**
 * Część wyniku, którą zwraca model. Pola fileName i pages uzupełnia klient,
 * bo model ich nie zna (zasada briefu: „model nie zgaduje”).
 */
export const ModelOutputSchema = z.object({
  document: z.object({
    language: z.string().regex(/^[a-z]{2}$/, 'Kod języka ISO 639-1 (np. "pl")'),
    type: z.enum(DOCUMENT_TYPES),
    title: z.string().nullable(),
    date: isoDate.nullable(),
  }),
  summary: z.string().min(1),
  keyPoints: z.array(z.string()).min(3).max(7),
  entities: z.object({
    organizations: z.array(z.string()),
    people: z.array(z.string()),
  }),
  amounts: z.array(
    z.object({
      value: z.number(),
      currency: z.string().regex(/^[A-Z]{3}$/, 'Kod waluty ISO 4217 (np. "PLN")'),
      context: z.string(),
    }),
  ),
  dates: z.array(z.object({ date: isoDate, context: z.string() })),
  keywords: z.array(z.string()),
});

/** Pełny wynik analizy (schemat z sekcji 04 briefu). */
export const ResultSchema = ModelOutputSchema.extend({
  document: ModelOutputSchema.shape.document.extend({
    fileName: z.string().min(1),
    pages: z.number().int().positive(),
  }),
});

export type ModelOutput = z.infer<typeof ModelOutputSchema>;
export type AnalysisResult = z.infer<typeof ResultSchema>;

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
