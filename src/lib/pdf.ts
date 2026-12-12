// Vite copies the worker to dist/assets with a hash and returns a URL with the `base` prefix
// (/PDF-Insight/assets/...); a hard-coded path would 404 on GitHub Pages.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { AppError } from './errors';

/**
 * pdf.js (about 400 kB) is loaded with the first file only. Its errors are mapped to codes that
 * have Polish messages.
 */
export async function withPdf<T>(file: File, read: (pdf: PDFDocumentProxy) => Promise<T>) {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  // In pdf.js 6 resources are released through the loading task (PDFDocumentProxy has no destroy()).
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

/** Empty strings for scanned pages. */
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
