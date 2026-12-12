import { withPdf } from './pdf';

/** Skala renderowania strony (ok. 150 DPI dla A4): kompromis między jakością OCR a czasem. */
const OCR_SCALE = 2;
/** OCR w przeglądarce trwa kilka sekund na stronę, więc rozpoznajemy maks. tyle stron. */
export const MAX_OCR_PAGES = 10;
const OCR_LANGUAGES = ['pol', 'eng'];

/**
 * Rozpoznaje tekst wskazanych stron (OCR). tesseract.js ładowany dynamicznie, dopiero przy
 * pierwszym użyciu; silnik WASM i dane języków pobiera z CDN jsDelivr w wersji zgodnej z pakietem.
 */
export async function recognizePages(
  file: File,
  pageNumbers: number[],
  onPage?: (done: number, total: number) => void,
): Promise<Map<number, string>> {
  const pages = pageNumbers.slice(0, MAX_OCR_PAGES);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(OCR_LANGUAGES);
  try {
    return await withPdf(file, async (pdf) => {
      const texts = new Map<number, string>();
      for (const [i, n] of pages.entries()) {
        onPage?.(i + 1, pages.length);
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: OCR_SCALE });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        const { data } = await worker.recognize(canvas);
        texts.set(n, data.text);
      }
      return texts;
    });
  } finally {
    await worker.terminate();
  }
}
