import { withPdf } from './pdf';

/** About 150 DPI for A4: a trade-off between OCR quality and time. */
const OCR_SCALE = 2;
/** OCR in the browser takes seconds per page, so the number of pages is capped. */
export const MAX_OCR_PAGES = 10;
const OCR_LANGUAGES = ['pol', 'eng'];

/**
 * tesseract.js is loaded only when OCR is needed. Absolute URLs and workerBlobURL: false keep the
 * worker a plain same-origin script, so the CSP needs neither a CDN nor blob: for scripts.
 */
export async function recognizePages(
  file: File,
  pageNumbers: number[],
  onPage?: (done: number, total: number) => void,
): Promise<Map<number, string>> {
  const pages = pageNumbers.slice(0, MAX_OCR_PAGES);
  const { createWorker } = await import('tesseract.js');
  // Engine and language data come from this origin (see scripts/copy-ocr-assets.mjs).
  const OCR_BASE = new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href;
  const worker = await createWorker(OCR_LANGUAGES, undefined, {
    workerPath: `${OCR_BASE}worker.min.js`,
    corePath: `${OCR_BASE}core`,
    langPath: `${OCR_BASE}lang`,
    workerBlobURL: false,
  });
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
