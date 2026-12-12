// Vite kopiuje plik workera do dist/assets z hashem i zwraca URL z prefiksem `base`
// (/PDF-Insight/assets/...). Ścieżka na sztywno dałaby 404 na GitHub Pages.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AppError } from './errors';
import { toDocumentText, type DocumentText } from './pages';

/** Odczytuje tekst każdej strony PDF-a w przeglądarce (pdf.js) i składa go ze znacznikami stron. */
export async function extractText(file: File): Promise<DocumentText> {
  // pdf.js (ok. 400 kB) ładowany dopiero przy pierwszym pliku, nie przy otwarciu strony.
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

  const data = new Uint8Array(await file.arrayBuffer());
  // W pdf.js 6 zasoby zwalnia się przez loading task (PDFDocumentProxy nie ma destroy()).
  const loadingTask = getDocument({ data });
  try {
    const pdf = await loadingTask.promise;
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
          .join(''),
      );
    }
    return toDocumentText(pages);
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
