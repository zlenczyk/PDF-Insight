// Vite kopiuje plik workera do dist/assets z hashem i zwraca URL z prefiksem `base`
// (/PDF-Insight/assets/...). Ścieżka na sztywno dałaby 404 na GitHub Pages.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { AppError } from './errors';

/**
 * Otwiera PDF przez pdf.js i przekazuje dokument do `read`. pdf.js (ok. 400 kB) ładowany
 * dopiero przy pierwszym pliku. Błędy pdf.js zamieniane są na kody z komunikatami po polsku.
 */
export async function withPdf<T>(file: File, read: (pdf: PDFDocumentProxy) => Promise<T>) {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  // W pdf.js 6 zasoby zwalnia się przez loading task (PDFDocumentProxy nie ma destroy()).
  const loadingTask = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    return await read(await loadingTask.promise);
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') throw new AppError('PDF_PASSWORD');
    if (e instanceof Error && /PDFException$|^FormatError$/.test(e.name)) {
      throw new AppError('PDF_INVALID');
    }
    throw e;
  } finally {
    await loadingTask.destroy();
  }
}

/** Tekst każdej strony z warstwy tekstowej PDF-a (pusty dla skanów). */
export function extractPageTexts(file: File): Promise<string[]> {
  return withPdf(file, async (pdf) => {
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      pages.push(
        content.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
          .join(''),
      );
    }
    return pages;
  });
}
