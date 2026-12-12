/** Strona z mniejszą liczbą znaków (bez białych) traktowana jest jako pozbawiona tekstu. */
export const MIN_PAGE_CHARS = 20;
/** Ile linii z góry i z dołu strony sprawdzamy jako możliwy nagłówek/stopkę. */
const EDGE_LINES = 2;
/** Usuwamy tylko przy co najmniej tylu stronach z tekstem (na krótkich nie ma czego wykrywać). */
const MIN_PAGES_FOR_STRIP = 3;

export function hasText(pageText: string): boolean {
  return pageText.replace(/\s/g, '').length >= MIN_PAGE_CHARS;
}

/** Normalizacja do porównań: numery stron i daty różnią się między stronami. */
function normalize(line: string): string {
  return line.trim().replace(/\d+/g, '#').replace(/\s+/g, ' ').toLowerCase();
}

function edgeIndexes(lines: string[]): number[] {
  const nonEmpty = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  return [...new Set([...nonEmpty.slice(0, EDGE_LINES), ...nonEmpty.slice(-EDGE_LINES)])];
}

/**
 * Usuwa powtarzane nagłówki i stopki (np. „Strona 3 z 12”): linie z górnych i dolnych
 * 2 wierszy, które po normalizacji cyfr występują na co najmniej połowie stron z tekstem.
 * Pierwsze wystąpienie zostaje, bo nagłówek bywa jedynym miejscem z tytułem lub datą.
 */
export function stripRepeatedLines(pages: string[]): string[] {
  const textPages = pages.filter(hasText);
  if (textPages.length < MIN_PAGES_FOR_STRIP) return pages;

  const counts = new Map<string, number>();
  for (const page of textPages) {
    const lines = page.split('\n');
    for (const key of new Set(edgeIndexes(lines).map((i) => normalize(lines[i] ?? '')))) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const threshold = Math.max(2, Math.ceil(textPages.length / 2));
  const repeated = new Set([...counts].filter(([, n]) => n >= threshold).map(([key]) => key));
  if (!repeated.size) return pages;

  const seen = new Set<string>();
  return pages.map((page) => {
    if (!hasText(page)) return page;
    const lines = page.split('\n');
    const drop = new Set<number>();
    for (const i of edgeIndexes(lines)) {
      const key = normalize(lines[i] ?? '');
      if (!repeated.has(key)) continue;
      if (seen.has(key)) drop.add(i);
      else seen.add(key);
    }
    return lines.filter((_, i) => !drop.has(i)).join('\n');
  });
}

export interface DocumentText {
  /** Tekst ze znacznikami stron [page N]; strony bez tekstu jako [page N - no text layer]. */
  text: string;
  pages: number;
  pagesWithoutText: number[];
}

/** Składa tekst dokumentu z tekstów kolejnych stron; strony z OCR dostają osobny znacznik. */
export function toDocumentText(pages: string[], ocrPages: number[] = []): DocumentText {
  const cleaned = stripRepeatedLines(pages.map((p) => p.trim()));
  const pagesWithoutText: number[] = [];
  const parts = cleaned.map((page, i) => {
    const n = i + 1;
    if (hasText(page)) return `[page ${n}${ocrPages.includes(n) ? ' - OCR' : ''}]\n${page.trim()}`;
    pagesWithoutText.push(n);
    return `[page ${n} - no text layer]`;
  });
  return { text: parts.join('\n\n'), pages: pages.length, pagesWithoutText };
}
