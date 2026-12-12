import { describe, expect, it } from 'vitest';
import { stripRepeatedLines, toDocumentText } from './pages';

const WORDS = ['Pierwsza', 'Druga', 'Trzecia', 'Czwarta'];
const body = (n: number) =>
  `${WORDS[n - 1]} strona ma wystarczająco dużo znaków.\nŚrodek ${WORDS[n - 1]}.\nKoniec ${WORDS[n - 1]}.`;
const page = (n: number) =>
  `Umowa nr 14/2026 — POUFNE\n${body(n)}\nWersja 1.3 · 12.03.2026 Strona ${n} z 4`;

describe('stripRepeatedLines', () => {
  it('usuwa powtarzany nagłówek i stopkę, zostawiając pierwsze wystąpienie', () => {
    const result = stripRepeatedLines([1, 2, 3, 4].map(page));
    expect(result[0]).toBe(page(1));
    expect(result.slice(1)).toEqual([2, 3, 4].map(body));
  });

  it('nie rusza dokumentów krótszych niż 3 strony z tekstem', () => {
    const pages = [page(1), page(2)];
    expect(stripRepeatedLines(pages)).toEqual(pages);
  });

  it('nie usuwa linii powtarzanych w środku strony', () => {
    const pages = [1, 2, 3].map((n) => `${body(n)}\nPowtórka w treści\n${body(n)}`);
    expect(stripRepeatedLines(pages)).toEqual(pages);
  });
});

describe('toDocumentText', () => {
  it('dodaje znaczniki stron i wykrywa strony bez tekstu', () => {
    const result = toDocumentText([body(1), '  12 ', body(3)]);
    expect(result.pages).toBe(3);
    expect(result.pagesWithoutText).toEqual([2]);
    expect(result.text).toBe(
      `[page 1]\n${body(1)}\n\n[page 2 - no text layer]\n\n[page 3]\n${body(3)}`,
    );
  });

  it('oznacza strony odczytane przez OCR', () => {
    const result = toDocumentText([body(1), body(2)], [2]);
    expect(result.text).toBe(`[page 1]\n${body(1)}\n\n[page 2 - OCR]\n${body(2)}`);
  });
});
