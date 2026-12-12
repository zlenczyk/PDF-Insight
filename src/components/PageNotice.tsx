import { pagesLabel } from '../lib/format';

interface Props {
  /** Pages that still have no text and were not analysed. */
  pages: number[];
  /** Pages read by OCR, which may contain recognition errors. */
  ocrPages: number[];
  maxOcrPages: number;
  /** Absent when OCR has already run or the file is not available (history). */
  onOcr?: () => void;
}

export function PageNotice({ pages, ocrPages, maxOcrPages, onOcr }: Props) {
  if (!pages.length && !ocrPages.length) return null;
  const one = pages.length === 1;
  return (
    <div className="notice" role="note">
      {ocrPages.length > 0 && (
        <p>
          {pagesLabel(ocrPages)}: tekst rozpoznany ze skanu (OCR), może zawierać błędy. Sprawdź
          ważne wartości w dokumencie.
        </p>
      )}
      {pages.length > 0 && (
        <p>
          {pagesLabel(pages)} nie {one ? 'zawiera' : 'zawierają'} warstwy tekstowej (prawdopodobnie
          skan) i nie {one ? 'została przeanalizowana' : 'zostały przeanalizowane'}.
        </p>
      )}
      {pages.length > 0 && onOcr && (
        <>
          <button type="button" onClick={onOcr}>
            Rozpoznaj tekst ze skanu (OCR)
          </button>
          <p className="hint">
            OCR działa w przeglądarce (maks. {maxOcrPages} stron) i powtarza analizę całego
            dokumentu.
          </p>
        </>
      )}
    </div>
  );
}
