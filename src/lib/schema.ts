import { z } from 'zod';
import { countSentences } from './sentences';

const isoDate = z.iso.date();

export const DOCUMENT_TYPES = ['faktura', 'umowa', 'oferta', 'raport', 'inne'] as const;

/**
 * Lenient summary length check: the brief asks for 3–5 sentences, which the prompt enforces.
 * Sentence counting is approximate, so only clear outliers are rejected to avoid needless retries.
 */
const SUMMARY_MIN_SENTENCES = 2;
const SUMMARY_MAX_SENTENCES = 7;

/**
 * Upper list limits. Response time depends mostly on the number of generated tokens, and
 * schema-constrained decoding (maxItems) enforces the limits during generation. The brief sets no
 * limits; they are a design decision for the 30 s target (see README).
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
 * Trims a list to its limit before validation, so extra items never reject an answer. The JSON
 * Schema for the model keeps maxItems (it is generated from the output side of the pipe).
 */
function limitedArray<T extends z.ZodType>(item: T, max: number, min = 0) {
  const array = z.array(item).max(max);
  return z.preprocess(
    (value) => (Array.isArray(value) ? value.slice(0, max) : value),
    min > 0 ? array.min(min) : array,
  );
}

/**
 * The part of the result produced by the model. fileName, pages and pagesWithoutText are added by
 * the client, since the model cannot know them.
 */
export const ModelOutputSchema = z.object({
  document: z.object({
    language: z.string().regex(/^[a-z]{2}$/, 'ISO 639-1 language code (e.g. "pl")'),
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
    }, 'The summary must have 3–5 sentences'),
  keyPoints: limitedArray(z.string().min(1), LIMITS.keyPoints, 3),
  entities: z.object({
    organizations: limitedArray(z.string().min(1), LIMITS.organizations),
    people: limitedArray(z.string().min(1), LIMITS.people),
  }),
  amounts: limitedArray(
    z.object({
      value: z.number(),
      currency: z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 currency code (e.g. "PLN")'),
      context: z.string(),
    }),
    LIMITS.amounts,
  ),
  dates: limitedArray(z.object({ date: isoDate, context: z.string() }), LIMITS.dates),
  keywords: limitedArray(z.string().min(1), LIMITS.keywords),
  /** Extra field: fragments of the document that look like instructions for an AI. */
  warnings: limitedArray(z.string().min(1), LIMITS.warnings),
});

/** The full result: the schema from the brief plus the extra fields. */
export const ResultSchema = ModelOutputSchema.extend({
  document: ModelOutputSchema.shape.document.extend({
    fileName: z.string().min(1),
    pages: z.number().int().positive(),
    /** Extra field: pages without a text layer, which were not analysed. */
    pagesWithoutText: z.array(z.number().int().positive()),
  }),
});

/** Validated on read, because data in localStorage can be edited. */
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
 * xgrammar (schema-constrained decoding in Workers AI) rejects a node that has both "format" and
 * "pattern". "pattern" stays; Zod does the full validation.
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

/** JSON Schema passed to the model in response_format. */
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
