/** A page with fewer non-whitespace characters is treated as having no text layer. */
export const MIN_PAGE_CHARS = 20;
/** Lines at the top and bottom of a page checked as a possible header or footer. */
const EDGE_LINES = 2;
/** Shorter documents have too few pages to tell repeated headers from content. */
const MIN_PAGES_FOR_STRIP = 3;

export function hasText(pageText: string): boolean {
  return pageText.replace(/\s/g, '').length >= MIN_PAGE_CHARS;
}

/** Page numbers and dates differ between pages, so digits are normalized. */
function normalize(line: string): string {
  return line.trim().replace(/\d+/g, '#').replace(/\s+/g, ' ').toLowerCase();
}

function edgeIndexes(lines: string[]): number[] {
  const nonEmpty = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  return [...new Set([...nonEmpty.slice(0, EDGE_LINES), ...nonEmpty.slice(-EDGE_LINES)])];
}

/**
 * Removes repeated headers and footers (e.g. "Strona 3 z 12"): edge lines that, with digits
 * normalized, appear on at least half of the pages with text. The first occurrence stays, because
 * a header is sometimes the only place with the title or date.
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
  /** Page markers: [page N], [page N - OCR] or [page N - no text layer]. */
  text: string;
  pages: number;
  pagesWithoutText: number[];
}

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
