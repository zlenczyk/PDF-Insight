import { pagesLabel } from '../lib/format';

/** Informacja o stronach bez warstwy tekstowej (np. zeskanowany aneks). */
export function PageNotice({ pages }: { pages: number[] }) {
  if (!pages.length) return null;
  return (
    <p className="notice" role="note">
      {pagesLabel(pages)} nie {pages.length === 1 ? 'zawiera' : 'zawierają'} warstwy tekstowej
      (prawdopodobnie skan) i nie{' '}
      {pages.length === 1 ? 'została przeanalizowana' : 'zostały przeanalizowane'}.
    </p>
  );
}
