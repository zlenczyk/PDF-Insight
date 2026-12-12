import { describe, expect, it } from 'vitest';
import { countSentences } from './sentences';
import { umowaOutput } from './__fixtures__/modelOutputs';

describe('countSentences', () => {
  it.each([
    ['Jedno zdanie.', 1],
    ['Pierwsze zdanie. Drugie zdanie! Trzecie?', 3],
    ['Umowa między Nordwave Logistics sp. z o.o. a Kwadrat Software S.A. dotyczy CRM.', 1],
    ['Umowa obowiązuje od 1 kwietnia 2026 r. do 31 marca 2028 r. i może być przedłużona.', 1],
    ['Dostępność wynosi 99.5% miesięcznie. Termin to 12.03.2026.', 2],
    ['Podpisał A. Kowalczyk w imieniu spółki. Umowę zawarto w Gdańsku.', 2],
    ['Invoice No. INV-1 was issued by Brightline Ltd. to Nordwave. The total is EUR 7,000.00.', 2],
    ['', 0],
  ])('%s → %i', (text, expected) => {
    expect(countSentences(text)).toBe(expected);
  });

  it('liczy 4 zdania w oczekiwanym podsumowaniu umowy (naiwny podział dałby ponad 8)', () => {
    expect(countSentences(umowaOutput.summary)).toBe(4);
  });
});
