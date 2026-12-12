import type { ModelOutput } from './schema';

/**
 * Up to this length the text goes in one call. Measured: 60k characters took 23 s and 190k took
 * 27 s, because the time depends on the output length, not the input. The Worker accepts 200k.
 */
export const SINGLE_CALL_MAX_CHARS = 180_000;
/**
 * Workers AI partly queues parallel calls (four 100k parts finished after 16, 28, 30 and 38 s),
 * so parts are smaller than a single call and capped in number to stay within the 40 s timeout.
 */
export const CHUNK_MAX_CHARS = 100_000;
/** 3 parts + 1 merge call = 4 requests, leaving room for retries within 6 requests per minute. */
export const MAX_CHUNKS = 3;

/** Splits at page markers, so a page is cut only when it is longer than a part. */
export function splitIntoChunks(text: string, maxChars = CHUNK_MAX_CHARS): string[] {
  const pages = text.split(/\n\n(?=\[page \d+)/);
  const chunks: string[] = [];
  let current = '';
  for (const page of pages) {
    // A page longer than a part (rare) is cut into fixed-size pieces.
    const pieces: string[] = [];
    for (let i = 0; i < page.length; i += maxChars) pieces.push(page.slice(i, i + maxChars));
    for (const piece of pieces) {
      if (current && current.length + 2 + piece.length > maxChars) {
        chunks.push(current);
        current = '';
      }
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Tells the model that it sees only a fragment of the document. */
export function withPartHeader(chunk: string, index: number, total: number): string {
  return `[part ${index + 1} of ${total} of a longer document]\n${chunk}`;
}

export function buildOverviewText(parts: ModelOutput[]): string {
  return parts
    .map((part, i) =>
      [
        `[part ${i + 1} of ${parts.length}]`,
        part.document.title ? `Title: ${part.document.title}` : '',
        `Summary: ${part.summary}`,
        'Key points:',
        ...part.keyPoints.map((point) => `- ${point}`),
        `Keywords: ${part.keywords.join(', ')}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const lower = (s: string) => s.trim().toLowerCase();

/**
 * Deterministic merge: summary, key points and keywords come from the merge call, document
 * metadata from the first part that has it. Amounts are deduplicated later (dedupeAmounts) and
 * lists are trimmed by the schema.
 */
export function mergeOutputs(parts: ModelOutput[], overview: ModelOutput): ModelOutput {
  const [first] = parts;
  if (!first) return overview;
  return {
    document: {
      ...first.document,
      title: parts.find((p) => p.document.title)?.document.title ?? null,
      date: parts.find((p) => p.document.date)?.document.date ?? null,
    },
    summary: overview.summary,
    keyPoints: overview.keyPoints,
    keywords: overview.keywords,
    entities: {
      organizations: uniqueBy(
        parts.flatMap((p) => p.entities.organizations),
        lower,
      ),
      people: uniqueBy(
        parts.flatMap((p) => p.entities.people),
        lower,
      ),
    },
    amounts: parts.flatMap((p) => p.amounts),
    dates: uniqueBy(
      parts.flatMap((p) => p.dates),
      (d) => d.date,
    ),
    warnings: uniqueBy(
      parts.flatMap((p) => p.warnings),
      lower,
    ),
  };
}
