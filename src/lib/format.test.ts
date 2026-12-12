import { describe, expect, it } from 'vitest';
import { formatAmount, formatDate, insightFileName, pagesLabel } from './format';

// Intl używa twardej spacji jako separatora tysięcy.
const normalizeSpaces = (s: string) => s.replace(/\s/g, ' ');

describe('format', () => {
  it('formatuje datę po polsku', () => {
    expect(formatDate('2026-03-12')).toBe('12 marca 2026');
  });

  it('formatuje kwotę z walutą', () => {
    expect(normalizeSpaces(formatAmount(184500, 'PLN'))).toBe('184 500,00 zł');
    expect(normalizeSpaces(formatAmount(7000, 'EUR'))).toBe('7000,00 €');
  });

  it.each([
    ['umowa.pdf', 'umowa.insight.json'],
    ['Raport Q1.PDF', 'Raport Q1.insight.json'],
    ['.pdf', 'dokument.insight.json'],
  ])('nazwa pliku eksportu: %s → %s', (input, expected) => {
    expect(insightFileName(input)).toBe(expected);
  });

  it('opisuje strony', () => {
    expect(pagesLabel([11])).toBe('Strona 11');
    expect(pagesLabel([3, 4])).toBe('Strony 3, 4');
  });
});
