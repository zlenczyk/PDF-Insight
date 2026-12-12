import type { ModelOutput } from './schema';

/**
 * Do tej długości tekst idzie w jednym wywołaniu. Pomiar: 60 tys. znaków = 23 s,
 * 190 tys. = 27 s (czas zależy od długości odpowiedzi, nie wejścia). Worker przyjmuje do 200 tys.
 */
export const SINGLE_CALL_MAX_CHARS = 180_000;
/**
 * Rozmiar części długiego dokumentu. Równoległe wywołania Workers AI są częściowo kolejkowane
 * (pomiar: 4 części po 100 tys. znaków kończyły się po 16, 28, 30 i 38 s), więc części są
 * mniejsze niż pojedyncze wywołanie, a ich liczba ograniczona, żeby zmieścić się w timeoucie 40 s.
 */
export const CHUNK_MAX_CHARS = 100_000;
/** 3 części + 1 scalenie = 4 żądania; limit 6/min z jednego IP zostawia miejsce na ponowne próby. */
export const MAX_CHUNKS = 3;

/** Dzieli tekst ze znacznikami [page N] na części po granicach stron. */
export function splitIntoChunks(text: string, maxChars = CHUNK_MAX_CHARS): string[] {
  const pages = text.split(/\n\n(?=\[page \d+)/);
  const chunks: string[] = [];
  let current = '';
  for (const page of pages) {
    // Pojedyncza strona dłuższa niż limit (rzadkie): dzielona na sztywno.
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

/** Nagłówek części, żeby model wiedział, że widzi fragment dokumentu. */
export function withPartHeader(chunk: string, index: number, total: number): string {
  return `[part ${index + 1} of ${total} of a longer document]\n${chunk}`;
}

/** Tekst do wywołania scalającego: streszczenia i punkty z kolejnych części. */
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
 * Scala wyniki części w kodzie (deterministycznie). Podsumowanie, punkty i słowa kluczowe
 * pochodzą z wywołania scalającego, metadane dokumentu z pierwszej części, która je ma.
 * Kwoty łączy później dedupeAmounts, a nadmiar list przycina schemat.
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
