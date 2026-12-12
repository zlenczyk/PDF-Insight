import { pagesLabel } from '../lib/format';

interface Props {
  /** Strony, które nadal nie mają tekstu (nie zostały przeanalizowane). */
  pages: number[];
  /** Strony odczytane przez OCR (możliwe błędy rozpoznawania). */
  ocrPages: number[];
  maxOcrPages: number;
  /** Ponowna analiza z OCR stron bez tekstu; brak, gdy OCR już był albo nie ma pliku. */
  onOcr?: () => void;
}

/** Informacja o stronach bez warstwy tekstowej (np. zeskanowany aneks) i o stronach z OCR. */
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
