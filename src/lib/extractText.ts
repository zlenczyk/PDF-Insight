import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
// Vite kopiuje plik workera do dist/assets z hashem i zwraca URL z prefiksem `base`
// (/PDF-Insight/assets/...). Ścieżka na sztywno dałaby 404 na GitHub Pages.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/** Strona z mniejszą liczbą znaków (bez białych) traktowana jest jako pozbawiona tekstu. */
const MIN_PAGE_CHARS = 20;

export interface ExtractedText {
  /** Tekst ze znacznikami stron [page N]; strony bez tekstu jako [page N - no text layer]. */
  text: string;
  pages: number;
  pagesWithoutText: number[];
}

export async function extractText(file: File): Promise<ExtractedText> {
  const data = new Uint8Array(await file.arrayBuffer());
  // W pdf.js 6 zasoby zwalnia się przez loading task (PDFDocumentProxy nie ma destroy()).
  const loadingTask = getDocument({ data });
  try {
    const pdf = await loadingTask.promise;
    const parts: string[] = [];
    const pagesWithoutText: number[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
        .join('')
        .trim();
      if (pageText.replace(/\s/g, '').length < MIN_PAGE_CHARS) {
        pagesWithoutText.push(n);
        parts.push(`[page ${n} - no text layer]`);
      } else {
        parts.push(`[page ${n}]\n${pageText}`);
      }
    }
    return { text: parts.join('\n\n'), pages: pdf.numPages, pagesWithoutText };
  } finally {
    await loadingTask.destroy();
  }
}
