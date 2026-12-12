/**
 * Przybliżone liczenie zdań odporne na typowe skróty w dokumentach PL/EN
 * („sp. z o.o.”, „S.A.”, „r.”, „ust.”, „No.”) i liczby z kropką dziesiętną.
 * Służy do łagodnej kontroli długości podsumowania, nie do analizy językowej.
 */
const ABBREVIATIONS =
  /\b(sp\. z o\.o\.|S\.A\.|S\.K\.A\.|Sp\. j\.|Ltd\.|Inc\.|Co\.|No\.|nr\.|ul\.|np\.|tj\.|tzn\.|ok\.|godz\.|tys\.|mln\.|mld\.|zł\.|wg\.|ww\.|e\.g\.|i\.e\.|etc\.)/gi;

export function countSentences(text: string): number {
  const masked = text
    .replace(ABBREVIATIONS, (m) => m.replace(/\./g, '§'))
    // Liczby: 1.5, 12.03.2026
    .replace(/(\d)\.(?=\d)/g, '$1§')
    // „r.”, „ust.”, „pkt”, „art.” przed małą literą lub cyfrą (np. „2026 r. do”)
    .replace(/\b(r|ust|pkt|art|str|poz)\.(?=\s+[a-ząćęłńóśźż0-9(])/g, '$1§')
    // Inicjały: „A. Kowalczyk”
    .replace(/\b([A-ZĄĆĘŁŃÓŚŹŻ])\.(?=\s+[A-ZĄĆĘŁŃÓŚŹŻ])/g, '$1§');
  return masked.split(/[.!?…](?:\s+|$)/).filter((part) => part.trim().length > 3).length;
}
